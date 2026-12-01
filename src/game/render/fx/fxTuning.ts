/**
 * P7-50 renderer tuning for the FX spec: particle recipes per impact kind, muzzle / trail sizes
 * and caps, and the purchase juice timings. Presentation only (not sim balance). The per-tower
 * LOOK is `towerFx.ts`; this file is how each kind is drawn, shared by every tower.
 *
 * Every recipe has a `low` count (Graphics Low: 0 = skipped). Low keeps one flash per impact
 * ("simple impacts"), no trails and no screen flash; Reduce motion has no shake or flash.
 */
import type { FxFrame, ImpactKind } from './fxSpec';

/**
 * Colour of a recipe's particles:
 * - 'spec': the colour handed in (the tower's impact colour, the accent, ...)
 * - 'light': that colour mixed halfway to white (hot cores)
 * - 'dark': that colour at 45% (debris, soot)
 * - a 0xRRGGBB number: fixed
 */
export type RecipeColor = 'spec' | 'light' | 'dark' | number;

/**
 * One burst of pooled particles (render/fx/FxParticles.ts). Speeds px/s, sizes px (long edge),
 * life ms, `drag` exponential decay per second, `gravity` px/s² (negative rises), `spreadDeg` the
 * cone around the emit direction (360 = all round), `offsetPx` a random start offset radius.
 * `align`: the sprite points along its velocity (sparks, bolts). `curve`: 'linear' size, 'pop'
 * overshoot, 'flash' (size grows fast, alpha falls quadratically). `additive`: the glow layer
 * (ADD blend) or the debris layer (normal blend, drawn under the glow).
 */
export interface ParticleRecipe {
  frame: FxFrame;
  count: number;
  low: number;
  speedMin: number;
  speedMax: number;
  lifeMs: number;
  size0: number;
  size1: number;
  alpha: number;
  drag: number;
  gravity: number;
  spinDegPerSec: number;
  spreadDeg: number;
  offsetPx: number;
  align: boolean;
  curve: 'linear' | 'pop' | 'flash';
  additive: boolean;
  color: RecipeColor;
}

/** Recipe with defaults: only the fields that differ need to be given. */
export function recipe(r: Partial<ParticleRecipe> & Pick<ParticleRecipe, 'frame'>): ParticleRecipe {
  return {
    count: 1,
    low: 0,
    speedMin: 0,
    speedMax: 0,
    lifeMs: 200,
    size0: 16,
    size1: 16,
    alpha: 1,
    drag: 0,
    gravity: 0,
    spinDegPerSec: 0,
    spreadDeg: 360,
    offsetPx: 0,
    align: false,
    curve: 'linear',
    additive: true,
    color: 'spec',
    ...r,
  };
}

/** The core flash every impact starts with; the one particle Graphics Low keeps. */
const core = (size: number, ms: number): ParticleRecipe =>
  recipe({
    frame: 'glow',
    low: 1,
    lifeMs: ms,
    size0: size * 0.6,
    size1: size,
    curve: 'flash',
    color: 'light',
  });

/**
 * Particle recipes per impact kind, at size 1 (the spec's `impact.size` scales sizes and speeds).
 * Each is an ADD-blended core glow (blooms on High) plus solid, ink-outlined pieces on the normal
 * layer in the spec colour, so impacts read on bright maps (Rimeholm snow) as well as dark ones.
 */
