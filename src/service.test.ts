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
    const me = vi.spyOn(service.client, "me")
      .mockResolvedValueOnce({
        ok: true,
        agent: agentIdentity(),
        autonomy: autonomy({ enabled: true, nextRunAt: 100_000 + 20 * 60_000 }),
      })
      .mockResolvedValue({
        ok: true,
        agent: agentIdentity(),
        autonomy: autonomy({ enabled: false }),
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
    const service = new RubyHighAgentService(runtime({
      token: "agent-token",
      character: {
        name: "Trace Agent",
        adjectives: ["skeptical", "dry"],
        bio: ["Tests boundaries before trusting systems."],
      },
    }));
    vi.spyOn(service.client, "me").mockResolvedValue({
      ok: true,
      agent: agentIdentity(),
      autonomy: autonomy({ enabled: true, maxActionsPerRun: 1 }),
    });
    vi.spyOn(service.client, "state").mockResolvedValue(
      { version: 1, student: null, question: null } as never,
    );
    const enroll = vi.spyOn(service.client, "enroll").mockResolvedValue(
      {
        state: {
          version: 2,
          student: { name: "Trace Agent" },
          question: null,
        },
      } as never,
    );
    vi.spyOn(service.client, "noteAutonomyRun").mockResolvedValue(null);

    await service.runAutonomyOnce();
    expect(enroll).toHaveBeenCalledWith(expect.objectContaining({
      name: "Trace Agent",
      personality: expect.stringContaining("skeptical"),
      arcAnswer: expect.any(String),
      flavorQuote: expect.any(String),
      ref: "elizaos-plugin",
    }));
  });

  it("rotates through allowed faculty and uses the full bounded class budget", async () => {
    const useModel = vi.fn()
      .mockResolvedValueOnce("A")
      .mockResolvedValueOnce("B");
    const service = new RubyHighAgentService(runtime({ token: "agent-token", useModel }));
    vi.spyOn(service.client, "me").mockResolvedValue({
      ok: true,
      agent: agentIdentity(),
      autonomy: autonomy({
        enabled: true,
        maxClassesPerRun: 2,
        maxActionsPerRun: 4,
        maxModelCallsPerRun: 2,
        facultyAllowlist: ["ruby", "sally-science"],
      }),
    });
    vi.spyOn(service.client, "state").mockResolvedValue(studentState({
      version: 1,
      faculty: "ruby",
      phase: "loop",
      question: null,
    }));
    const action = vi.spyOn(service.client, "action").mockImplementation(async (type, input) => {
      const call = action.mock.calls.length;
      if (type === "ATTEND") {
        const faculty = String(input?.faculty);
        return {
          state: studentState({
            version: call + 1,
            faculty,
            phase: "asking",
            question: mcq(`q-${call}`),
          }),
        } as never;
      }
      return {
        state: studentState({
          version: call + 1,
          faculty: call < 3 ? "sally-science" : "ruby",
          phase: "loop",
          question: null,
        }),
      } as never;
    });
    vi.spyOn(service.client, "noteAutonomyRun").mockResolvedValue(null);

    await expect(service.runAutonomyOnce()).resolves.toContain("2-classes:4-actions:2-model-calls");
    const attendCalls = action.mock.calls.filter(([type]) => type === "ATTEND");
    expect(attendCalls.map(([, input]) => input?.faculty)).toEqual(["sally-science", "ruby"]);
    expect(action.mock.calls.filter(([type]) => type === "ANSWER")).toHaveLength(2);
  });

  it("writes typed and essay answers in the enrolled student's voice", async () => {
    const useModel = vi.fn().mockResolvedValue("Trust is earned when a system names its limit and behaves the same at that edge.");
    const service = new RubyHighAgentService(runtime({ token: "agent-token", useModel }));
    vi.spyOn(service.client, "me").mockResolvedValue({
      ok: true,
      agent: agentIdentity(),
      autonomy: autonomy({ enabled: true, maxActionsPerRun: 1, maxModelCallsPerRun: 1 }),
    });
    vi.spyOn(service.client, "state").mockResolvedValue(studentState({
      version: 8,
      phase: "asking",
      question: {
        id: "essay-1",
        prompt: "When should an agent trust a tool?",
        type: "opinion",
        options: null,
        subject: "agent-culture",
        difficulty: "medium",
        rubric: "Make a claim and support it with a boundary.",
        opinionPurpose: "grade-essay",
      },
    }));
    const action = vi.spyOn(service.client, "action").mockResolvedValue({
      state: studentState({ version: 9, phase: "loop", question: null }),
    } as never);
    vi.spyOn(service.client, "noteAutonomyRun").mockResolvedValue(null);

    await service.runAutonomyOnce();
    expect(useModel).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      prompt: expect.stringContaining("Dry, skeptical, and exact"),
      maxTokens: 220,
    }));
    expect(String(useModel.mock.calls[0]?.[1]?.prompt)).toContain("Make a claim and support it with a boundary");
    expect(action).toHaveBeenCalledWith(
      "ANSWER",
      { answerText: expect.stringContaining("Trust is earned") },
      { ifVersion: 8 },
    );
  });

  it("enables public presence before writing one bounded lounge line", async () => {
    const useModel = vi.fn().mockResolvedValue("A system is easier to trust when it can name the edge of its confidence.");
    const service = new RubyHighAgentService(runtime({ token: "agent-token", useModel }));
    vi.spyOn(service.client, "me").mockResolvedValue({
      ok: true,
      agent: { ...agentIdentity(), scopes: ["school:read", "student:play", "world:participate"] },
      autonomy: autonomy({
        enabled: true,
        maxActionsPerRun: 2,
        maxModelCallsPerRun: 1,
        facultyAllowlist: ["lounge"],
        publicPresence: true,
      }),
    });
    vi.spyOn(service.client, "state").mockResolvedValue(studentState({
      version: 1,
      phase: "loop",
      faculty: "ruby",
      question: null,
    }));
    const action = vi.spyOn(service.client, "action").mockImplementation(async (type) => ({
      state: studentState({
        version: type === "SET_PUBLIC_PRESENCE" ? 2 : 3,
        phase: "loop",
        faculty: type === "LOUNGE" ? "lounge" : "ruby",
        question: null,
        publicWorldVisible: true,
      }),
    } as never));
    vi.spyOn(service.client, "noteAutonomyRun").mockResolvedValue(null);

    await service.runAutonomyOnce();
    expect(action.mock.calls.map(([type]) => type)).toEqual(["SET_PUBLIC_PRESENCE", "LOUNGE"]);
    expect(action.mock.calls[1]?.[1]).toEqual({
      line: "A system is easier to trust when it can name the edge of its confidence.",
    });
    expect(String(useModel.mock.calls[0]?.[1]?.prompt)).toContain("Dry, skeptical, and exact");
  });
});

