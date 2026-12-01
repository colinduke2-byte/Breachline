/**
 * P7-53: tuning for unit status overlays, pop confetti, speed trails, armour chips and the
 * spawn squash (all presentation only). Pure helpers live next to their users (UnitFx).
 */
export const UNIT_FX = {
  /** Overlay animation (High only; static under Reduce motion). */
  anim: {
    camoSpinMs: 9000,
    camoShimmerMs: 1300,
    camoShimmerAmp: 0.22,
    frozenGlintMs: 1100,
    frozenGlintAmp: 0.06,
    burnFlickerMs: 170,
    burnFlickerAmp: 0.1,
    burnRiseFrac: 0.05,
    stunSpinMs: 1500,
    regenPulseMs: 900,
  },
  /** Fortified steel plates (code overlay in the UnitFx Graphics). */
  plates: {
    count: 4,
    radiusFrac: 0.6,
    widthPx: 5,
    sweep: 0.8,
    fill: 0xb7c2d6,
    outline: 0x141a2b,
    rim: 0xe8eef8,
    glintMs: 2200,
  },
  /** Pop confetti: shards in the layer colour plus a white ring, scaled by layer tier. */
  pop: {
    pool: 64,
    ms: 360,
    /** Shards at tier 0 .. maxShards (Low: lowShards, no ring). */
    minShards: 5,
    maxShards: 8,
    lowShards: 3,
    /** Tier = log2(1 + layer RBE) / tierLog, clamped 0..1. */
    tierLog: 8,
    shardLenPx: [5, 9],
    travelPx: [16, 30],
    ringStartPx: 6,
    ringEndPx: [18, 34],
    ringAlpha: 0.9,
    outline: 0x141a2b,
    depth: 23,
  },
  /** Speed trail for fast layer types (def.speed >= minSpeed). */
  trail: {
    minSpeed: 2.8,
    lengthFrac: 1.5,
    widthFrac: 0.55,
    alpha: 0.55,
    coreAlpha: 0.7,
  },
  /** Armour chips: sparks when a fortified or multi-HP layer takes damage. */
  chip: {
    pool: 48,
    ms: 240,
    sparks: 4,
    lenPx: [5, 9],
    travelPx: [10, 20],
    color: 0xffe9a0,
    coreColor: 0xffffff,
    minGapMs: 90,
  },
  /** Squash-and-stretch on a popped unit's survivors and its spawned children. */
  squash: {
    ms: 280,
    amp: 0.38,
    waves: 2.2,
    /**
     * G7-D7: preallocated direct-mapped slots (unit id & (slots - 1); a power of two). Two live
     * squashes whose ids share a slot: the newer wins (the older just stops wobbling early).
     */
    slots: 1024,
  },
} as const;