export const IMPACT_RECIPES: Readonly<Record<ImpactKind, readonly ParticleRecipe[]>> = {
  spark: [
    core(46, 120),
    recipe({
      frame: 'flash',
      lifeMs: 130,
      size0: 18,
      size1: 34,
      curve: 'flash',
      additive: false,
      color: 'light',
    }),
    recipe({
      frame: 'spark',
      count: 5,
      speedMin: 170,
      speedMax: 340,
      lifeMs: 190,
      size0: 26,
      size1: 10,
      drag: 4,
      align: true,
      additive: false,
    }),
  ],
  ring: [
    core(40, 120),
    recipe({ frame: 'ring', lifeMs: 280, size0: 16, size1: 76, alpha: 0.95 }),
    recipe({
      frame: 'flash',
      lifeMs: 140,
      size0: 30,
      size1: 12,
      additive: false,
      color: 'light',
    }),
  ],
  splash: [
    core(84, 220),
    recipe({
      frame: 'burst',
      lifeMs: 230,
      size0: 26,
      size1: 72,
      curve: 'flash',
      additive: false,
      color: 'light',
    }),
    recipe({ frame: 'ring', lifeMs: 340, size0: 24, size1: 110, alpha: 0.75 }),
    recipe({
      frame: 'shard',
      count: 6,
      speedMin: 120,
      speedMax: 270,
      lifeMs: 420,
      size0: 18,
      size1: 8,
      drag: 2.5,
      gravity: 280,
      spinDegPerSec: 600,
      additive: false,
      color: 'spec',
    }),
    recipe({
      frame: 'smoke',
      count: 3,
      speedMin: 20,
      speedMax: 60,
      lifeMs: 560,
      size0: 24,
      size1: 60,
      alpha: 0.45,
      drag: 2,
      gravity: -40,
      offsetPx: 12,
      additive: false,
      color: 0x8a8680,
    }),
  ],
  shatter: [
    core(40, 120),
    recipe({
      frame: 'shard',
      count: 6,
      speedMin: 130,
      speedMax: 290,
      lifeMs: 360,
      size0: 20,
      size1: 9,
      drag: 3,
      gravity: 340,
      spinDegPerSec: 720,
      additive: false,
      color: 'spec',
    }),
    recipe({ frame: 'ring', lifeMs: 220, size0: 12, size1: 52, alpha: 0.85, color: 'light' }),
  ],
  frost: [
    core(44, 170),
    recipe({
      frame: 'crystal',
      count: 4,
      speedMin: 50,
      speedMax: 130,
      lifeMs: 440,
      size0: 22,
      size1: 10,
      drag: 3,
      spinDegPerSec: 180,
      additive: false,
      color: 'spec',
    }),
    recipe({ frame: 'ring', lifeMs: 320, size0: 14, size1: 64, alpha: 0.8 }),
    recipe({
      frame: 'smoke',
      count: 2,
      speedMin: 10,
      speedMax: 30,
      lifeMs: 500,
      size0: 20,
      size1: 48,
      alpha: 0.4,
      offsetPx: 8,
      color: 0xeafcff,
    }),
  ],
  burn: [
    core(44, 160),
    recipe({
      frame: 'flame',
      count: 4,
      speedMin: 20,
      speedMax: 70,
      lifeMs: 380,
      size0: 24,
      size1: 9,
      drag: 2,
      gravity: -220,
      offsetPx: 8,
      additive: false,
      color: 'spec',
    }),
    recipe({
      frame: 'glow',
      count: 4,
      speedMin: 40,
      speedMax: 120,
      lifeMs: 500,
      size0: 9,
      size1: 3,
      drag: 1.5,
      gravity: -160,
      offsetPx: 6,
      color: 'light',
    }),
  ],
  shock: [
    core(44, 120),
    recipe({
      frame: 'bolt',
      count: 4,
      speedMin: 60,
      speedMax: 140,
      lifeMs: 150,
      size0: 36,
      size1: 22,
      drag: 6,
      align: true,
      additive: false,
      color: 'light',
    }),
    recipe({ frame: 'ring', lifeMs: 200, size0: 14, size1: 58, alpha: 0.9, color: 'spec' }),
  ],
};

