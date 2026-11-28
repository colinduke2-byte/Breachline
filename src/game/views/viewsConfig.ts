import {
  STATUS_BURN,
  STATUS_FREEZE,
  STATUS_SLOW,
  STATUS_STUN,
  STATUS_VULNERABLE,
} from '@sim/status';

/** Presentation constants for the P2-22 views (drones, pickups, unit overlays, boss visuals). */
export const VIEWS = {
  /** Drones: display size (art is 40x40) and depth (above flying units, below projectiles). */
  droneSize: 30,
  droneDepth: 25,
  /** Ore pickups around an economy tower. */
  pickup: {
    /** Display size; the tap hit area is `hit` (>= 44 px for fingers). */
    size: 28,
    hit: 48,
    /** Ring radius around the tower centre, and the most sprites shown for one tower. */
    ring: 44,
    maxShown: 6,
    bobPx: 3,
    bobMs: 700,
    depth: 35,
  },
  /** Unit modifier overlays. */
  overlay: {
    camoAlpha: 0.5,
    flyingScale: 1.2,
    /** Fortified tint multiplies the unit art. */
    fortifiedTint: 0xffc46b,
    /** Slowed units: subtle blue tint (and the blend when also fortified). */
    slowTint: 0xa9c9ff,
    slowFortifiedTint: 0xd5c8b8,
    /** Vulnerable units: a purple silhouette behind the unit reads as an outline. */
    vulnerableTint: 0xb04dff,
    vulnerableAlpha: 0.9,
    vulnerableScale: 1.22,
    /** Regen pip: size as a fraction of the unit display size (clamped), offset toward top-right. */
    regenSizeFrac: 0.5,
    regenMinPx: 18,
    regenMaxPx: 34,
    regenPulseMs: 900,
    regenPulseAmp: 0.18,
    /** Flying drop shadow: a black copy of the art, offset down-right. */
    shadowAlpha: 0.3,
    shadowDx: 7,
    shadowDy: 12,
    /** Thruster overlay scale relative to the unit display size. */
    thrusterScale: 1.0,
    /** Status overlays (frozen / burn / stun): scale and alpha. */
    statusScale: 1.0,
    statusAlpha: 0.85,
    /** Overlays sit between this unit's depth and the next sprite layer (flying = ground + 1). */
    depthOffset: 0.5,
    shadowDepth: 19,
  },
  /** Boss damage overlays: stage k shows once hp/maxHp <= thresholds[k] (dmg-0 first). */
  boss: {
    damageThresholds: [0.75, 0.5, 0.25],
    /** Death explosion (`unit-<boss>-pop-0..3`): total length, size multiplier, pool size. */
    explosionMs: 640,
    explosionScale: 1.4,
    explosionPool: 6,
  },
} as const;

/** Status bits of `world.statusMask` (mirror of STATUS_* in src/sim/status.ts). */
export const STATUS_BIT = {
  frozen: STATUS_FREEZE,
  slow: STATUS_SLOW,
  stun: STATUS_STUN,
  burn: STATUS_BURN,
  vulnerable: STATUS_VULNERABLE,
} as const;
