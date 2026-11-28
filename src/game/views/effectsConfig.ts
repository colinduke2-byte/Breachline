/** Juice tuning (PLAN §1.11): presentation constants for views/Effects. Not sim balance. */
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
