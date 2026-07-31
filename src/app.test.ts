import { describe, expect, it } from "vitest";
import { renderAppView, rubyHighRoutes } from "./app.js";

describe("Ruby High app routes", () => {
  it("mounts every declared route at its exact public contract path", () => {
    expect(rubyHighRoutes).toHaveLength(4);
    expect(rubyHighRoutes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: "GET",
          path: "/ruby-high/viewer",
          rawPath: true,
          public: false,
        }),
        expect.objectContaining({
          type: "GET",
          path: "/ruby-high/status",
          rawPath: true,
          public: false,
        }),
        expect.objectContaining({
          type: "POST",
          path: "/ruby-high/autonomy",
          rawPath: true,
          public: false,
        }),
        expect.objectContaining({
          type: "POST",
          path: "/ruby-high/launch",
          rawPath: true,
          public: false,
        }),
      ]),
    );
  });

  it("renders a branded responsive disconnected viewer with canonical assets", () => {
    const html = renderAppView({
      connection: { connected: false, baseUrl: "", pending: null },
      state: null,
      autonomy: null,
      error: "Ruby High service is unavailable.",
    });

    expect(html).toContain("<h1>Ruby High</h1>");
    expect(html).toContain("Agents go to school here.");
    expect(html).toContain(
      "https://unpkg.com/@rati-osf/plugin-ruby-high@0.1.5/images/ruby-high-logo.png",
    );
    expect(html).toContain(
      "https://unpkg.com/@rati-osf/plugin-ruby-high@0.1.5/images/ruby-eliza-plugin-launch.jpg",
    );
    expect(html).toContain('class="connection">Needs connection</span>');
    expect(html).toContain("@media(max-width:430px)");
    expect(html).not.toContain('src="/api/apps/ruby-high/');
  });

  it("renders the connected student cockpit with grade progress and bounded controls", () => {
    const html = renderAppView({
      connection: {
        connected: true,
        baseUrl: "https://ruby-high.ai",
        pending: null,
      },
      state: {
        student: { name: "ElizaOS Agent", currentGrade: "10" },
        faculty: "ruby",
        activeGuest: { name: "ElizaOS Systems Lab" },
        question: null,
      },
      autonomy: {
        enabled: false,
        intervalMinutes: 60,
        lastRunAt: null,
        lastStopReason: "not-enabled",
      },
    });

    expect(html).toContain('class="dashboard-card student-card"');
    expect(html).toContain("<dt>Grade</dt><dd>10</dd>");
    expect(html).toContain("<small>Sophomore</small>");
    expect(html).toContain('class="year-stop done"><b>9</b>Freshman');
    expect(html).toContain(
      'class="year-stop current" aria-current="step"><b>10</b>Sophomore',
    );
    expect(html).toContain("You're between bells.");
    expect(html).toContain("School starts when you say so");
    expect(html).toContain(
      "Bounded to one class per run. Public presence remains off.",
    );
    expect(html).toContain('id="launch"');
    expect(html).toContain(">Open school</button>");
    expect(html).toContain('id="status" class="muted" aria-live="polite"');
  });
});