export const FX_TUNING = {
  /** Particle slots per layer (all created up front) and new particles per frame (budget). */
  particles: {
    glow: { high: 320, low: 48 },
    debris: { high: 128, low: 16 },
    budget: { high: 96, low: 12 },
    /** Depth offsets over DEPTHS.effects (debris under glow, both under the HUD). */
    glowDepth: 0.6,
    debrisDepth: 0.4,
  },
  /** Muzzle flash: base size in px (× spec scale) and how far ahead of the muzzle it sits. */
  muzzle: { basePx: 30, forwardPx: 14, budgetPerFrame: 24 },
  /** Bursts / pulls / cones (no projectile): the muzzle plays at the tower at this size ×. */
  burstMuzzleScale: 2.2,
  /** Impacts: at most this many per frame (beyond it only forced ones: splash detonations). */
  impactBudget: { high: 24, low: 6 },
  /**
   * G7-D2: forced impacts (splash detonations) have their own, larger per-frame budget, so a
   * screen full of splash towers cannot flood the particle rings in one frame.
   */
  forcedImpactBudget: { high: 48, low: 12 },
  /**
   * G7-D3 economy and support FX (no sim events of their own):
   * - ore: every `towerCash` payout plays the Ore row's muzzle (× `burstMuzzleScale`) and impact.
   * - radar: a render-side scan ping per Radar (paths A / B; path C's jam burst already shows)
   *   every `radarPingMs`, offset per tower so they do not sync; the muzzle is sized by range.
   */
  economyFx: { towerType: 'ore-extractor' },
  radarPing: { towerType: 'radar', ms: 2600, refRange: 130, maxScale: 1.8, maxTowers: 64 },
  /** Ribbon trails: concurrent ribbons, points kept per ribbon, min px between samples, fade ms. */
  trails: { ribbons: 64, points: 10, minStepPx: 5, fadeMs: 140, alpha: 0.85 },
  /** Particle trails: puff life and how many puffs one trail may drop per frame. */
  trailPuffs: { lifeMs: 360, maxPerFrame: 2, alpha: 0.55 },
  /** Lights: × on the spec intensity for splash detonations. */
  splashLightScale: 1.3,
} as const;

