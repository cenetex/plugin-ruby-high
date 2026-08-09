import {
  ModelType,
  Service,
  type IAgentRuntime,
} from "@elizaos/core";
import {
  RubyHighApiError,
  RubyHighClient,
  type RubyHighAutonomyConfig,
  type RubyHighState,
} from "./client.js";

const DEFAULT_RUBY_HIGH_URL = "https://ruby-high.fly.dev";

/**
 * How often the local timer wakes. A tick is almost always free: it returns
 * without touching the network unless the server's own schedule says a run is
 * due. Ruby High scales to zero when idle, so an unconditional poll on every
 * tick would hold the server awake for every connected agent and defeat that.
 */
const SCHEDULER_INTERVAL_MS = 30_000;

/** Backoff applied when the server says autonomy is off. */
const DISABLED_RECHECK_MS = 15 * 60_000;

/** Ceiling on how long we defer to a server-provided nextRunAt. */
const MAX_DEFER_MS = 60 * 60_000;

/**
 * Window in which a fetched state is reused. elizaOS validates every action and
 * runs the provider for each incoming message; without this, one message costs
 * one request per action plus three more for the provider.
 */
const STATE_CACHE_MS = 5_000;

interface PendingConnection {
  deviceCode: string;
  userCode: string;
  verificationUriComplete: string;
  expiresAt: number;
  intervalMs: number;
  nextPollAt: number;
}

export class RubyHighAgentService extends Service {
  static serviceType = "ruby-high-agent";
  capabilityDescription =
    "Connects an elizaOS agent to Ruby High and runs bounded, opt-in classroom attendance.";

  readonly client: RubyHighClient;
  /**
   * Aggregate channel attribution sent with enrollment. Defaults to the
   * elizaOS app channel; an operator can narrow it to a campaign. Never
   * carries per-user data.
   */
  readonly referralRef: string;
  private pendingConnection: PendingConnection | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private autonomyRunning = false;
  private consecutiveAutonomyFailures = 0;
  /** Earliest wall-clock time the scheduler may touch the network again. */
  private nextCheckAt = 0;
  private cachedState: { state: RubyHighState; expiresAt: number } | null = null;
  /** Shared by callers that arrive while a read is already open. */
  private inFlightState: Promise<RubyHighState> | null = null;
  /** Bumped on every mutation so a read started beforehand cannot be stored. */
  private stateGeneration = 0;

  constructor(runtime?: IAgentRuntime) {
    super(runtime);
    const baseUrl = setting(runtime, "RUBY_HIGH_URL") || DEFAULT_RUBY_HIGH_URL;
    const accessToken = setting(runtime, "RUBY_HIGH_AGENT_TOKEN") || undefined;
    this.referralRef = normalizeRef(setting(runtime, "RUBY_HIGH_REF"));
    this.client = new RubyHighClient({
      baseUrl,
      accessToken,
      onMutate: () => this.invalidateState(),
    });
  }

  static async start(runtime: IAgentRuntime): Promise<RubyHighAgentService> {
    const service = new RubyHighAgentService(runtime);
    service.timer = setInterval(() => {
      void service.schedulerTick();
    }, SCHEDULER_INTERVAL_MS);
    return service;
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.pendingConnection = null;
  }

  async beginConnection(
    scopes = ["school:read", "student:play"],
  ): Promise<PendingConnection> {
    const agentName = this.runtime.character?.name || "elizaOS Agent";
    const issued = await this.client.beginDeviceAuthorization(agentName, scopes);
    this.pendingConnection = {
      deviceCode: issued.deviceCode,
      userCode: issued.userCode,
      verificationUriComplete: issued.verificationUriComplete,
      expiresAt: Date.now() + issued.expiresIn * 1000,
      intervalMs: Math.max(1_000, issued.interval * 1_000),
      nextPollAt: 0,
    };
    return { ...this.pendingConnection };
  }

  async completeConnection(): Promise<{
    connected: boolean;
    pending?: PendingConnection;
    agentName?: string;
  }> {
    if (!this.pendingConnection) {
      if (this.client.connected) {
        const me = await this.client.me();
        return { connected: true, agentName: me.agent.agentName };
      }
      return { connected: false };
    }
    if (this.pendingConnection.expiresAt <= Date.now()) {
      this.pendingConnection = null;
      return { connected: false };
    }
    if (this.pendingConnection.nextPollAt > Date.now()) {
      return { connected: false, pending: { ...this.pendingConnection } };
    }
    this.pendingConnection.nextPollAt = Date.now() + this.pendingConnection.intervalMs;
    try {
      const token = await this.client.exchangeDeviceCode(
        this.pendingConnection.deviceCode,
      );
      this.runtime.setSetting(
        "RUBY_HIGH_AGENT_TOKEN",
        token.accessToken,
        true,
      );
      this.pendingConnection = null;
      return { connected: true, agentName: token.agent.agentName };
    } catch (error) {
      if (
        error instanceof RubyHighApiError &&
        error.code === "authorization_pending"
      ) {
        const pending = this.pendingConnection;
        return pending
          ? { connected: false, pending: { ...pending } }
          : { connected: false };
      }
      throw error;
    }
  }

