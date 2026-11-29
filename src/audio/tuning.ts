/** P5-52 audio tuning data: variation, per-category limiters, ducking, UI click set. */
import type { PresetName } from './presets';

export type SfxCategory = 'pop' | 'shot' | 'tower' | 'unit' | 'boss' | 'ui' | 'stinger';

/** Preset -> category (unlisted presets are `tower` effects). */
export const SFX_CATEGORY: Readonly<Partial<Record<PresetName, SfxCategory>>> = {
  pop1: 'pop',
  pop2: 'pop',
  pop3: 'pop',
  pop4: 'pop',
  popBig: 'pop',
  pulseShot: 'shot',
  scatterBurst: 'shot',
  sniperCrack: 'shot',
  missileLaunch: 'shot',
  droneDart: 'shot',
  bombletPop: 'shot',
  bladeShot: 'shot',
  novaBurst: 'shot',
  lanceShot: 'shot',
  aegisHit: 'unit',
  aegisBreak: 'unit',
  phantomBlink: 'unit',
  menderChime: 'unit',
  burrowerDig: 'unit',
  freezeBlip: 'unit',
  burnBlip: 'unit',
  stunBlip: 'unit',
  leak: 'unit',
  bossSpawn: 'boss',
  bossHit: 'boss',
  bossDeath: 'boss',
  hiveQueenScreech: 'boss',
  bossWarning: 'boss',
  uiTap: 'ui',
  uiError: 'ui',
  uiClick1: 'ui',
  uiClick2: 'ui',
  uiClick3: 'ui',
  uiHover: 'ui',
  roundStart: 'stinger',
  roundWin: 'stinger',
  gameOver: 'stinger',
};

/** Max plays per category inside `CATEGORY_WINDOW_MS` (on top of the per-preset throttle). */
export const CATEGORY_WINDOW_MS = 100;
export const CATEGORY_MAX: Readonly<Record<SfxCategory | 'tower', number>> = {
  pop: 4,
  shot: 4,
  tower: 3,
  unit: 3,
  boss: 2,
  ui: 3,
  stinger: 1,
};

/** Random variation per category: pitch (+-cents) and volume (fraction removed, 0..x). */
export const JITTER: Readonly<Record<SfxCategory | 'tower', { cents: number; volume: number }>> = {
  pop: { cents: 60, volume: 0.15 },
  shot: { cents: 40, volume: 0.12 },
  tower: { cents: 25, volume: 0.1 },
  unit: { cents: 50, volume: 0.12 },
  boss: { cents: 15, volume: 0.05 },
  ui: { cents: 30, volume: 0.08 },
  stinger: { cents: 0, volume: 0 },
};
/** Seed of the UI/audio RNG (never the sim RNG). */
export const AUDIO_RNG_SEED = 0xa0d10;

/** UI clicks rotate through this set. */
export const UI_CLICK_ROTATION: readonly PresetName[] = ['uiClick1', 'uiClick2', 'uiClick3'];

/** Ducking music under loud cues: music bus multiplier while ducked, hold and release seconds. */
export const DUCK = {
  depth: 0.35,
  attack: 0.08,
  hold: 1.6,
  release: 1.2,
} as const;
/** Presets that duck the music when played by the sim (boss warning cues). */
export const DUCKING_PRESETS: readonly PresetName[] = [
  'bossWarning',
  'hiveQueenScreech',
  'bossSpawn',
];

/** Boss theme layer: mix level on the music bus. */
export const BOSS_LAYER_GAIN = 0.7;
export const BOSS_LAYER_FADE_S = 1.5;
