/** Presentation constants for the P3-32 hero, hazard and Support Drop views. Not balance. */
export const SUPPORT_FX = {
  /** Hero head art swaps at these levels (`hero-<id>-l4/-l7/-l10`); below the first it is `-head`. */
  headLevels: [4, 7, 10],
  /** Level-up burst: ring life/radius/colour, text rise and life. */
  levelUp: {
    ringMs: 650,
    ringRadius: 96,
    ringColor: 0xffd84a,
    ring2Ms: 420,
    ring2Radius: 56,
    ring2Color: 0xffffff,
    textMs: 1100,
    textRisePx: 46,
    textFontPx: 26,
    textColor: '#ffe27a',
  },
  /** Spike Strip on the track. */
  hazard: {
    width: 64,
    height: 32,
    depth: 12,
    /** Alpha of a nearly spent strip (full when all pops remain). */
    minAlpha: 0.3,
    /** Fade-out after `hazardRemoved`. */
    fadeMs: 260,
    /** Placement pop-in. */
    dropMs: 180,
    dropScale: 1.6,
  },
  /** Support Drop world sprites. */
  drop: {
    /** The Core sits at the play-area edge under the side panel: shift Core FX left of it. */
    coreOffsetX: -78, // G6: matches exitCoreX(W) = W - 78 in tools/gen-common-bg.ts
    depth: 42,
    pool: 12,
    /** Shield patch pulse at the Core. */
    shield: { ms: 1100, size: 150, ringRadius: 130, ringColor: 0x6fe3ff, textColor: '#9ef0ff' },
    /** Cash crate: falls from above onto a spot near the Core, then pays out. */
    crate: { fallMs: 520, restMs: 500, fadeMs: 300, size: 58, fallPx: 320, offsetY: -150 },
    /** Orbital strike: ground scorch sprite at the target (the column is TowerFx's). */
    strike: { ms: 700, size: 190 },
    textFontPx: 30,
    textRisePx: 56,
    textMs: 1100,
    textStroke: '#0b1020',
    cashColor: '#ffd84a',
  },
} as const;
