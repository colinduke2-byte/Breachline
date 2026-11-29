/** Juice tuning (PLAN §1.11): presentation constants for views/Effects. Not sim balance. */
import type { DamageType } from '@data/schemas';

export const JUICE = {
  /** Floating "+$N" text. */
  floatMs: 900,
  floatRisePx: 52,
  floatPool: 12,
  floatFontPx: 30,
  floatColor: '#ffd84a',
  floatStroke: '#0b1020',
  /** Cash reasons that float from the tower that earned them (pop cash is far too frequent); economy cash floats from `towerCash`. */
  floatReasons: ['ability', 'supportDrop'],
  /** Muzzle flash on `projectileFired`. */
  muzzleMs: 70,
  muzzlePool: 24,
  muzzleRadius: 11,
  muzzleForwardPx: 16,
  muzzleColor: 0xfff2b0,
  muzzleCoreColor: 0xffffff,
  /** Boss shake: amplitude is a fraction of the play-area width, decaying linearly. */
  shakeMs: 90,
  shakeIntensity: 0.003,
  shakeCooldownMs: 160,
  /** The death shake is a little longer and stronger than a hit. */
  bossDeathShakeMs: 220,
  bossDeathShakeIntensity: 0.006,
  /** Shake wobble frequency (radians per ms) for the x and y axes. */
  shakeFreqX: 0.11,
  shakeFreqY: 0.137,
  /** Graphics Low divides the pop pool by this. */
  reducedPopDivisor: 4,
  reducedPopMin: 8,
} as const;

// ─────────────────────────────────────────────────────────────────────────────────────────
// P5-50 combat FX: one pooled particle system fed by sim events. All numbers live here.
// ─────────────────────────────────────────────────────────────────────────────────────────

/** Frames of the runtime FX sheet (see fxTextures.ts). */
export type FxFrame = 'dot' | 'ring' | 'shard' | 'streak' | 'puff';

/** Width / height ratio of each frame as drawn (streaks are long and thin). */
export const FX_FRAME_ASPECT: Readonly<Record<FxFrame, number>> = {
  dot: 1,
  ring: 1,
  shard: 1,
  streak: 4,
  puff: 1,
};

/**
 * One burst of particles. `low` = how many are emitted in Graphics Low (0 = skipped there):
 * Low keeps essentials only. Speeds are px/s, sizes px (long edge), life ms. `drag` is the
 * exponential velocity decay per second. `color`: a tint, or 'unit' (the popped layer's colour).
 * `spreadDeg` is the cone around the emit direction (360 = all round; the direction is random
 * for bursts with no direction). `curve` 'pop' overshoots the size (tier pips).
 */
export interface EmitterSpec {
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
  spinDegPerSec: number;
  color: number | 'unit';
  spreadDeg: number;
  curve?: 'linear' | 'pop';
}

