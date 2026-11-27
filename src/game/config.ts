/**
 * Game-layer configuration: which match to start and presentation constants for the Phaser layer.
 * NOT balance data (that lives in src/data/). These numbers only shape rendering and input feel.
 */

/** Which match the Game scene builds (Phase 1: a single map and difficulty). */
export const MATCH = {
  mapId: 'dustfall-mine',
  difficultyId: 'medium',
  /**
   * Final round override. `'authored'` = the number of authored rounds when the round set is
   * shorter than the difficulty's `finalRound` (Phase 1: 10 rounds, Medium says 60). `'data'` =
   * use the difficulty's value. A number caps it. Applied by `buildMatchContent`, never in data.
   */
  finalRound: 'authored' as 'authored' | 'data' | number,
  /** Phase 1 has no meta layer yet: everything is unlocked (the sim's default when omitted). */
  unlockAll: true,
} as const;

/** Presentation / feel constants. */
export const FEEL = {
  /** Touch: the placement ghost is drawn this many logical px above the finger. */
  touchGhostOffset: 70,
  /** Frame deltas above this are clamped (tab switches, debugger pauses). */
  maxFrameMs: 250,
  /** Catch-up cap: at most `maxStepsPerSpeed × speed` sim ticks per rendered frame. */
  maxStepsPerSpeed: 4,
  /** Toast lifetime (ms of real time). */
  toastMs: 2600,
  /** "Soft" view-model fields (cash, lives, readiness) refresh at most this often (ms). */
  softRefreshMs: 100,
  /** The selected tower's pop counter refreshes at most this often (ms): it rebuilds a panel. */
  popsRefreshMs: 500,
  /** Tower base/head display size (art is a 96×96 box). */
  towerDisplay: 64,
  /** Unit display size = hitbox radius × this (art is a 64×64 box). */
  unitDisplayPerSize: 3.6,
  /** Projectile display size (art is 32×16). */
  projectileDisplay: { w: 26, h: 13 },
  /** Extra tap slop around a tower footprint when selecting (px). Min radius 28 for fingers. */
  selectSlop: 8,
  selectMinRadius: 28,
  /** Pop debris lifetime (ms) and pool size (÷4 with reduced effects). */
  popMs: 260,
  popPool: 96,
  /** Leak flash lifetime (ms). */
  leakMs: 400,
  /** Boss-hit shake. */
  shakeMs: 90,
  shakeIntensity: 0.003,
  shakeCooldownMs: 160,
  /** Turret head turn speed (radians per second) when tweening toward the sim's aim. */
  headTurnRate: 24,
} as const;

/** Render depths in the play area (the HUD uses 1000+). */
export const DEPTHS = {
  background: 0,
  rangeUnder: 5,
  towers: 10,
  units: 20,
  projectiles: 30,
  effects: 40,
  ghost: 50,
  debug: 2000,
} as const;
