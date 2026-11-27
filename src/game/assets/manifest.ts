/**
 * Asset manifest (P1-06). Keys match `visualKey` / `iconKey` values used in `src/data/**`.
 * `path` is repo-relative (assets/svg/...); `width`/`height` are the logical size (the SVG viewBox).
 * `preloadAll` rasterises each SVG at 2x for crispness.
 *
 * Conventions: unit art faces +x (east); turret heads face +x and rotate about the centre of their
 * 96x96 box; `tower-pulse` is the static base (the head is drawn on top, keyed by tier).
 */
import type Phaser from 'phaser';

export interface AssetEntry {
  readonly key: string;
  readonly path: string;
  readonly width: number;
  readonly height: number;
}

const e = (key: string, path: string, width: number, height: number): AssetEntry => ({
  key,
  path: `assets/svg/${path}`,
  width,
  height,
});

const unit = (id: string): AssetEntry[] => [
  e(`unit-${id}`, `units/unit-${id}.svg`, 64, 64),
  e(`unit-${id}-pop-0`, `units/unit-${id}-pop-0.svg`, 64, 64),
  e(`unit-${id}-pop-1`, `units/unit-${id}-pop-1.svg`, 64, 64),
];

/** Boss: body, 3 damage overlays (`-dmg-0..2`) and a 4-frame explosion (`-pop-0..3`). */
const bossUnit = (id: string, size: number): AssetEntry[] => [
  e(`unit-${id}`, `units/unit-${id}.svg`, size, size),
  ...[0, 1, 2].map((i) => e(`unit-${id}-dmg-${i}`, `units/unit-${id}-dmg-${i}.svg`, size, size)),
  ...[0, 1, 2, 3].map((i) => e(`unit-${id}-pop-${i}`, `units/unit-${id}-pop-${i}.svg`, size, size)),
];

export const manifest: readonly AssetEntry[] = [
  ...unit('spark'),
  ...unit('drone'),
  ...unit('striker'),

  // units (P2-12) -- append-only block; keep separate from other builders' entries
  ...unit('racer'),
  ...unit('swarmer'),
  ...unit('void'),
  ...unit('cryo'),
  ...unit('hybrid'),
  ...unit('plated'),
  ...unit('prism'),
  ...unit('bulwark'),
  ...bossUnit('carrier', 128),
  ...bossUnit('dreadnought', 192),
  ...bossUnit('titan', 256),
  e('fx-camo', 'fx/fx-camo.svg', 64, 64),
  e('fx-regen', 'fx/fx-regen.svg', 64, 64),
  e('fx-flying', 'fx/fx-flying.svg', 64, 64),
  e('fx-frozen', 'fx/fx-frozen.svg', 64, 64),
  e('fx-burn', 'fx/fx-burn.svg', 64, 64),
  e('fx-stun', 'fx/fx-stun.svg', 64, 64),
  // end units (P2-12)

  e('tower-pulse', 'towers/pulse-base.svg', 96, 96),
  e('tower-pulse-head', 'towers/pulse-head-base.svg', 96, 96),
  e('tower-pulse-a3', 'towers/pulse-head-a3.svg', 96, 96),
  e('tower-pulse-a4', 'towers/pulse-head-a4.svg', 96, 96),
  e('tower-pulse-b3', 'towers/pulse-head-b3.svg', 96, 96),
  e('tower-pulse-b4', 'towers/pulse-head-b4.svg', 96, 96),
  e('proj-pulse', 'towers/pulse-projectile.svg', 32, 16),

  e('bg-dustfall-mine', 'maps/bg-dustfall-mine.svg', 1280, 900),

  e('icon-kinetic', 'ui/icon-kinetic.svg', 48, 48),
  e('icon-blast', 'ui/icon-blast.svg', 48, 48),
  e('icon-cryo', 'ui/icon-cryo.svg', 48, 48),
  e('icon-energy', 'ui/icon-energy.svg', 48, 48),
  e('icon-camo', 'ui/icon-camo.svg', 48, 48),
  e('icon-air', 'ui/icon-air.svg', 48, 48),
  e('icon-ground', 'ui/icon-ground.svg', 48, 48),
  e('icon-cash', 'ui/icon-cash.svg', 48, 48),
  e('icon-lives', 'ui/icon-lives.svg', 48, 48),
  e('icon-play', 'ui/icon-play.svg', 48, 48),
  e('icon-fastforward', 'ui/icon-fastforward.svg', 48, 48),
  e('icon-lock', 'ui/icon-lock.svg', 48, 48),
  e('ability-storm', 'ui/ability-storm.svg', 48, 48),
];

export const manifestKeys: readonly string[] = manifest.map((m) => m.key);

/** Raster scale applied to every SVG on load. */
export const SVG_RASTER_SCALE = 2;

/** Maps a repo-relative asset path to a URL the bundler serves. */
const urls = import.meta.glob('../../../assets/svg/**/*.svg', {
  query: '?url',
  import: 'default',
  eager: true,
}) as Record<string, string>;

export function assetUrl(path: string): string {
  const url = urls[`../../../${path}`];
  if (url === undefined) throw new Error(`asset not bundled: ${path}`);
  return toLoadableUrl(url);
}

/**
 * Production builds inline small SVGs as URL-encoded data URIs (`data:image/svg+xml,%3csvg…`).
 * Phaser's loader assumes every `data:` URI is base64 and calls `atob` on it, which throws.
 * Re-encode such URIs as base64 (UTF-8 safe). Other URLs pass through unchanged.
 */
export function toLoadableUrl(url: string): string {
  if (!url.startsWith('data:')) return url;
  const comma = url.indexOf(',');
  const meta = url.slice(5, comma);
  if (meta.endsWith(';base64')) return url;
  const text = decodeURIComponent(url.slice(comma + 1));
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i] as number);
  return `data:${meta || 'text/plain'};base64,${btoa(bin)}`;
}

/** Queue every manifest SVG on the scene's loader (call from `preload`). */
export function preloadAll(scene: Phaser.Scene): void {
  for (const m of manifest) {
    scene.load.svg(m.key, assetUrl(m.path), {
      width: m.width * SVG_RASTER_SCALE,
      height: m.height * SVG_RASTER_SCALE,
    });
  }
}