/** Purchase juice (render/fx/PurchaseJuice.ts). */
export const JUICE7 = {
  /** Placement: the tower drops in from `scale0` with a settle bounce over `ms`. */
  place: {
    ms: 360,
    scale0: 1.25,
    bounce: 0.06,
    thump: recipe({
      frame: 'glow',
      low: 0,
      lifeMs: 180,
      size0: 40,
      size1: 120,
      curve: 'flash',
      alpha: 0.55,
      color: 0xffffff,
    }),
    dustRing: recipe({
      frame: 'ring',
      low: 1,
      lifeMs: 380,
      size0: 40,
      size1: 140,
      alpha: 0.7,
      additive: false,
    }),
    dust: recipe({
      frame: 'smoke',
      count: 8,
      speedMin: 60,
      speedMax: 140,
      lifeMs: 420,
      size0: 16,
      size1: 40,
      alpha: 0.6,
      drag: 3.5,
      gravity: -20,
      additive: false,
    }),
    sparks: recipe({
      frame: 'spark',
      count: 6,
      speedMin: 140,
      speedMax: 260,
      lifeMs: 200,
      size0: 16,
      size1: 5,
      drag: 4,
      align: true,
      color: 'light',
    }),
    /** Dust sits at the tower's feet: this fraction of the art size below the centre. */
    feet: 0.28,
  },
  /** Upgrade: rising accent sparks, a white flash of the tower art, a ring. */
  upgrade: {
    flashMs: 180,
    flashAlpha: 0.75,
    sparks: recipe({
      frame: 'spark',
      count: 12,
      low: 3,
      speedMin: 120,
      speedMax: 260,
      lifeMs: 520,
      size0: 18,
      size1: 4,
      drag: 1.6,
      gravity: -140,
      spreadDeg: 110,
      offsetPx: 22,
      align: true,
      additive: false,
      color: 'spec',
    }),
    motes: recipe({
      frame: 'glow',
      count: 8,
      speedMin: 30,
      speedMax: 90,
      lifeMs: 700,
      size0: 9,
      size1: 2,
      drag: 1,
      gravity: -90,
      spreadDeg: 140,
      offsetPx: 26,
      color: 'spec',
    }),
    /** Sparks start this far below the tower centre (the base). */
    baseDropPx: 18,
  },
  /** T5 "ultimate": once per tower. */
  ultimate: {
    ms: 600,
    screenAlpha: 0.32,
    screenMs: 260,
    shockwave: recipe({
      frame: 'ring',
      low: 1,
      lifeMs: 600,
      size0: 40,
      size1: 460,
      alpha: 1,
      color: 0xffd54a,
    }),
    shockwave2: recipe({
      frame: 'ring',
      lifeMs: 450,
      size0: 30,
      size1: 260,
      alpha: 0.8,
      color: 'spec',
    }),
    core: recipe({
      frame: 'burst',
      low: 1,
      lifeMs: 380,
      size0: 60,
      size1: 220,
      curve: 'flash',
      color: 0xfff4c8,
    }),
    aura: recipe({
      frame: 'flame',
      count: 18,
      low: 4,
      speedMin: 30,
      speedMax: 90,
      lifeMs: 700,
      size0: 22,
      size1: 6,
      drag: 1,
      gravity: -200,
      offsetPx: 40,
      additive: false,
      color: 0xffd54a,
    }),
    embers: recipe({
      frame: 'spark',
      count: 16,
      speedMin: 220,
      speedMax: 420,
      lifeMs: 500,
      size0: 22,
      size1: 4,
      drag: 2.2,
      align: true,
      additive: false,
      color: 0xffe07a,
    }),
    banner: {
      depth: 1180,
      /** Centre of the banner as fractions of the play area. */
      x: 0.5,
      y: 0.66,
      inMs: 120,
      holdMs: 1100,
      outMs: 380,
      titlePx: 44,
      subPx: 22,
      stroke: '#141a2b',
      sub: '#ffd54a',
    },
  },
  /** Sell: the tower shrinks and spins away, coins pop out. */
  sell: {
    ms: 280,
    spinRad: 0.9,
    coins: recipe({
      frame: 'coin',
      count: 7,
      low: 2,
      speedMin: 120,
      speedMax: 240,
      lifeMs: 620,
      size0: 18,
      size1: 14,
      drag: 1.2,
      gravity: 620,
      spreadDeg: 120,
      spinDegPerSec: 360,
      curve: 'pop',
      additive: false,
      color: 0xffcf3a,
    }),
    sparkle: recipe({
      frame: 'flash',
      count: 3,
      low: 0,
      speedMin: 30,
      speedMax: 70,
      lifeMs: 300,
      size0: 18,
      size1: 4,
      color: 0xfff4c8,
    }),
  },
  /**
   * Unit hit flash: white silhouette for `ms` (≈2 frames), at most once per `throttleMs` per
   * unit. G7-D1 (photosensitivity): `throttleMs` ≥ 350 keeps any one unit under 3 flashes a
   * second (PHOTO_SAFETY). The alpha shrinks with the unit's display size: `alpha` at
   * `alphaRefPx` or smaller, `alpha × alphaRefPx / size` above it, never below `alphaMin`.
   * Bosses get no silhouette: a soft rim (`rim`) drawn just under the unit sprite instead, so
   * only a thin edge lights up (`scale` × size, fading over `ms`).
   */
  hit: {
    ms: 34,
    throttleMs: 400,
    alpha: 0.75,
    alphaRefPx: 48,
    alphaMin: 0.2,
    maxPerFrame: 24,
    pool: 48,
    rim: { scale: 1.08, alpha: 0.5, ms: 140, color: 0xfff1d6, pool: 8 },
  },
} as const;

/**
 * G7-D1 photosensitivity limits. Common guidance (WCAG 2.3.1, Harding test): no more than
 * 3 flashes a second. Every flashing effect is tested against these (tests/ui/g7-d1-*.test.ts).
 */
export const PHOTO_SAFETY = {
  /** Most flashes a second any one unit may show (strictly below). */
  maxUnitFlashHz: 3,
  /** Least time between the starts of two full-screen flashes (src/game/render/fx/screenFlash.ts). */
  screenFlashMinGapMs: 1000,
} as const;
