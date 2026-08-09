// The plugin advertises app-store artwork by absolute, version-pinned URL.
// A published build must point at its own version: a stale pin silently serves
// the previous release's artwork, and an unpublished one 404s in the store.
import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const source = readFileSync(new URL("../src/index.ts", import.meta.url), "utf8");

const declared = source.match(/const ASSET_VERSION = "([^"]+)"/)?.[1];
if (!declared) {
  console.error("check-asset-version: ASSET_VERSION not found in src/index.ts");
  process.exit(1);
}
if (declared !== pkg.version) {
  console.error(
    `check-asset-version: ASSET_VERSION ${declared} != package version ${pkg.version}.\n` +
    "Bump ASSET_VERSION in src/index.ts so published artwork resolves.",
  );
  process.exit(1);
}

const stalePins = [...source.matchAll(/plugin-ruby-high@(\d+\.\d+\.\d+)/g)]
  .map((match) => match[1])
  .filter((version) => version !== pkg.version);
if (stalePins.length > 0) {
  console.error(`check-asset-version: hardcoded version(s) ${[...new Set(stalePins)].join(", ")} in src/index.ts`);
  process.exit(1);
}

console.log(`asset version ok (${pkg.version})`);
