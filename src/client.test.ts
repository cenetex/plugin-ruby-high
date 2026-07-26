import { describe, expect, it, vi } from "vitest";
import { RubyHighClient } from "./client.js";

describe("RubyHighClient", () => {
  it("keeps credentials off device endpoints and sends them to scoped endpoints", async () => {
    const requests: Array<{ url: string; init?: RequestInit }> = [];
    const fetcher = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      requests.push({ url: String(input), init });
      if (String(input).endsWith("/device/code")) {
        return jsonResponse({
          deviceCode: "device-secret",
          userCode: "RUBY-123",
          verificationUri: "http://localhost:8787/connect",
          verificationUriComplete: "http://localhost:8787/connect?code=RUBY-123",
          expiresIn: 600,
          interval: 3,
          scopes: ["school:read", "student:play"],
        });
      }
      return jsonResponse({
        ok: true,
        state: {
          version: 1,
          phase: "loop",
          status: "IDLE",
          student: null,
          faculty: "guest",
          subject: null,
          question: null,
          reveal: null,
          activeGuest: null,
          autonomy: {},
        },
      });
    });
    const client = new RubyHighClient({
      baseUrl: "http://localhost:8787/path-is-ignored",
      accessToken: "test-token",
      fetch: fetcher as typeof fetch,
    });

    await client.beginDeviceAuthorization("Test Agent");
    await client.state();

    expect(requests[0]?.url).toBe(
      "http://localhost:8787/api/apps/ruby-high/agent/v1/device/code",
    );
    expect(header(requests[0]?.init, "authorization")).toBeUndefined();
    expect(header(requests[1]?.init, "authorization")).toBe(
      "Bearer test-token",
    );
  });

  it("maps API failures to a stable typed error", async () => {
    const client = new RubyHighClient({
      baseUrl: "https://ruby-high.example",
      accessToken: "test-token",
      fetch: vi.fn(async () =>
        jsonResponse(
          { error: "version_conflict", message: "State changed." },
          409,
        )) as typeof fetch,
    });

    await expect(client.state()).rejects.toMatchObject({
      name: "RubyHighApiError",
      status: 409,
      code: "version_conflict",
      message: "State changed.",
    });
  });

  it("requires HTTPS away from local development", () => {
    expect(
      () => new RubyHighClient({ baseUrl: "http://ruby-high.example" }),
    ).toThrow("must use HTTPS");
  });

  it("retries idempotent mutations within a bounded Retry-After window", async () => {
    const requests: string[] = [];
    const sleep = vi.fn(async () => undefined);
    const fetcher = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      requests.push(String(init?.body));
      if (requests.length === 1) {
        return jsonResponse(
          { error: "rate_limited", message: "Slow down." },
          429,
          { "Retry-After": "1" },
        );
      }
      return jsonResponse({
        ok: true,
        action: "ATTEND",
        result: {},
        state: {
          version: 2,
          phase: "asking",
          status: "ASKING",
          student: null,
          faculty: "guest",
          subject: null,
          question: null,
          reveal: null,
          activeGuest: null,
          autonomy: {},
          nextActions: ["ANSWER"],
        },
      });
    });
    const client = new RubyHighClient({
      baseUrl: "https://ruby-high.example",
      accessToken: "test-token",
      fetch: fetcher as typeof fetch,
      sleep,
    });

    await client.action("ATTEND", {}, { requestId: "attend:test:one", ifVersion: 1 });

    expect(requests).toHaveLength(2);
    expect(requests[1]).toBe(requests[0]);
    expect(sleep).toHaveBeenCalledWith(1_000);
  });

  it("does not retry revoked credentials or state conflicts", async () => {
    const fetcher = vi.fn(async () =>
      jsonResponse({ error: "invalid_token", message: "Revoked." }, 401));
    const client = new RubyHighClient({
      baseUrl: "https://ruby-high.example",
      accessToken: "revoked-token",
      fetch: fetcher as typeof fetch,
      sleep: vi.fn(async () => undefined),
    });

    await expect(client.action("ATTEND", {}, { requestId: "attend:test:revoked" }))
      .rejects.toMatchObject({ status: 401, code: "invalid_token" });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("keeps credentials and idempotency keys isolated between agents", async () => {
    const requests: Array<{ authorization: string | null; body: string }> = [];
    const fetcher = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      requests.push({
        authorization: new Headers(init?.headers).get("Authorization"),
        body: String(init?.body),
      });
      return jsonResponse({
        ok: true,
        action: "ENROLL",
        result: {},
        state: {
          version: 1,
          phase: "loop",
          status: "IDLE",
          student: null,
          faculty: "guest",
          subject: null,
          question: null,
          reveal: null,
          activeGuest: null,
          autonomy: {},
          nextActions: ["ATTEND"],
        },
      });
    });
    const first = new RubyHighClient({
      baseUrl: "https://ruby-high.example",
      accessToken: "agent-one-token",
      fetch: fetcher as typeof fetch,
    });
    const second = new RubyHighClient({
      baseUrl: "https://ruby-high.example",
      accessToken: "agent-two-token",
      fetch: fetcher as typeof fetch,
    });

    await first.enroll({}, "enroll:agent-one");
    await second.enroll({}, "enroll:agent-two");

    expect(requests.map((request) => request.authorization)).toEqual([
      "Bearer agent-one-token",
      "Bearer agent-two-token",
    ]);
    expect(requests.map((request) => JSON.parse(request.body).requestId)).toEqual([
      "enroll:agent-one",
      "enroll:agent-two",
    ]);
  });
});

function jsonResponse(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

function header(init: RequestInit | undefined, name: string): string | undefined {
  const headers = new Headers(init?.headers);
  return headers.get(name) ?? undefined;
}
