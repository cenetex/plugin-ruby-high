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
});
