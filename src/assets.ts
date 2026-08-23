/**
 * Single source of truth for published artwork URLs.
 *
 * The plugin advertises its app-store and viewer artwork by absolute URL, so a
 * published build must reference its own version: a stale pin silently serves
 * the previous release's artwork, and an unpublished one 404s in the store.
 * `npm run check` fails if this drifts from package.json, so it is the only
 * place a version may appear.
 */
export const ASSET_VERSION = "0.1.7";

export const RUBY_HIGH_ASSET_BASE =
  `https://unpkg.com/@rati-osf/plugin-ruby-high@${ASSET_VERSION}/images`;

export const assetUrl = (file: string): string => `${RUBY_HIGH_ASSET_BASE}/${file}`;
