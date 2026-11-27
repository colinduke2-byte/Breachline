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

  // maps (P2-11)
  e('bg-verdant-hollow', 'maps/bg-verdant-hollow.svg', 1280, 900),
  e('bg-rimeholm-colony', 'maps/bg-rimeholm-colony.svg', 1280, 900),
  // end maps (P2-11)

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

  // towers (P2-13)
  e('tower-scatter', 'towers/scatter-base.svg', 96, 96),
  e('tower-scatter-head', 'towers/scatter-head-base.svg', 96, 96),
  e('tower-scatter-a3', 'towers/scatter-head-a3.svg', 96, 96),
  e('tower-scatter-a4', 'towers/scatter-head-a4.svg', 96, 96),
  e('tower-scatter-b3', 'towers/scatter-head-b3.svg', 96, 96),
  e('tower-scatter-b4', 'towers/scatter-head-b4.svg', 96, 96),
  e('tower-sniper', 'towers/sniper-base.svg', 96, 96),
  e('tower-sniper-head', 'towers/sniper-head-base.svg', 96, 96),
  e('tower-sniper-a3', 'towers/sniper-head-a3.svg', 96, 96),
  e('tower-sniper-a4', 'towers/sniper-head-a4.svg', 96, 96),
  e('tower-sniper-b3', 'towers/sniper-head-b3.svg', 96, 96),
  e('tower-sniper-b4', 'towers/sniper-head-b4.svg', 96, 96),
  e('tower-missile', 'towers/missile-base.svg', 96, 96),
  e('tower-missile-head', 'towers/missile-head-base.svg', 96, 96),
  e('tower-missile-a3', 'towers/missile-head-a3.svg', 96, 96),
  e('tower-missile-a4', 'towers/missile-head-a4.svg', 96, 96),
  e('tower-missile-b3', 'towers/missile-head-b3.svg', 96, 96),
  e('tower-missile-b4', 'towers/missile-head-b4.svg', 96, 96),
  e('tower-cryo', 'towers/cryo-base.svg', 96, 96),
  e('tower-cryo-head', 'towers/cryo-head-base.svg', 96, 96),
  e('tower-cryo-a3', 'towers/cryo-head-a3.svg', 96, 96),
  e('tower-cryo-a4', 'towers/cryo-head-a4.svg', 96, 96),
  e('tower-cryo-b3', 'towers/cryo-head-b3.svg', 96, 96),
  e('tower-cryo-b4', 'towers/cryo-head-b4.svg', 96, 96),
  e('tower-arc', 'towers/arc-base.svg', 96, 96),
  e('tower-arc-head', 'towers/arc-head-base.svg', 96, 96),
  e('tower-arc-a3', 'towers/arc-head-a3.svg', 96, 96),
  e('tower-arc-a4', 'towers/arc-head-a4.svg', 96, 96),
  e('tower-arc-b3', 'towers/arc-head-b3.svg', 96, 96),
  e('tower-arc-b4', 'towers/arc-head-b4.svg', 96, 96),
  e('tower-drone', 'towers/drone-base.svg', 96, 96),
  e('tower-drone-head', 'towers/drone-head-base.svg', 96, 96),
  e('tower-drone-a3', 'towers/drone-head-a3.svg', 96, 96),
  e('tower-drone-a4', 'towers/drone-head-a4.svg', 96, 96),
  e('tower-drone-b3', 'towers/drone-head-b3.svg', 96, 96),
  e('tower-drone-b4', 'towers/drone-head-b4.svg', 96, 96),
  e('tower-ore', 'towers/ore-base.svg', 96, 96),
  e('tower-ore-head', 'towers/ore-head-base.svg', 96, 96),
  e('tower-ore-a3', 'towers/ore-head-a3.svg', 96, 96),
  e('tower-ore-a4', 'towers/ore-head-a4.svg', 96, 96),
  e('tower-ore-b3', 'towers/ore-head-b3.svg', 96, 96),
  e('tower-ore-b4', 'towers/ore-head-b4.svg', 96, 96),
  e('tower-laser', 'towers/laser-base.svg', 96, 96),
  e('tower-laser-head', 'towers/laser-head-base.svg', 96, 96),
  e('tower-laser-a3', 'towers/laser-head-a3.svg', 96, 96),
  e('tower-laser-a4', 'towers/laser-head-a4.svg', 96, 96),
  e('tower-laser-b3', 'towers/laser-head-b3.svg', 96, 96),
  e('tower-laser-b4', 'towers/laser-head-b4.svg', 96, 96),
  e('proj-scatter', 'towers/scatter-projectile.svg', 20, 20),
  e('proj-sniper', 'towers/sniper-projectile.svg', 64, 12),
  e('proj-missile', 'towers/missile-projectile.svg', 40, 18),
  e('proj-cryo', 'towers/cryo-projectile.svg', 64, 64),
  e('proj-arc', 'towers/arc-projectile.svg', 48, 16),
  e('proj-drone-dart', 'towers/drone-projectile.svg', 24, 10),
  e('proj-laser-beam', 'towers/laser-beam.svg', 64, 16),
  e('tower-drone-craft', 'towers/drone-craft.svg', 40, 40),
  e('proj-ore-pickup', 'towers/ore-pickup.svg', 32, 32),
  e('ability-maelstrom', 'ui/ability-maelstrom.svg', 48, 48),
  e('ability-supply-drop', 'ui/ability-supply-drop.svg', 48, 48),
  e('ability-overwatch', 'ui/ability-overwatch.svg', 48, 48),
  e('ability-bunker-buster', 'ui/ability-bunker-buster.svg', 48, 48),
  e('ability-shockwave', 'ui/ability-shockwave.svg', 48, 48),
  e('ability-absolute-zero', 'ui/ability-absolute-zero.svg', 48, 48),
  e('ability-tempest', 'ui/ability-tempest.svg', 48, 48),
  e('ability-strafing-run', 'ui/ability-strafing-run.svg', 48, 48),
  e('ability-orbital-strike', 'ui/ability-orbital-strike.svg', 48, 48),
  e('ability-central-reserve', 'ui/ability-central-reserve.svg', 48, 48),
  e('ability-solar-lance', 'ui/ability-solar-lance.svg', 48, 48),
  // end towers (P2-13)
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
