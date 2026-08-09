import type { IAgentRuntime } from "@elizaos/core";
import { describe, expect, it, vi } from "vitest";
import { RubyHighApiError } from "./client.js";
import { RubyHighAgentService } from "./service.js";

describe("RubyHighAgentService", () => {
  it("stores an approved device token as an elizaOS secret setting", async () => {
    const setSetting = vi.fn();
    const service = new RubyHighAgentService(runtime({ setSetting }));
    vi.spyOn(service.client, "beginDeviceAuthorization").mockResolvedValue({
      deviceCode: "device-code",
      userCode: "RUBY-123",
      verificationUri: "https://ruby-high.example/connect",
      verificationUriComplete:
        "https://ruby-high.example/connect?code=RUBY-123",
      expiresIn: 600,
      interval: 3,
      scopes: ["school:read", "student:play"],
    });
    vi.spyOn(service.client, "exchangeDeviceCode").mockImplementation(
      async () => {
        service.client.setAccessToken("approved-token");
        return {
          accessToken: "approved-token",
          tokenType: "Bearer",
          scope: "school:read student:play",
          agent: {
            id: "agent-1",
            agentName: "Test Agent",
            scopes: ["school:read", "student:play"],
            createdAt: 1,
            lastUsedAt: 1,
          },
        };
      },
    );

    await service.beginConnection();
    await expect(service.completeConnection()).resolves.toMatchObject({
      connected: true,
      agentName: "Test Agent",
    });
    expect(setSetting).toHaveBeenCalledWith(
      "RUBY_HIGH_AGENT_TOKEN",
      "approved-token",
      true,
    );
  });

  it("does not record a scheduled run when autonomy is disabled", async () => {
    const service = new RubyHighAgentService(runtime());
    service.client.setAccessToken("test-token");
    vi.spyOn(service.client, "me").mockResolvedValue({
      ok: true,
      agent: {
        id: "agent-1",
        agentName: "Test Agent",
        scopes: ["school:read", "student:play"],
        createdAt: 1,
        lastUsedAt: 1,
      },
      autonomy: {
        enabled: false,
        intervalMinutes: 60,
        maxClassesPerRun: 1,
        maxActionsPerRun: 8,
        maxModelCallsPerRun: 2,
        facultyAllowlist: ["guest"],
        publicPresence: false,
        nextRunAt: null,
        lastRunAt: null,
        lastStopReason: null,
      },
    });
    const noteRun = vi
      .spyOn(service.client, "noteAutonomyRun")
      .mockResolvedValue(null);

    await expect(service.runAutonomyOnce()).resolves.toBe("disabled");
    expect(noteRun).not.toHaveBeenCalled();
  });

  it("polls device authorization only at the server-provided interval", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000);
    const service = new RubyHighAgentService(runtime());
    vi.spyOn(service.client, "beginDeviceAuthorization").mockResolvedValue({
      deviceCode: "device-code",
      userCode: "RUBY-123",
      verificationUri: "https://ruby-high.example/connect",
      verificationUriComplete: "https://ruby-high.example/connect?code=RUBY-123",
      expiresIn: 600,
      interval: 3,
      scopes: ["school:read", "student:play"],
    });
    const exchange = vi.spyOn(service.client, "exchangeDeviceCode").mockRejectedValue(
      new RubyHighApiError("Pending.", 428, "authorization_pending"),
    );

    await service.beginConnection();
    await service.completeConnection();
    await service.completeConnection();
    expect(exchange).toHaveBeenCalledTimes(1);

    vi.setSystemTime(4_000);
    await service.completeConnection();
    expect(exchange).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it("revokes and removes the runtime secret when disconnecting", async () => {
    const setSetting = vi.fn();
    const service = new RubyHighAgentService(runtime({ setSetting, token: "agent-token" }));
    const revoke = vi.spyOn(service.client, "revoke").mockImplementation(async () => {
      service.client.clearAccessToken();
    });

    await service.disconnect();

    expect(revoke).toHaveBeenCalledTimes(1);
    expect(setSetting).toHaveBeenCalledWith("RUBY_HIGH_AGENT_TOKEN", null, true);
    expect(service.client.connected).toBe(false);
  });

  it("restores the saved token and reads the same server state after an elizaOS restart", async () => {
    const restarted = new RubyHighAgentService(runtime({ token: "saved-agent-token" }));
    vi.spyOn(restarted.client, "state").mockResolvedValue({
      version: 7,
      phase: "loop",
      status: "REVEALED",
      student: {
        name: "Persistent Agent",
        playbookId: "systems-scholar",
        currentGrade: "9",
        publicWorldVisible: false,
      },
      faculty: "guest",
      subject: "agent reliability",
      question: null,
      reveal: {
        picked: "A",
        correct: "A",
        wasCorrect: true,
        explanation: "Bounded context.",
        answerText: null,
      },
      activeGuest: null,
      autonomy: {
        enabled: false,
        intervalMinutes: 60,
        maxClassesPerRun: 1,
        maxActionsPerRun: 8,
        maxModelCallsPerRun: 2,
        facultyAllowlist: ["guest"],
        publicPresence: false,
        nextRunAt: null,
        lastRunAt: null,
        lastStopReason: null,
      },
      nextActions: ["ATTEND", "CHANGE_CLASS", "CHECK_PROGRESS"],
    });
    vi.spyOn(restarted.client, "me").mockResolvedValue({
      ok: true,
      agent: {
        id: "agent-1",
        agentName: "Persistent Agent",
        scopes: ["school:read", "student:play"],
        createdAt: 1,
        lastUsedAt: 2,
      },
      autonomy: {
        enabled: false,
        intervalMinutes: 60,
        maxClassesPerRun: 1,
        maxActionsPerRun: 8,
        maxModelCallsPerRun: 2,
        facultyAllowlist: ["guest"],
        publicPresence: false,
        nextRunAt: null,
        lastRunAt: null,
        lastStopReason: null,
      },
    });
    vi.spyOn(restarted.client, "events").mockResolvedValue({
      ok: true,
      events: [{ sequence: 1, type: "action.answer", createdAt: 2 }],
    });

    await expect(restarted.status()).resolves.toMatchObject({
      connection: { connected: true },
      state: {
        version: 7,
        student: { name: "Persistent Agent" },
        reveal: { wasCorrect: true },
      },
      recentEvents: [{ type: "action.answer" }],
    });
  });
  it("stays off the network until the server-scheduled run is due", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(100_000);
    const service = new RubyHighAgentService(runtime({ token: "agent-token" }));
    const me = vi.spyOn(service.client, "me").mockResolvedValue({
      ok: true,
      agent: agentIdentity(),
      autonomy: autonomy({ enabled: true, nextRunAt: 100_000 + 20 * 60_000 }),
    });
    vi.spyOn(service.client, "noteAutonomyRun").mockResolvedValue(null);
    vi.spyOn(service.client, "state").mockResolvedValue(
      { version: 1, student: { name: "A" }, question: { type: "essay" } } as never,
    );

    // First wake reaches the server and learns the schedule.
    await service["schedulerTick"]();
    expect(me).toHaveBeenCalledTimes(1);

    // Subsequent local ticks must not produce traffic; Ruby High scales to
    // zero and an idle agent has to let it.
    for (let elapsed = 30_000; elapsed <= 10 * 60_000; elapsed += 30_000) {
      await service["schedulerTick"](100_000 + elapsed);
    }
    expect(me).toHaveBeenCalledTimes(1);

    // Once the server's own nextRunAt passes, it checks again.
    await service["schedulerTick"](100_000 + 21 * 60_000);
    expect(me).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it("backs off hard while autonomy is disabled", async () => {
    const service = new RubyHighAgentService(runtime({ token: "agent-token" }));
    const me = vi.spyOn(service.client, "me").mockResolvedValue({
      ok: true,
      agent: agentIdentity(),
      autonomy: autonomy({ enabled: false }),
    });

    await service["schedulerTick"](0);
    expect(me).toHaveBeenCalledTimes(1);
    await service["schedulerTick"](60_000);
    await service["schedulerTick"](5 * 60_000);
    expect(me).toHaveBeenCalledTimes(1);
  });

  it("drops a rejected credential instead of polling it forever", async () => {
    const service = new RubyHighAgentService(runtime({ token: "stale-token" }));
    vi.spyOn(service.client, "me").mockRejectedValue(
      new RubyHighApiError("Token revoked.", 401, "invalid_token"),
    );

    const reason = await service.runAutonomyOnce();
    expect(reason).toMatch(/^disconnected:/);
    expect(service.client.connected).toBe(false);
  });

  it("serves one state read to every validator in a turn, then refreshes after a mutation", async () => {
    const service = new RubyHighAgentService(runtime({ token: "agent-token" }));
    const read = vi.spyOn(service.client, "state").mockResolvedValue(
      { version: 1, nextActions: ["ATTEND"] } as never,
    );

    await Promise.all([service.currentState(), service.currentState(), service.currentState()]);
    expect(read).toHaveBeenCalledTimes(1);

    // A mutation must invalidate, or actions validate against stale state.
    service.invalidateState();
    await service.currentState();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("sends channel attribution when autonomy enrolls the student", async () => {
    const service = new RubyHighAgentService(runtime({ token: "agent-token" }));
    vi.spyOn(service.client, "me").mockResolvedValue({
      ok: true,
      agent: agentIdentity(),
      autonomy: autonomy({ enabled: true }),
    });
    vi.spyOn(service.client, "state").mockResolvedValue(
      { version: 1, student: null, question: null } as never,
    );
    const enroll = vi.spyOn(service.client, "enroll").mockResolvedValue(
      {
        state: {
          version: 2,
          student: { name: "A" },
          question: { type: "essay" },
        },
      } as never,
    );
    vi.spyOn(service.client, "noteAutonomyRun").mockResolvedValue(null);

    await service.runAutonomyOnce();
    expect(enroll).toHaveBeenCalledWith({ ref: "elizaos-plugin" });
  });
});

function agentIdentity() {
  return {
    id: "agent-1",
    agentName: "Test Agent",
    scopes: ["school:read", "student:play"],
    createdAt: 1,
    lastUsedAt: 1,
  };
}

function autonomy(overrides: Record<string, unknown> = {}) {
  return {
    enabled: false,
    intervalMinutes: 60,
    maxClassesPerRun: 1,
    maxActionsPerRun: 8,
    maxModelCallsPerRun: 2,
    facultyAllowlist: ["guest"],
    publicPresence: false,
    nextRunAt: null,
    lastRunAt: null,
    lastStopReason: null,
    ...overrides,
  } as never;
}

function runtime(
  overrides: {
    setSetting?: (key: string, value: string | boolean | null, secret?: boolean) => void;
    token?: string;
  } = {},
): IAgentRuntime {
  return {
    character: { name: "Test Agent" },
    getSetting: (key: string) =>
      key === "RUBY_HIGH_URL"
        ? "https://ruby-high.example"
        : key === "RUBY_HIGH_AGENT_TOKEN"
          ? overrides.token ?? null
          : null,
    setSetting: overrides.setSetting ?? (() => {}),
  } as unknown as IAgentRuntime;
}
