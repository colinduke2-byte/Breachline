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

/**
 * P5-30 Graphics Low ("lite" views): what Low drops, beyond `reducedEffects` in Effects / TowerFx.
 * - Units are single sprites: no overlay sprites except a boss's damage stage. The status and
 *   modifier tells become a tint on the unit itself (first match wins, see `liteTint`), camo stays
 *   50% alpha and flying stays larger and drawn above ground units.
 * - At most `maxProjectiles` projectile sprites are drawn (the rest are hidden, hits are unaffected).
 */
export const GRAPHICS_LOW = {
  tint: {
    frozen: 0x8fe3ff,
    stun: 0xfff07a,
    burn: 0xff9a52,
    vulnerable: 0xc890ff,
    regen: 0xa8ffb0,
  },
  maxProjectiles: 96,
} as const;

/**
 * P5-30 sprite pools: created up front so the first busy round does not add sprites (each add
 * queues a full display-list depth sort), then grown in chunks of `growChunk` slots.
 */
export const POOLS = {
  units: 256,
  projectiles: 128,
  /** Overlay sprites of one kind are created this many slots at a time. */
  overlayChunk: 64,
  growChunk: 128,
} as const;

/**
 * P5-30 Graphics: Auto (the default); G7 F1 rules in src/game/loop/autoGraphics.ts. While the
 * match runs unpaused (build phase included), the p95 frame interval of each `windowMs` window is
 * checked: above `dropAboveMs` the game switches to Low (with a toast), unless the window is a
 * steady capped rate (`cap*`, e.g. iOS Low Power Mode's 30 fps), which is probed first. After
 * `raiseWindows` windows in a row below `raiseBelowMs` it goes back to High, but never in the
 * match it dropped in, and never after `maxDrops` drops. The verdict persists across launches
 * (`loop/autoGraphicsHint.ts`). Frames longer than `clampAboveMs` count as that long. The first
 * `warmupMs` after a start or a switch are not measured. Off under automation
 * (`navigator.webdriver`) unless `?autogfx=1`.
 */
export const AUTO_GRAPHICS = {
  windowMs: 3000,
  warmupMs: 1500,
  /**
   * P7-00: ≈ 45 fps: p95 frame interval above this drops to Low (was 34 ms ≈ 30 fps before the
   * P7 post stack; the card's budget is "drop to Low before going under about 45 fps").
   */
  dropAboveMs: 22,
  /**
   * ≈ 55 fps: p95 below this (for `raiseWindows` windows) goes back to High. Kept above a 60 Hz
   * frame (16.7 ms) so a 60 Hz device can recover; `maxDrops` caps the flapping.
   */
  raiseBelowMs: 18,
  raiseWindows: 3,
  maxDrops: 2,
  clampAboveMs: 250,
  /**
   * G7 F1 steady cap: p95 - p50 at most this and p50 in `capP50MinMs..capP50MaxMs` (a 30 fps rAF
   * cap is 33.3 ms) is a cap, not a struggle: probe Low once before dropping for it.
   */
  capJitterMs: 4,
  capP50MinMs: 30,
  capP50MaxMs: 36,
  toast: 'Graphics: Auto switched to Low',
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
