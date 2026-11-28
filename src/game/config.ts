/**
 * Game-layer configuration: which match to start and presentation constants for the Phaser layer.
 * NOT balance data (that lives in src/data/). These numbers only shape rendering and input feel.
 */

/**
 * Match defaults. The map, difficulty and mode come from the menus (`MatchConfig`, see
 * matchContent.ts); `?map=&difficulty=&mode=` override them for dev.
 */
export const MATCH = {
  /**
   * Final round override. `'data'` (P2-23) = each difficulty's own `finalRound` (40/60/80):
   * rounds past the authored set come from the freeplay generator. `'authored'` caps at the
   * authored round count, a number caps at N (dev only). Applied by `buildMatchContent`.
   */
  finalRound: 'data' as 'authored' | 'data' | number,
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

/**
 * Low-tier detection (PLAN §2.5, P4-02): average frame interval over the first seconds of a match;
 * above `slowFrameMs` (≈ 45 fps) the game suggests Graphics: Low once per session.
 */
export const LOW_TIER = {
  warmupMs: 1500,
  windowMs: 5000,
  slowFrameMs: 22,
  ignoreAboveMs: 250,
  toast: 'Running slow? Settings → Graphics: Low',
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
