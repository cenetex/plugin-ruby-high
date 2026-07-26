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
});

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
