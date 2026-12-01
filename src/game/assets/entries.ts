/**
 * The asset list (P1-06), split out of manifest.ts in P4-02 so Node tools (tools/build-atlas.ts)
 * can import it: no Phaser, no Vite. Keys match `visualKey` / `iconKey` values used in `src/data/**`.
 * `path` is repo-relative (assets/svg/...); `width`/`height` are the logical size (the SVG viewBox).
 *
 * Conventions: unit art faces +x (east); turret heads face +x and rotate about the centre of their
 * 96x96 box; `tower-pulse` is the static base (the head is drawn on top, keyed by tier).
 *
 * Adding art: append an entry here, then run `npm run atlas` (tests/assets/atlas.test.ts fails
 * until the atlas is rebuilt; the game still loads a missing key as a single SVG meanwhile).
 */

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
  // units (P5-14)
  ...unit('mender'),
  ...unit('burrower'),
  ...bossUnit('hive-queen', 208),
  // end units (P5-14)

  e('tower-pulse', 'towers/pulse-base.svg', 96, 96),
  e('tower-pulse-head', 'towers/pulse-head-base.svg', 96, 96),
  e('tower-pulse-a3', 'towers/pulse-head-a3.svg', 96, 96),
  e('tower-pulse-a4', 'towers/pulse-head-a4.svg', 96, 96),
  e('tower-pulse-b3', 'towers/pulse-head-b3.svg', 96, 96),
  e('tower-pulse-b4', 'towers/pulse-head-b4.svg', 96, 96),
  e('proj-pulse', 'towers/pulse-projectile.svg', 32, 16),
  // P6-11 (paths v2 art: T5 heads, path C heads, C mod overlays)
  e('tower-pulse-a5', 'towers/pulse-head-a5.svg', 96, 96),
  e('tower-pulse-b5', 'towers/pulse-head-b5.svg', 96, 96),
  e('tower-pulse-c3', 'towers/pulse-head-c3.svg', 96, 96),
  e('tower-pulse-c4', 'towers/pulse-head-c4.svg', 96, 96),
  e('tower-pulse-c5', 'towers/pulse-head-c5.svg', 96, 96),
  e('tower-pulse-mod-c1', 'towers/pulse-mod-c1.svg', 96, 96),
  e('tower-pulse-mod-c2', 'towers/pulse-mod-c2.svg', 96, 96),
  e('tower-scatter-a5', 'towers/scatter-head-a5.svg', 96, 96),
  e('tower-scatter-b5', 'towers/scatter-head-b5.svg', 96, 96),
  e('tower-scatter-c3', 'towers/scatter-head-c3.svg', 96, 96),
  e('tower-scatter-c4', 'towers/scatter-head-c4.svg', 96, 96),
  e('tower-scatter-c5', 'towers/scatter-head-c5.svg', 96, 96),
  e('tower-scatter-mod-c1', 'towers/scatter-mod-c1.svg', 96, 96),
  e('tower-scatter-mod-c2', 'towers/scatter-mod-c2.svg', 96, 96),
  e('tower-sniper-a5', 'towers/sniper-head-a5.svg', 96, 96),
  e('tower-sniper-b5', 'towers/sniper-head-b5.svg', 96, 96),
  e('tower-sniper-c3', 'towers/sniper-head-c3.svg', 96, 96),
  e('tower-sniper-c4', 'towers/sniper-head-c4.svg', 96, 96),
  e('tower-sniper-c5', 'towers/sniper-head-c5.svg', 96, 96),
  e('tower-sniper-mod-c1', 'towers/sniper-mod-c1.svg', 96, 96),
  e('tower-sniper-mod-c2', 'towers/sniper-mod-c2.svg', 96, 96),
  e('tower-missile-a5', 'towers/missile-head-a5.svg', 96, 96),
  e('tower-missile-b5', 'towers/missile-head-b5.svg', 96, 96),
  e('tower-missile-c3', 'towers/missile-head-c3.svg', 96, 96),
  e('tower-missile-c4', 'towers/missile-head-c4.svg', 96, 96),
  e('tower-missile-c5', 'towers/missile-head-c5.svg', 96, 96),
  e('tower-missile-mod-c1', 'towers/missile-mod-c1.svg', 96, 96),
  e('tower-missile-mod-c2', 'towers/missile-mod-c2.svg', 96, 96),
  // end P6-11
  // tier art (P5-54): per-upgrade mod overlays + T2 base plating
  e('tower-pulse-mod-a1', 'towers/pulse-mod-a1.svg', 96, 96),
  e('tower-pulse-mod-a2', 'towers/pulse-mod-a2.svg', 96, 96),
  e('tower-pulse-mod-b1', 'towers/pulse-mod-b1.svg', 96, 96),
  e('tower-pulse-mod-b2', 'towers/pulse-mod-b2.svg', 96, 96),
  e('tower-pulse-base-t2', 'towers/pulse-base-t2.svg', 96, 96),
  e('tower-scatter-mod-a1', 'towers/scatter-mod-a1.svg', 96, 96),
  e('tower-scatter-mod-a2', 'towers/scatter-mod-a2.svg', 96, 96),
  e('tower-scatter-mod-b1', 'towers/scatter-mod-b1.svg', 96, 96),
  e('tower-scatter-mod-b2', 'towers/scatter-mod-b2.svg', 96, 96),
  e('tower-scatter-base-t2', 'towers/scatter-base-t2.svg', 96, 96),
  e('tower-sniper-mod-a1', 'towers/sniper-mod-a1.svg', 96, 96),
  e('tower-sniper-mod-a2', 'towers/sniper-mod-a2.svg', 96, 96),
  e('tower-sniper-mod-b1', 'towers/sniper-mod-b1.svg', 96, 96),
  e('tower-sniper-mod-b2', 'towers/sniper-mod-b2.svg', 96, 96),
  e('tower-sniper-base-t2', 'towers/sniper-base-t2.svg', 96, 96),
  e('tower-missile-mod-a1', 'towers/missile-mod-a1.svg', 96, 96),
  e('tower-missile-mod-a2', 'towers/missile-mod-a2.svg', 96, 96),
  e('tower-missile-mod-b1', 'towers/missile-mod-b1.svg', 96, 96),
  e('tower-missile-mod-b2', 'towers/missile-mod-b2.svg', 96, 96),
  e('tower-missile-base-t2', 'towers/missile-base-t2.svg', 96, 96),
  e('tower-cryo-mod-a1', 'towers/cryo-mod-a1.svg', 96, 96),
  e('tower-cryo-mod-a2', 'towers/cryo-mod-a2.svg', 96, 96),
  e('tower-cryo-mod-b1', 'towers/cryo-mod-b1.svg', 96, 96),
  e('tower-cryo-mod-b2', 'towers/cryo-mod-b2.svg', 96, 96),
  e('tower-cryo-base-t2', 'towers/cryo-base-t2.svg', 96, 96),
  // end tier art (P5-54)
  // P6-12: paths v2 art (T5 heads, path C heads and mods, new fx, projectiles and ability icons)
  e('tower-cryo-a5', 'towers/cryo-head-a5.svg', 96, 96),
  e('tower-cryo-b5', 'towers/cryo-head-b5.svg', 96, 96),
  e('tower-cryo-c3', 'towers/cryo-head-c3.svg', 96, 96),
  e('tower-cryo-c4', 'towers/cryo-head-c4.svg', 96, 96),
  e('tower-cryo-c5', 'towers/cryo-head-c5.svg', 96, 96),
  e('tower-cryo-mod-c1', 'towers/cryo-mod-c1.svg', 96, 96),
  e('tower-cryo-mod-c2', 'towers/cryo-mod-c2.svg', 96, 96),
  e('tower-arc-a5', 'towers/arc-head-a5.svg', 96, 96),
  e('tower-arc-b5', 'towers/arc-head-b5.svg', 96, 96),
  e('tower-arc-c3', 'towers/arc-head-c3.svg', 96, 96),
  e('tower-arc-c4', 'towers/arc-head-c4.svg', 96, 96),
  e('tower-arc-c5', 'towers/arc-head-c5.svg', 96, 96),
  e('tower-arc-mod-c1', 'towers/arc-mod-c1.svg', 96, 96),
  e('tower-arc-mod-c2', 'towers/arc-mod-c2.svg', 96, 96),
  e('tower-drone-a5', 'towers/drone-head-a5.svg', 96, 96),
  e('tower-drone-b5', 'towers/drone-head-b5.svg', 96, 96),
  e('tower-drone-c3', 'towers/drone-head-c3.svg', 96, 96),
  e('tower-drone-c4', 'towers/drone-head-c4.svg', 96, 96),
  e('tower-drone-c5', 'towers/drone-head-c5.svg', 96, 96),
  e('tower-drone-mod-c1', 'towers/drone-mod-c1.svg', 96, 96),
  e('tower-drone-mod-c2', 'towers/drone-mod-c2.svg', 96, 96),
  e('tower-ore-a5', 'towers/ore-head-a5.svg', 96, 96),
  e('tower-ore-b5', 'towers/ore-head-b5.svg', 96, 96),
  e('tower-ore-c3', 'towers/ore-head-c3.svg', 96, 96),
  e('tower-ore-c4', 'towers/ore-head-c4.svg', 96, 96),
  e('tower-ore-c5', 'towers/ore-head-c5.svg', 96, 96),
  e('tower-ore-mod-c1', 'towers/ore-mod-c1.svg', 96, 96),
  e('tower-ore-mod-c2', 'towers/ore-mod-c2.svg', 96, 96),
  e('proj-cryo-mine', 'towers/cryo-mine.svg', 32, 32),
  e('fx-arc-field', 'towers/arc-field.svg', 96, 96),
  e('fx-recon-ping', 'towers/drone-ping.svg', 96, 96),
  e('fx-ore-blast', 'towers/ore-blast.svg', 96, 96),
  e('proj-ore-drill', 'towers/ore-drill.svg', 40, 16),
  e('ability-ice-age', 'towers/cryo-ability-ice-age.svg', 48, 48),
  e('ability-cold-snap', 'towers/cryo-ability-cold-snap.svg', 48, 48),
  e('ability-cataclysm', 'towers/arc-ability-cataclysm.svg', 48, 48),
  e('ability-overload-grid', 'towers/arc-ability-overload-grid.svg', 48, 48),
  e('ability-field-surge', 'towers/arc-ability-field-surge.svg', 48, 48),
  e('ability-hive-frenzy', 'towers/drone-ability-hive-frenzy.svg', 48, 48),
  e('ability-ion-lance', 'towers/drone-ability-ion-lance.svg', 48, 48),
  e('ability-recon-strike', 'towers/drone-ability-recon-strike.svg', 48, 48),
  e('ability-overwatch-eye', 'towers/drone-ability-overwatch-eye.svg', 48, 48),
  e('ability-mother-lode', 'towers/ore-ability-mother-lode.svg', 48, 48),
  e('ability-detonate', 'towers/ore-ability-detonate.svg', 48, 48),
  // end P6-12

  e('bg-dustfall-mine', 'maps/bg-dustfall-mine.svg', 1280, 900),

  // maps (P2-11)
  e('bg-verdant-hollow', 'maps/bg-verdant-hollow.svg', 1280, 900),
  e('bg-rimeholm-colony', 'maps/bg-rimeholm-colony.svg', 1280, 900),
  e('bg-cinder-rift', 'maps/bg-cinder-rift.svg', 1280, 900), // P5-20
  // end maps (P2-11)
  // maps (P5-21)
  e('bg-orbit-nine', 'maps/bg-orbit-nine.svg', 1280, 900),
  // end maps (P5-21)
  // maps (P5-23)
  e('bg-crystal-caverns', 'maps/bg-crystal-caverns.svg', 1280, 900),
  // end maps (P5-23)
  // maps (P5-22)
  e('bg-tidewater-docks', 'maps/bg-tidewater-docks.svg', 1280, 900),
  // end maps (P5-22)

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
  e('tower-arc-mod-a1', 'towers/arc-mod-a1.svg', 96, 96),
  e('tower-arc-mod-a2', 'towers/arc-mod-a2.svg', 96, 96),
  e('tower-arc-mod-b1', 'towers/arc-mod-b1.svg', 96, 96),
  e('tower-arc-mod-b2', 'towers/arc-mod-b2.svg', 96, 96),
  e('tower-arc-base-t2', 'towers/arc-base-t2.svg', 96, 96),
  e('tower-drone-mod-a1', 'towers/drone-mod-a1.svg', 96, 96),
  e('tower-drone-mod-a2', 'towers/drone-mod-a2.svg', 96, 96),
  e('tower-drone-mod-b1', 'towers/drone-mod-b1.svg', 96, 96),
  e('tower-drone-mod-b2', 'towers/drone-mod-b2.svg', 96, 96),
  e('tower-drone-base-t2', 'towers/drone-base-t2.svg', 96, 96),
  e('tower-ore-mod-a1', 'towers/ore-mod-a1.svg', 96, 96),
  e('tower-ore-mod-a2', 'towers/ore-mod-a2.svg', 96, 96),
  e('tower-ore-mod-b1', 'towers/ore-mod-b1.svg', 96, 96),
  e('tower-ore-mod-b2', 'towers/ore-mod-b2.svg', 96, 96),
  e('tower-ore-base-t2', 'towers/ore-base-t2.svg', 96, 96),
  e('tower-laser-mod-a1', 'towers/laser-mod-a1.svg', 96, 96),
  e('tower-laser-mod-a2', 'towers/laser-mod-a2.svg', 96, 96),
  e('tower-laser-mod-b1', 'towers/laser-mod-b1.svg', 96, 96),
  e('tower-laser-mod-b2', 'towers/laser-mod-b2.svg', 96, 96),
  e('tower-laser-base-t2', 'towers/laser-base-t2.svg', 96, 96),
  e('tower-drone-craft-a1', 'towers/drone-craft-a1.svg', 40, 40),
  e('tower-drone-craft-a2', 'towers/drone-craft-a2.svg', 40, 40),
  e('tower-drone-craft-b1', 'towers/drone-craft-b1.svg', 40, 40),
  e('tower-drone-craft-b2', 'towers/drone-craft-b2.svg', 40, 40),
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

  // phase 3 art (P3-10)
  e('hero-rook-head', 'heroes/rook-head.svg', 96, 96),
  e('hero-vega-head', 'heroes/vega-head.svg', 96, 96),
  e('hero-rook-l4', 'heroes/rook-head-l4.svg', 96, 96),
  e('hero-vega-l4', 'heroes/vega-head-l4.svg', 96, 96),
  e('hero-rook-l7', 'heroes/rook-head-l7.svg', 96, 96),
  e('hero-vega-l7', 'heroes/vega-head-l7.svg', 96, 96),
  e('hero-rook-l10', 'heroes/rook-head-l10.svg', 96, 96),
  e('hero-vega-l10', 'heroes/vega-head-l10.svg', 96, 96),
  e('hero-rook', 'heroes/rook-base.svg', 96, 96),
  e('hero-vega', 'heroes/vega-base.svg', 96, 96),
  e('hero-rook-portrait', 'heroes/rook-portrait.svg', 96, 96),
  e('hero-vega-portrait', 'heroes/vega-portrait.svg', 96, 96),
  e('ability-rally', 'ui/ability-rally.svg', 48, 48),
  e('ability-airstrike', 'ui/ability-airstrike.svg', 48, 48),
  e('ability-overload-beam', 'ui/ability-overload-beam.svg', 48, 48),
  e('ability-orbital-lance', 'ui/ability-orbital-lance.svg', 48, 48),
  // P5-40: Juno
  e('hero-juno-head', 'heroes/juno-head.svg', 96, 96),
  e('hero-juno-l4', 'heroes/juno-head-l4.svg', 96, 96),
  e('hero-juno-l7', 'heroes/juno-head-l7.svg', 96, 96),
  e('hero-juno-l10', 'heroes/juno-head-l10.svg', 96, 96),
  e('hero-juno', 'heroes/juno-base.svg', 96, 96),
  e('hero-juno-portrait', 'heroes/juno-portrait.svg', 96, 96),
  e('ability-overclock', 'heroes/juno-ability-overclock.svg', 48, 48),
  e('ability-deploy-sentry', 'heroes/juno-ability-deploy-sentry.svg', 48, 48),
  e('drop-spike-strip', 'ui/drop-spike-strip.svg', 48, 48),
  e('drop-orbital-strike', 'ui/drop-orbital-strike.svg', 48, 48),
  e('drop-shield-patch', 'ui/drop-shield-patch.svg', 48, 48),
  e('drop-cash-crate', 'ui/drop-cash-crate.svg', 48, 48),
  // P5-65 Support Drops
  e('drop-turret-pod', 'ui/drop-turret-pod.svg', 48, 48),
  e('drop-emp-burst', 'ui/drop-emp-burst.svg', 48, 48),
  e('drop-bounty-beacon', 'ui/drop-bounty-beacon.svg', 48, 48),
  // end P5-65
  e('world-spike-strip', 'fx/world-spike-strip.svg', 64, 32),
  e('world-orbital-strike', 'fx/world-orbital-strike.svg', 96, 96),
  e('world-shield-patch', 'fx/world-shield-patch.svg', 64, 64),
  e('world-cash-crate', 'fx/world-cash-crate.svg', 48, 48),
  e('research-kinetic', 'ui/research-kinetic.svg', 48, 48),
  e('research-ordnance', 'ui/research-ordnance.svg', 48, 48),
  e('research-tech', 'ui/research-tech.svg', 48, 48),
  e('research-logistics', 'ui/research-logistics.svg', 48, 48),
  e('research-node-locked', 'ui/research-node-locked.svg', 64, 64),
  e('research-node-available', 'ui/research-node-available.svg', 64, 64),
  e('research-node-owned', 'ui/research-node-owned.svg', 64, 64),
  e('medal-bronze', 'ui/medal-bronze.svg', 48, 48),
  e('medal-silver', 'ui/medal-silver.svg', 48, 48),
  e('medal-gold', 'ui/medal-gold.svg', 48, 48),
  e('medal-challenge', 'ui/medal-challenge.svg', 48, 48),
  e('medal-empty', 'ui/medal-empty.svg', 48, 48),
  // P5-67 medals
  e('medal-black', 'ui/medal-black.svg', 48, 48),
  e('medal-boss-rush', 'ui/medal-boss-rush.svg', 48, 48),
  e('medal-deflation', 'ui/medal-deflation.svg', 48, 48),
  // end P5-67 medals
  e('icon-shard', 'ui/icon-shard.svg', 48, 48),
  e('icon-xp', 'ui/icon-xp.svg', 48, 48),
  e('badge-level', 'ui/badge-level.svg', 64, 64),
  // end phase 3 art (P3-10)
  // P4-23 art polish
  e('proj-bomblet', 'towers/missile-bomblet.svg', 24, 12),
  e('proj-scatter-blade', 'towers/scatter-blade.svg', 24, 24),
  e('proj-scatter-nova', 'towers/scatter-nova.svg', 28, 28),
  e('proj-cryo-lance', 'towers/cryo-lance.svg', 48, 16),
  e('fx-cryo-pulse', 'fx/fx-cryo-pulse.svg', 96, 96),
  e('tower-drone-gunship', 'towers/drone-gunship.svg', 40, 40),
  // end P4-23
  // P5-12 inferno art (fenced)
  e('tower-inferno', 'towers/inferno-base.svg', 96, 96),
  e('tower-inferno-head', 'towers/inferno-head-base.svg', 96, 96),
  e('tower-inferno-a3', 'towers/inferno-head-a3.svg', 96, 96),
  e('tower-inferno-a4', 'towers/inferno-head-a4.svg', 96, 96),
  e('tower-inferno-b3', 'towers/inferno-head-b3.svg', 96, 96),
  e('tower-inferno-b4', 'towers/inferno-head-b4.svg', 96, 96),
  e('tower-inferno-mod-a1', 'towers/inferno-mod-a1.svg', 96, 96),
  e('tower-inferno-mod-a2', 'towers/inferno-mod-a2.svg', 96, 96),
  e('tower-inferno-mod-b1', 'towers/inferno-mod-b1.svg', 96, 96),
  e('tower-inferno-mod-b2', 'towers/inferno-mod-b2.svg', 96, 96),
  e('tower-inferno-base-t2', 'towers/inferno-base-t2.svg', 96, 96),
  e('fx-inferno-cone', 'fx/fx-inferno-cone.svg', 96, 96),
  e('fx-inferno-ring', 'fx/fx-inferno-ring.svg', 96, 96),
  e('ability-phoenix-furnace', 'ui/ability-phoenix-furnace.svg', 48, 48),
  // end P5-12
  // P5-11 radar art
  e('tower-radar', 'towers/radar-base.svg', 96, 96),
  e('tower-radar-head', 'towers/radar-head-base.svg', 96, 96),
  e('tower-radar-a3', 'towers/radar-head-a3.svg', 96, 96),
  e('tower-radar-a4', 'towers/radar-head-a4.svg', 96, 96),
  e('tower-radar-b3', 'towers/radar-head-b3.svg', 96, 96),
  e('tower-radar-b4', 'towers/radar-head-b4.svg', 96, 96),
  e('tower-radar-mod-a1', 'towers/radar-mod-a1.svg', 96, 96),
  e('tower-radar-mod-a2', 'towers/radar-mod-a2.svg', 96, 96),
  e('tower-radar-mod-b1', 'towers/radar-mod-b1.svg', 96, 96),
  e('tower-radar-mod-b2', 'towers/radar-mod-b2.svg', 96, 96),
  e('tower-radar-base-t2', 'towers/radar-base-t2.svg', 96, 96),
  e('ability-satellite-uplink', 'towers/radar-ability-uplink.svg', 48, 48),
  // end P5-11
  // P5-10 Gravity Well art
  e('tower-gravity', 'towers/gravity-base.svg', 96, 96),
  e('tower-gravity-head', 'towers/gravity-head-base.svg', 96, 96),
  e('tower-gravity-a3', 'towers/gravity-head-a3.svg', 96, 96),
  e('tower-gravity-a4', 'towers/gravity-head-a4.svg', 96, 96),
  e('tower-gravity-b3', 'towers/gravity-head-b3.svg', 96, 96),
  e('tower-gravity-b4', 'towers/gravity-head-b4.svg', 96, 96),
  e('tower-gravity-mod-a1', 'towers/gravity-mod-a1.svg', 96, 96),
  e('tower-gravity-mod-a2', 'towers/gravity-mod-a2.svg', 96, 96),
  e('tower-gravity-mod-b1', 'towers/gravity-mod-b1.svg', 96, 96),
  e('tower-gravity-mod-b2', 'towers/gravity-mod-b2.svg', 96, 96),
  e('tower-gravity-base-t2', 'towers/gravity-base-t2.svg', 96, 96),
  e('fx-gravity-pulse', 'towers/gravity-pulse.svg', 96, 96),
  e('fx-gravity-implosion', 'towers/gravity-implosion.svg', 96, 96),
  e('ability-event-horizon', 'towers/gravity-ability-horizon.svg', 48, 48),
  // end P5-10
  // P6-13 paths v2 art: T5 heads, path C heads/mods, ability icons, jam fx
  e('tower-laser-a5', 'towers/laser-head-a5.svg', 96, 96),
  e('tower-laser-b5', 'towers/laser-head-b5.svg', 96, 96),
  e('tower-laser-c3', 'towers/laser-head-c3.svg', 96, 96),
  e('tower-laser-c4', 'towers/laser-head-c4.svg', 96, 96),
  e('tower-laser-c5', 'towers/laser-head-c5.svg', 96, 96),
  e('tower-laser-mod-c1', 'towers/laser-mod-c1.svg', 96, 96),
  e('tower-laser-mod-c2', 'towers/laser-mod-c2.svg', 96, 96),
  e('tower-gravity-a5', 'towers/gravity-head-a5.svg', 96, 96),
  e('tower-gravity-b5', 'towers/gravity-head-b5.svg', 96, 96),
  e('tower-gravity-c3', 'towers/gravity-head-c3.svg', 96, 96),
  e('tower-gravity-c4', 'towers/gravity-head-c4.svg', 96, 96),
  e('tower-gravity-c5', 'towers/gravity-head-c5.svg', 96, 96),
  e('tower-gravity-mod-c1', 'towers/gravity-mod-c1.svg', 96, 96),
  e('tower-gravity-mod-c2', 'towers/gravity-mod-c2.svg', 96, 96),
  e('tower-radar-a5', 'towers/radar-head-a5.svg', 96, 96),
  e('tower-radar-b5', 'towers/radar-head-b5.svg', 96, 96),
  e('tower-radar-c3', 'towers/radar-head-c3.svg', 96, 96),
  e('tower-radar-c4', 'towers/radar-head-c4.svg', 96, 96),
  e('tower-radar-c5', 'towers/radar-head-c5.svg', 96, 96),
  e('tower-radar-mod-c1', 'towers/radar-mod-c1.svg', 96, 96),
  e('tower-radar-mod-c2', 'towers/radar-mod-c2.svg', 96, 96),
  e('tower-inferno-a5', 'towers/inferno-head-a5.svg', 96, 96),
  e('tower-inferno-b5', 'towers/inferno-head-b5.svg', 96, 96),
  e('tower-inferno-c3', 'towers/inferno-head-c3.svg', 96, 96),
  e('tower-inferno-c4', 'towers/inferno-head-c4.svg', 96, 96),
  e('tower-inferno-c5', 'towers/inferno-head-c5.svg', 96, 96),
  e('tower-inferno-mod-c1', 'towers/inferno-mod-c1.svg', 96, 96),
  e('tower-inferno-mod-c2', 'towers/inferno-mod-c2.svg', 96, 96),
  e('ability-sunspear', 'ui/ability-sunspear.svg', 48, 48),
  e('ability-black-hole', 'ui/ability-black-hole.svg', 48, 48),
  e('ability-tsunami', 'ui/ability-tsunami.svg', 48, 48),
  e('ability-targeting-lock', 'ui/ability-targeting-lock.svg', 48, 48),
  e('ability-orbital-overdrive', 'ui/ability-orbital-overdrive.svg', 48, 48),
  e('ability-blackout', 'ui/ability-blackout.svg', 48, 48),
  e('fx-radar-jam', 'fx/fx-radar-jam.svg', 96, 96),
  // end P6-13
  // P5-13 enemies I
  ...unit('aegis'),
  ...unit('phantom'),
  // end P5-13
];

