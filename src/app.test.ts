import { describe, expect, it } from "vitest";
import { rubyHighRoutes } from "./app.js";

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
});