export const COMBAT_FX = {
  /** Particle slots (all created once, up front: adding display objects mid-match re-sorts the list). */
  pool: { high: 192, low: 32 },
  /** Max particles spawned per rendered frame by the spammy sources (hits, puffs, muzzle). */
  budget: { high: 48, low: 8 },
  /** Depth above pop debris, below the floating cash text. */
  depthOffset: 1,
  /** Hit sparks at a layer pop, by the damage type of the tower credited with the pop. */
  hit: {
    kinetic: [
      {
        frame: 'streak',
        count: 3,
        low: 1,
        speedMin: 140,
        speedMax: 300,
        lifeMs: 170,
        size0: 22,
        size1: 8,
        alpha: 1,
        drag: 4,
        spinDegPerSec: 0,
        color: 0xffc860,
        spreadDeg: 360,
      },
    ],
    blast: [
      {
        frame: 'ring',
        count: 1,
        low: 1,
        speedMin: 0,
        speedMax: 0,
        lifeMs: 320,
        size0: 18,
        size1: 74,
        alpha: 0.55,
        drag: 0,
        spinDegPerSec: 0,
        color: 0x8a8f99,
        spreadDeg: 360,
      },
      {
        frame: 'shard',
        count: 3,
        low: 0,
        speedMin: 90,
        speedMax: 210,
        lifeMs: 320,
        size0: 12,
        size1: 5,
        alpha: 1,
        drag: 3,
        spinDegPerSec: 540,
        color: 0x6b5a4a,
        spreadDeg: 360,
      },
    ],
    cryo: [
      {
        frame: 'shard',
        count: 3,
        low: 1,
        speedMin: 70,
        speedMax: 170,
        lifeMs: 360,
        size0: 16,
        size1: 6,
        alpha: 0.95,
        drag: 3.5,
        spinDegPerSec: 220,
        color: 0xa8e4ff,
        spreadDeg: 360,
      },
    ],
    energy: [
      {
        frame: 'streak',
        count: 4,
        low: 1,
        speedMin: 220,
        speedMax: 420,
        lifeMs: 120,
        size0: 18,
        size1: 4,
        alpha: 1,
        drag: 6,
        spinDegPerSec: 0,
        color: 0x7ef0ff,
        spreadDeg: 360,
      },
    ],
  } as Readonly<Record<DamageType, readonly EmitterSpec[]>>,
  /** Tint of the muzzle streak by damage type (the round flash itself is JUICE.muzzle*). */
  muzzleTint: {
    kinetic: 0xffe08a,
    blast: 0xff9a4a,
    cryo: 0xbfeaff,
    energy: 0x8ff4ff,
  } as Readonly<Record<DamageType, number>>,
  /** Damage type used when a tower has none (support, economy). */
  defaultDamageType: 'kinetic' as DamageType,
  muzzleStreak: {
    frame: 'streak',
    count: 1,
    low: 0,
    speedMin: 0,
    speedMax: 0,
    lifeMs: 90,
    size0: 40,
    size1: 14,
    alpha: 0.9,
    drag: 0,
    spinDegPerSec: 0,
    color: 0xffffff,
    spreadDeg: 0,
  } satisfies EmitterSpec,
  /** Distance ahead of the muzzle where the streak centre sits. */
  muzzleStreakForwardPx: 26,
  /** Layer-pop puff tinted by the popped layer's colour (skipped in Low). */
  popPuff: {
    frame: 'puff',
    count: 1,
    low: 0,
    speedMin: 0,
    speedMax: 0,
    lifeMs: 260,
    size0: 30,
    size1: 62,
    alpha: 0.7,
    drag: 0,
    spinDegPerSec: 0,
    color: 'unit',
    spreadDeg: 360,
  } satisfies EmitterSpec,
  /** Fortified layer broken: a steel "clank" spark. */
  clank: [
    {
      frame: 'streak',
      count: 5,
      low: 2,
      speedMin: 180,
      speedMax: 340,
      lifeMs: 220,
      size0: 26,
      size1: 8,
      alpha: 1,
      drag: 4,
      spinDegPerSec: 0,
      color: 0xf2f6ff,
      spreadDeg: 360,
    },
    {
      frame: 'ring',
      count: 1,
      low: 1,
      speedMin: 0,
      speedMax: 0,
      lifeMs: 200,
      size0: 14,
      size1: 46,
      alpha: 0.9,
      drag: 0,
      spinDegPerSec: 0,
      color: 0xc9d4e6,
      spreadDeg: 360,
    },
  ] as readonly EmitterSpec[],
  /** A camo layer popped (it was revealed to be hit): a pale shimmer. Skipped in Low. */
  camoShimmer: {
    frame: 'dot',
    count: 5,
    low: 0,
    speedMin: 20,
    speedMax: 70,
    lifeMs: 420,
    size0: 12,
    size1: 2,
    alpha: 0.75,
    drag: 2,
    spinDegPerSec: 0,
    color: 0xcff8ff,
    spreadDeg: 360,
  } satisfies EmitterSpec,
  /** Tower upgraded: a flash and an expanding ring at the tower, then the tier pips pop. */
  upgrade: {
    flash: {
      frame: 'dot',
      count: 1,
      low: 1,
      speedMin: 0,
      speedMax: 0,
      lifeMs: 240,
      size0: 40,
      size1: 120,
      alpha: 0.8,
      drag: 0,
      spinDegPerSec: 0,
      color: 0xffffff,
      spreadDeg: 360,
    } satisfies EmitterSpec,
    ring: {
      frame: 'ring',
      count: 1,
      low: 1,
      speedMin: 0,
      speedMax: 0,
      lifeMs: 420,
      size0: 40,
      size1: 130,
      alpha: 0.95,
      drag: 0,
      spinDegPerSec: 0,
      color: 0xffffff,
      spreadDeg: 360,
    } satisfies EmitterSpec,
    /** One pip per tier reached, in a row above the tower; tinted by the upgraded path. */
    pip: {
      frame: 'dot',
      count: 1,
      low: 0,
      speedMin: 0,
      speedMax: 0,
      lifeMs: 620,
      size0: 4,
      size1: 15,
      alpha: 1,
      drag: 0,
      spinDegPerSec: 0,
      color: 0xffffff,
      spreadDeg: 0,
      curve: 'pop',
    } satisfies EmitterSpec,
    pipColors: [0x6fd0ff, 0xffb347, 0xc77dff] as readonly number[], // P6-00: path C violet
    pipSpacingPx: 20,
    pipRaisePx: 46,
    pipStaggerMs: 60,
  },
  /** Sell poof: grey-gold puffs flying out from the tower. Low keeps two. */
  sellPoof: {
    frame: 'puff',
    count: 6,
    low: 2,
    speedMin: 40,
    speedMax: 110,
    lifeMs: 380,
    size0: 24,
    size1: 52,
    alpha: 0.75,
    drag: 3,
    spinDegPerSec: 0,
    color: 0xd8cfae,
    spreadDeg: 360,
  } satisfies EmitterSpec,
  /** Placement dust at the tower's feet. Skipped in Low. */
  placeDust: [
    {
      frame: 'puff',
      count: 6,
      low: 0,
      speedMin: 50,
      speedMax: 120,
      lifeMs: 360,
      size0: 18,
      size1: 40,
      alpha: 0.6,
      drag: 3.5,
      spinDegPerSec: 0,
      color: 0xb29a78,
      spreadDeg: 360,
    },
    {
      frame: 'ring',
      count: 1,
      low: 0,
      speedMin: 0,
      speedMax: 0,
      lifeMs: 300,
      size0: 30,
      size1: 90,
      alpha: 0.5,
      drag: 0,
      spinDegPerSec: 0,
      color: 0xc8b898,
      spreadDeg: 360,
    },
  ] as readonly EmitterSpec[],
  /** Tower recoil: the head is kicked back along the aim and settles (consumed by TowerViews). */
  recoil: { px: 5, ms: 110 },
} as const;