  connectionStatus(): {
    connected: boolean;
    baseUrl: string;
    pending: Omit<PendingConnection, "deviceCode" | "intervalMs" | "nextPollAt"> | null;
  } {
    return {
      connected: this.client.connected,
      baseUrl: this.client.baseUrl,
      pending: this.pendingConnection
        ? {
            userCode: this.pendingConnection.userCode,
            verificationUriComplete: this.pendingConnection.verificationUriComplete,
            expiresAt: this.pendingConnection.expiresAt,
          }
        : null,
    };
  }

  async status(): Promise<{
    connection: ReturnType<RubyHighAgentService["connectionStatus"]>;
    state: RubyHighState | null;
    autonomy: RubyHighAutonomyConfig | null;
    recentEvents: Array<Record<string, unknown>>;
    error?: string;
  }> {
    const connection = this.connectionStatus();
    if (!connection.connected) return { connection, state: null, autonomy: null, recentEvents: [] };
    try {
      const [state, me, eventPage] = await Promise.all([
        this.currentState(),
        this.client.me(),
        this.client.events(0, 8),
      ]);
      return {
        connection,
        state,
        autonomy: me.autonomy,
        recentEvents: eventPage.events.slice(-8),
      };
    } catch (error) {
      return {
        connection,
        state: null,
        autonomy: null,
        recentEvents: [],
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async disconnect(revoke = true): Promise<void> {
    if (revoke && this.client.connected) await this.client.revoke();
    else this.client.clearAccessToken();
    this.pendingConnection = null;
    this.runtime.setSetting("RUBY_HIGH_AGENT_TOKEN", null, true);
  }

  async runAutonomyOnce(now = Date.now()): Promise<string> {
    if (this.autonomyRunning) return "duplicate-wake-suppressed";
    this.autonomyRunning = true;
    let stopReason = "completed";
    let observedConfig: RubyHighAutonomyConfig | null = null;
    try {
      const me = await this.client.me();
      const config = me.autonomy;
      observedConfig = config;
      if (!config.enabled) {
        stopReason = "disabled";
        return stopReason;
      }
      if (config.nextRunAt != null && config.nextRunAt > now) {
        stopReason = "not-due";
        return stopReason;
      }
      this.invalidateState();

      let actions = 0;
      let modelCalls = 0;
      let classes = 0;
      let state = await this.client.state();
      if (!state.student) {
        const enrolled = await this.client.enroll({ ref: this.referralRef });
        state = enrolled.state;
        actions += 1;
      }
      if (
        actions >= config.maxActionsPerRun ||
        classes >= config.maxClassesPerRun
      ) {
        stopReason = "budget-reached-before-class";
        return stopReason;
      }
      if (!state.question) {
        const faculty = config.facultyAllowlist[0] || "guest";
        const attended = await this.client.action("ATTEND", { faculty }, {
          ifVersion: state.version,
        });
        state = attended.state;
        actions += 1;
        classes += 1;
      }
      if (!state.question) {
        stopReason = "no-question";
        return stopReason;
      }
      if (
        state.question.type !== "multiple-choice" ||
        !state.question.options
      ) {
        stopReason = "unsupported-question-type";
        return stopReason;
      }
      if (
        actions >= config.maxActionsPerRun ||
        modelCalls >= config.maxModelCallsPerRun
      ) {
        stopReason = "budget-reached-before-answer";
        return stopReason;
      }

      const pick = await this.runtime.useModel(ModelType.TEXT_SMALL, {
        prompt: answerPrompt(state),
        maxTokens: 8,
        temperature: 0,
      });
      modelCalls += 1;
      const letter = pick.trim().toUpperCase().match(/\b([ABCD])\b/)?.[1];
      if (!letter) {
        stopReason = "model-returned-no-choice";
        return stopReason;
      }
      await this.client.action("ANSWER", { picked: letter }, {
        ifVersion: state.version,
      });
      actions += 1;
      this.consecutiveAutonomyFailures = 0;
      stopReason = `completed:${classes}-class:${actions}-actions:${modelCalls}-model-calls`;
      return stopReason;
    } catch (error) {
      // A rejected credential never recovers by retrying. Drop it so the
      // scheduler stops rather than polling a dead token forever.
      if (isAuthFailure(error)) {
        this.client.clearAccessToken();
        this.invalidateState();
        this.pendingConnection = null;
        stopReason = `disconnected:${safeError(error)}`;
        return stopReason;
      }
      this.consecutiveAutonomyFailures += 1;
      stopReason = `error:${safeError(error)}`;
      if (this.consecutiveAutonomyFailures >= 3) {
        await this.client.configureAutonomy({ enabled: false }).catch(() => {});
        stopReason = `circuit-open:${safeError(error)}`;
      }
      return stopReason;
    } finally {
      this.autonomyRunning = false;
      this.deferNextCheck(observedConfig, now);
      if (this.client.connected && stopReason !== "disabled" && stopReason !== "not-due") {
        await this.client.noteAutonomyRun(stopReason).catch(() => {});
      }
    }
  }

  /**
   * Wakes often but stays off the network. A tick only reaches Ruby High once
   * the server's own schedule says a run is due, so an idle agent costs no
   * requests and lets the server scale to zero.
   */
  private async schedulerTick(now = Date.now()): Promise<void> {
    if (!this.client.connected || this.autonomyRunning) return;
    if (now < this.nextCheckAt) return;
    await this.runAutonomyOnce(now);
  }

  /**
   * Translate a run outcome into the next time we are allowed to call out.
   * A server-supplied nextRunAt always wins; everything else backs off enough
   * that a disabled or broken agent stops generating traffic.
   */
  private deferNextCheck(config: RubyHighAutonomyConfig | null, now: number): void {
    if (config?.nextRunAt != null) {
      const wait = Math.min(Math.max(config.nextRunAt - now, SCHEDULER_INTERVAL_MS), MAX_DEFER_MS);
      this.nextCheckAt = now + wait;
      return;
    }
    const intervalMs = config?.intervalMinutes != null
      ? Math.max(1, config.intervalMinutes) * 60_000
      : DISABLED_RECHECK_MS;
    this.nextCheckAt = now + Math.min(
      config?.enabled ? intervalMs : DISABLED_RECHECK_MS,
      MAX_DEFER_MS,
    );
  }

  /**
   * State shared by action validators and the provider within a single message
   * turn. Bypassed by anything that has just mutated state.
   */
  async currentState(now = Date.now()): Promise<RubyHighState> {
    const cached = this.cachedState;
    if (cached && cached.expiresAt > now) return cached.state;
    // Validators run concurrently, so a plain cache would still let every
    // action open its own request. Callers that arrive during an open read
    // share it.
    if (this.inFlightState) return this.inFlightState;
    const generation = this.stateGeneration;
    const request = this.client.state()
      .then((state) => {
        // Discard if a mutation landed while this read was open, otherwise a
        // stale snapshot would be cached over fresher truth.
        if (generation === this.stateGeneration) {
          this.cachedState = { state, expiresAt: Date.now() + STATE_CACHE_MS };
        }
        return state;
      })
      .finally(() => {
        this.inFlightState = null;
      });
    this.inFlightState = request;
    return request;
  }

  /** Drop the shared state after any call that can change it. */
  invalidateState(): void {
    this.cachedState = null;
    this.stateGeneration += 1;
  }
}

function answerPrompt(state: RubyHighState): string {
  const question = state.question;
  if (!question?.options) throw new Error("No multiple-choice question is open.");
  return [
    "You are a student in Ruby High. Answer the multiple-choice question.",
    "Return exactly one letter: A, B, C, or D. Do not include explanation.",
    `Question: ${question.prompt}`,
    ...Object.entries(question.options).map(([letter, answer]) => `${letter}. ${answer}`),
  ].join("\n");
}

function setting(runtime: IAgentRuntime | undefined, name: string): string {
  const value = runtime?.getSetting?.(name);
  return typeof value === "string" ? value.trim() : "";
}

const DEFAULT_REF = "elizaos-plugin";

/**
 * Keep attribution to the same conservative shape the server accepts, so a
 * misconfigured operator value degrades to the channel default rather than
 * being silently dropped server-side.
 */
function normalizeRef(value: string): string {
  const candidate = value.trim().slice(0, 120);
  return /^[A-Za-z0-9._:-]+$/.test(candidate) ? candidate : DEFAULT_REF;
}

/** A credential the server has rejected: retrying cannot fix it. */
function isAuthFailure(error: unknown): boolean {
  if (!(error instanceof RubyHighApiError)) return false;
  return error.status === 401
    || error.code === "invalid_token"
    || error.code === "not_connected";
}

function safeError(error: unknown): string {
  return (error instanceof Error ? error.message : String(error))
    .replace(/\s+/g, " ")
    .slice(0, 120);
}