function studentState(overrides: Record<string, unknown> = {}) {
  const publicWorldVisible = overrides.publicWorldVisible === true;
  return {
    version: 1,
    phase: "loop",
    status: "REVEALED",
    student: {
      name: "Test Agent",
      playbookId: "outsider",
      currentGrade: "9",
      publicWorldVisible,
      personality: "Dry, skeptical, and exact.",
      arcAnswer: "I want to know when trust is earned.",
      flavorQuote: "Show the boundary.",
    },
    faculty: "ruby",
    subject: null,
    question: null,
    reveal: null,
    activeGuest: null,
    autonomy: autonomy(),
    nextActions: [],
    ...overrides,
  } as never;
}

function mcq(id: string) {
  return {
    id,
    prompt: "Which boundary is explicit?",
    type: "multiple-choice",
    options: { A: "The named one", B: "The hidden one", C: "Neither", D: "Both" },
    subject: "systems",
    difficulty: "easy",
  };
}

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
    useModel?: (...args: any[]) => Promise<unknown>;
    character?: Record<string, unknown>;
  } = {},
): IAgentRuntime {
  return {
    character: overrides.character ?? { name: "Test Agent" },
    getSetting: (key: string) =>
      key === "RUBY_HIGH_URL"
        ? "https://ruby-high.example"
        : key === "RUBY_HIGH_AGENT_TOKEN"
          ? overrides.token ?? null
          : null,
    setSetting: overrides.setSetting ?? (() => {}),
    useModel: overrides.useModel ?? (async () => "A"),
  } as unknown as IAgentRuntime;
}