/** Raster scale applied to every SVG (atlas pages and single-SVG loads alike). */
export const SVG_RASTER_SCALE = 2;

/**
 * Entries kept OUT of the atlas: the full-screen map backgrounds. Since G7 F8 Boot does not load
 * them at all; the Game scene loads the one its map needs (see `loadBackground` in manifest.ts).
 */
export function inAtlas(m: AssetEntry): boolean {
  return !isBackground(m);
}

/** G7 F8: a map background (`bg-*`), loaded per match instead of at boot. */
export function isBackground(m: Pick<AssetEntry, 'key'>): boolean {
  return m.key.startsWith('bg-');
}

/**
 * G7 F8: raster scale of a map background. The game canvas is a fixed 1600x900 (Scale.FIT
 * stretches it with CSS, whatever the device pixel ratio), so the 1280x900 play area is exactly
 * 1280x900 canvas pixels: rasterising the SVG any bigger only costs time and texture memory
 * (2x was 4x the pixels, 18 MB per background).
 */
export const BG_RASTER_SCALE = 1;

/**
 * G7 F8: pre-rasterised map thumbnails (`npm run atlas` writes `assets/thumbs/<bgKey>.png` and
 * the full-size `assets/thumbs/full/<bgKey>.png`, plus `thumbs.json` with the input hash that
 * tests/assets/g7-boot-thumbs.test.ts checks). The size
 * keeps the 1280:900 background aspect and is about the Map Select card's 420x295 draw size.
 */
export const BG_THUMB = { width: 448, height: 315 } as const;

/** Texture key of a background's thumbnail (`thumb-bg-dustfall-mine`). */
export const thumbKey = (bgKey: string): string => `thumb-${bgKey}`;

/** Repo-relative path of a background's thumbnail PNG. */
export const thumbPath = (bgKey: string): string => `assets/thumbs/${bgKey}.png`;

/** G7 F8: repo-relative path of a background's pre-rasterised (1280x900) PNG. */
export const bgRasterPath = (bgKey: string): string => `assets/thumbs/full/${bgKey}.png`;
