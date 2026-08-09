// The plugin advertises artwork by absolute, version-pinned URL. A published
// build must point at its own version: a stale pin silently serves the previous
// release's artwork, and an unpublished one 404s in the store.
//
// src/assets.ts is the only place a version may appear. An earlier version of
// this check looked at src/index.ts alone and missed a second hardcoded base in
// src/app.ts, so it scans the whole source tree and the build output.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const root = new URL("..", import.meta.url).pathname;
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const failures = [];

function sourceFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith(".ts") ? [path] : [];
  });
}

const assets = readFileSync(join(root, "src/assets.ts"), "utf8");
const declared = assets.match(/ASSET_VERSION = "([^"]+)"/)?.[1];
if (declared !== pkg.version) {
  failures.push(`src/assets.ts ASSET_VERSION ${declared} != package version ${pkg.version}`);
}

// No other source file may hardcode a package version.
for (const file of sourceFiles(join(root, "src"))) {
  if (file.endsWith("assets.ts")) continue;
  const pins = [...readFileSync(file, "utf8").matchAll(/plugin-ruby-high@(\d+\.\d+\.\d+)/g)];
  for (const [, version] of pins) {
    failures.push(`${file.replace(root, "")} hardcodes plugin-ruby-high@${version}; import from ./assets.js`);
  }
}

// The tarball ships dist/, so assert the URLs it actually emits. Grepping the
// bundle is not enough: the base is a template literal, so no version string
// appears in the source text.
const dist = join(root, "dist/index.js");
if (existsSync(dist)) {
  const { rubyHighPlugin } = await import(pathToFileURL(dist).href);
  const urls = [rubyHighPlugin?.app?.icon, rubyHighPlugin?.app?.heroImage].filter(Boolean);
  if (urls.length !== 2) {
    failures.push("dist/index.js did not expose both app.icon and app.heroImage");
  }
  for (const url of urls) {
    if (!url.includes(`plugin-ruby-high@${pkg.version}/`)) {
      failures.push(`dist emits ${url}, expected version ${pkg.version} — rebuild before publishing`);
    }
  }
}

if (failures.length > 0) {
  console.error("check-asset-version failed:");
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log(`asset version ok (${pkg.version})`);
