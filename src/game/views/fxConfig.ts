/** Presentation constants for the P2-31 tower FX (towerFx events, ability strikes). Not balance. */
export type AbilityFxPart =
  | { kind: 'column'; ms: number; width: number; color: number }
  | { kind: 'ring'; ms: number; radius: number; color: number }
  | { kind: 'flash'; ms: number; color: number; alpha: number }
  | { kind: 'frost'; ms: number; color: number; alpha: number };

export const TOWER_FX = {
  /** Effect slots (ring buffer: the oldest is recycled when full). */
  pool: 128,
  depth: 41,
  /** Chain lightning: life of one segment, delay per jump index, jag amplitude (px) and counts. */
  chain: {
    ms: 120,
    staggerMs: 28,
    thickness: 14,
    jagPx: 9,
    segments: 5,
    segmentsReduced: 2,
    /** The jag pattern re-rolls this often (ms) so the bolt flickers. */
    flickerMs: 40,
    color: 0xb9f3ff,
  },
  /**
   * Hitscan tracer: a `chain` event whose behavior `visualKey` is in `keys` (the Rail Sniper's
   * `proj-sniper`) draws a straight streak instead of lightning.
   */
  tracer: {
    keys: ['proj-sniper'],
    ms: 150,
    thickness: 9,
    glowScale: 2.6,
    glowAlpha: 0.4,
    color: 0xfff1c4,
  },
  /** Instant beam (rail): life, extra thickness over the sim `width`, colour. */
  beam: {
    ms: 170,
    minThickness: 6,
    widthScale: 0.6,
    color: 0xffffff,
    glowScale: 2.4,
    glowAlpha: 0.45,
  },
  /** Burst / freeze pulse: life, start fraction of the final radius, colour. */
  burst: { ms: 380, startFrac: 0.15, alpha: 0.9, color: 0xffffff },
  /** Continuous (ramp) beam: thickness at ramp 0 and 1, glow, how long it lingers after the last event. */
  ramp: {
    graceMs: 110,
    thicknessMin: 8,
    thicknessMax: 30,
    glowScale: 2.6,
    glowAlphaMin: 0.25,
    glowAlphaMax: 0.8,
    color: 0xffd9a0,
    glowColor: 0xff9a3c,
  },
  // P5-58: Wave 5 tower FX (TowerFx). Graphics Low: no spin, `lowAlpha` × alpha, shorter life.
  /** Gravity Well `pull` pulse (value = range): the pulse art shrinks inward while it fades. */
  pull: {
    key: 'fx-gravity-pulse',
    ms: 520,
    startFrac: 1.05,
    endFrac: 0.3,
    alpha: 0.7,
    spinRad: 1.6,
  },
  /** Singularity: a `burst` from one of `towers` draws the implosion art instead of a ring. */
  implosion: {
    key: 'fx-gravity-implosion',
    towers: ['gravity-well'] as readonly string[],
    ms: 700,
    startFrac: 1.1,
    endFrac: 0.15,
    alpha: 0.95,
    spinRad: -2.4,
  },
  /** Inferno `cone` (value = angle in degrees; x1/y1 = the tip): stretched cone art, quick fade. */
  cone: {
    key: 'fx-inferno-cone',
    /** A cone this wide or wider is the Phoenix Furnace ring: `ringKey` at radius = length. */
    ringAngle: 359,
    ringKey: 'fx-inferno-ring',
    ms: 200,
    ringMs: 260,
    alpha: 0.85,
    /** Horizontal origin of the apex in the cone art (x 4 of 96). */
    apexX: 0.04,
    /** The art's flame spans ±40 px of 96 at full length: its width scale per tan(angle/2). */
    minWidth: 24,
  },
  /** P5-56 `towerUpgradeUnlocked`: a ring on every tower of the type (off on Low; static on Reduce motion). */
  unlockRing: { ms: 650, radius: 46, alpha: 0.9, color: 0xffd84a },
  lowAlpha: 0.6,
  lowLifeScale: 0.7,
  // end P5-58
  /** Ability strikes by ability id (ids from src/data/towers/*.ts; non-point abilities fire at the tower). */
  abilities: {
    orbital: [
      { kind: 'column', ms: 520, width: 90, color: 0xffb04a },
      { kind: 'ring', ms: 520, radius: 80, color: 0xff8a2a },
    ],
    bunker: [
      { kind: 'column', ms: 420, width: 46, color: 0xff6a3a },
      { kind: 'ring', ms: 480, radius: 70, color: 0xffa05a },
    ],
    maelstrom: [
      { kind: 'ring', ms: 600, radius: 150, color: 0xd6e2ff },
      { kind: 'ring', ms: 800, radius: 90, color: 0x9fb4ff },
    ],
    solar: [
      { kind: 'ring', ms: 560, radius: 130, color: 0xffe9a0 },
      { kind: 'ring', ms: 360, radius: 70, color: 0xffffff },
    ],
    strafe: [{ kind: 'ring', ms: 640, radius: 180, color: 0xff9a5a }],
    // P6-11 T5 abilities
    'bullet-tempest': [
      { kind: 'ring', ms: 520, radius: 140, color: 0xffd93a },
      { kind: 'ring', ms: 700, radius: 80, color: 0xff9a3c },
    ],
    'rail-barrage': [{ kind: 'column', ms: 480, width: 60, color: 0x7ee8ff }],
    'zero-point': [
      { kind: 'column', ms: 600, width: 70, color: 0xffffff },
      { kind: 'ring', ms: 600, radius: 110, color: 0xffd93a },
    ],
    'orbital-volley': [{ kind: 'column', ms: 520, width: 50, color: 0x3fd0f0 }],
    'nova-storm': [
      { kind: 'ring', ms: 640, radius: 160, color: 0xff9a3c },
      { kind: 'ring', ms: 840, radius: 100, color: 0xffd93a },
    ],
    'carpet-bomb': [
      { kind: 'column', ms: 520, width: 80, color: 0xff6a3a },
      { kind: 'ring', ms: 640, radius: 190, color: 0xffa05a },
    ],
    quake: [
      { kind: 'ring', ms: 700, radius: 200, color: 0x9fe8ff },
      { kind: 'ring', ms: 500, radius: 110, color: 0xffffff },
    ],
    firestorm: [
      { kind: 'ring', ms: 760, radius: 190, color: 0xff6a1a },
      { kind: 'ring', ms: 520, radius: 100, color: 0xffd93a },
    ],
    // end P6-11
    // P3-32 hero abilities (ids from src/data/heroes). Rally / Overload Beam fire at the hero.
    rally: [
      { kind: 'ring', ms: 700, radius: 170, color: 0x7dffb0 },
      { kind: 'ring', ms: 480, radius: 90, color: 0xe4fff0 },
    ],
    airstrike: [
      { kind: 'column', ms: 420, width: 54, color: 0xff7a4a },
      { kind: 'ring', ms: 480, radius: 85, color: 0xffa05a },
    ],
    'overload-beam': [
      { kind: 'flash', ms: 220, color: 0xbfe4ff, alpha: 0.35 },
      { kind: 'ring', ms: 520, radius: 120, color: 0x8fd0ff },
    ],
    'orbital-lance': [
      { kind: 'column', ms: 760, width: 150, color: 0xfff0b0 },
      { kind: 'ring', ms: 760, radius: 190, color: 0xffd060 },
      { kind: 'flash', ms: 300, color: 0xfff6d8, alpha: 0.5 },
    ],
    tempest: [{ kind: 'flash', ms: 260, color: 0xf2fbff, alpha: 0.7 }],
    // P5-11
    'satellite-uplink': [
      { kind: 'flash', ms: 240, color: 0xb9ffe0, alpha: 0.3 },
      { kind: 'ring', ms: 900, radius: 900, color: 0x52e6a0 },
    ],
    // end P5-11
    // Wave 5 (Orchestrator): Inferno Phoenix Furnace, Gravity Well Event Horizon
    'phoenix-furnace': [
      { kind: 'flash', ms: 260, color: 0xffb070, alpha: 0.35 },
      { kind: 'ring', ms: 900, radius: 260, color: 0xff6a2a },
    ],
    'event-horizon': [
      { kind: 'flash', ms: 240, color: 0xd6c2ff, alpha: 0.3 },
      { kind: 'ring', ms: 1000, radius: 260, color: 0x8a5cff },
    ],
    'absolute-zero': [
      { kind: 'frost', ms: 1600, color: 0x9fdcff, alpha: 0.38 },
      { kind: 'ring', ms: 800, radius: 900, color: 0xbfeaff },
    ],
    // P6-12 (paths v2 abilities; ids from src/data/towers/{cryo,arc,drone,ore}.ts)
    'ice-age': [
      { kind: 'frost', ms: 2400, color: 0xbfeaff, alpha: 0.5 },
      { kind: 'flash', ms: 260, color: 0xffffff, alpha: 0.45 },
      { kind: 'ring', ms: 1100, radius: 900, color: 0x58d6ff },
      { kind: 'ring', ms: 700, radius: 420, color: 0xe6faff },
    ],
    'cold-snap': [
      { kind: 'frost', ms: 900, color: 0x9fdcff, alpha: 0.2 },
      { kind: 'ring', ms: 700, radius: 130, color: 0xbfeaff },
    ],
    cataclysm: [
      { kind: 'flash', ms: 420, color: 0xffffff, alpha: 0.85 },
      { kind: 'ring', ms: 900, radius: 900, color: 0xffd93a },
      { kind: 'ring', ms: 600, radius: 360, color: 0xfff6c0 },
    ],
    'overload-grid': [
      { kind: 'ring', ms: 700, radius: 380, color: 0x3fd0f0 },
      { kind: 'ring', ms: 500, radius: 200, color: 0xb8f1ff },
    ],
    'field-surge': [
      { kind: 'ring', ms: 560, radius: 160, color: 0xffd93a },
      { kind: 'flash', ms: 180, color: 0xfff6c0, alpha: 0.25 },
    ],
    'hive-frenzy': [{ kind: 'ring', ms: 600, radius: 220, color: 0x3fd0f0 }],
    'ion-lance': [
      { kind: 'column', ms: 700, width: 120, color: 0xfff0b0 },
      { kind: 'flash', ms: 260, color: 0xfff6d8, alpha: 0.45 },
    ],
    'recon-strike': [
      { kind: 'column', ms: 420, width: 60, color: 0x7dffb0 },
      { kind: 'ring', ms: 520, radius: 100, color: 0x52e6a0 },
    ],
    'overwatch-barrage': [
      { kind: 'flash', ms: 300, color: 0xd8ffe8, alpha: 0.4 },
      { kind: 'ring', ms: 900, radius: 900, color: 0x52e6a0 },
    ],
    detonate: [
      { kind: 'flash', ms: 340, color: 0xffd9a0, alpha: 0.6 },
      { kind: 'ring', ms: 800, radius: 900, color: 0xff7a2e },
    ],
    'mother-lode': [
      { kind: 'flash', ms: 260, color: 0xfff0b0, alpha: 0.35 },
      { kind: 'ring', ms: 800, radius: 260, color: 0xffd93a },
    ],
    // end P6-12
    // P6-13 (T5 ultimates and path C abilities)
    sunspear: [
      { kind: 'column', ms: 640, width: 70, color: 0xffd93a },
      { kind: 'ring', ms: 560, radius: 110, color: 0xff9a3c },
      { kind: 'flash', ms: 240, color: 0xfff3b0, alpha: 0.35 },
    ],
    'black-hole': [
      { kind: 'flash', ms: 300, color: 0x2a1060, alpha: 0.45 },
      { kind: 'ring', ms: 1100, radius: 320, color: 0xff5fd2 },
      { kind: 'ring', ms: 800, radius: 160, color: 0x8a5cff },
    ],
    tsunami: [
      { kind: 'frost', ms: 1400, color: 0x58d6ff, alpha: 0.3 },
      { kind: 'ring', ms: 1000, radius: 900, color: 0x3fd0f0 },
    ],
    'targeting-lock': [
      { kind: 'flash', ms: 240, color: 0xb9ffe0, alpha: 0.3 },
      { kind: 'ring', ms: 800, radius: 900, color: 0xff4f6a },
    ],
    'orbital-overdrive': [
      { kind: 'flash', ms: 260, color: 0xfff3b0, alpha: 0.35 },
      { kind: 'ring', ms: 900, radius: 900, color: 0xffd93a },
    ],
    blackout: [
      { kind: 'flash', ms: 400, color: 0x05070f, alpha: 0.6 },
      { kind: 'ring', ms: 1000, radius: 900, color: 0x52e6a0 },
    ],
    // end P6-13
  } as Readonly<Record<string, readonly AbilityFxPart[]>>,
  /** P3-32 Support Drops that reuse the strike parts (the orbital column), by drop id. */
  drops: {
    'orbital-strike': [
      { kind: 'column', ms: 520, width: 90, color: 0xffb04a },
      { kind: 'ring', ms: 520, radius: 110, color: 0xff8a2a },
    ],
  } as Readonly<Record<string, readonly AbilityFxPart[]>>,
  columnHeight: 900,
  /** Graphics Low: screen frost alpha multiplier (flashes are skipped entirely). */
  reducedFrostScale: 0.5,
} as const;
