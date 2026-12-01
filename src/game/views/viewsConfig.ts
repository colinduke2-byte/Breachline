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
    /**
     * Flying drop shadow: a black copy of the art, offset down-right (light from the top-left).
     * P7-00: pushed further out and fainter so air units read as high above the ground.
     */
    shadowAlpha: 0.24,
    shadowDx: 16,
    shadowDy: 26,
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
  // P5-58: shield ring + break flash (Aegis), heal pulse (Mender), soft drop shadows (P5-57)
  unitFx: {
    /** Ring radius as a fraction of the unit's display size; thickness px; colours. */
    shieldRadiusFrac: 0.62,
    shieldWidth: 3,
    shieldColor: 0x7fe3ff,
    shieldAlpha: 0.85,
    /** Faint full circle under the arc (what is left to break). */
    shieldBackAlpha: 0.2,
    /** Break flash: expanding ring (static on Reduce motion; off on Low). */
    breakMs: 320,
    breakRadius: 14,
    breakGrow: 1.8,
    breakColor: 0xffffff,
    /** Heal pulse: ring out to the event radius (off on Low; static on Reduce motion). */
    healMs: 450,
    healStartFrac: 0.3,
    healColor: 0x7dff9a,
    healAlpha: 0.55,
    /** Slots for flashes + pulses in flight (oldest recycled). */
    pool: 48,
    depth: 22,
  },
  shadow: {
    /** Baked blob texture (radial gradient), px. */
    key: '__soft-shadow',
    texSize: 64,
    alpha: 0.3,
    /** Display width = footprint × widthScale; height = width × squash; offset down. */
    widthScale: 1.1,
    squash: 0.55,
    dy: 3,
    towerDepth: 9,
    unitDepth: 19,
  },
  // end P5-58
} as const;

/** Status bits of `world.statusMask` (mirror of STATUS_* in src/sim/status.ts). */
export const STATUS_BIT = {
  frozen: STATUS_FREEZE,
  slow: STATUS_SLOW,
  stun: STATUS_STUN,
  burn: STATUS_BURN,
  vulnerable: STATUS_VULNERABLE,
} as const;
