/** Named SFX presets. All sound tuning lives here; see docs/audio.md. */
import { sfx, type SfxParams } from './sfxr';

export const PRESET_NAMES = [
  'pulseShot',
  'pop1',
  'pop2',
  'pop3',
  'pop4',
  'popBig',
  'leak',
  'place',
  'sell',
  'upgrade',
  'uiTap',
  'uiError',
  'roundStart',
  'roundWin',
  'gameOver',
] as const;

export type PresetName = (typeof PRESET_NAMES)[number];

const pop = (freq: number, seed: number): SfxParams =>
  sfx({
    wave: 'noise',
    baseFreq: freq,
    slide: -1.5,
    attack: 0.001,
    sustain: 0.01,
    decay: 0.07,
    punch: 0.5,
    lowpass: 5000,
    volume: 0.35,
    seed,
  });

export const PRESETS: Record<PresetName, SfxParams> = {
  pulseShot: sfx({
    wave: 'square',
    baseFreq: 1100,
    slide: -3,
    duty: 0.3,
    attack: 0.001,
    sustain: 0.01,
    decay: 0.07,
    lowpass: 6000,
    volume: 0.18,
  }),
  pop1: pop(900, 11),
  pop2: pop(1000, 12),
  pop3: pop(1120, 13),
  pop4: pop(1250, 14),
  popBig: sfx({
    wave: 'noise',
    baseFreq: 300,
    slide: -1.2,
    attack: 0.002,
    sustain: 0.08,
    decay: 0.45,
    punch: 0.8,
    lowpass: 2500,
    volume: 0.7,
    seed: 21,
  }),
  leak: sfx({
    wave: 'saw',
    baseFreq: 440,
    slide: -0.6,
    arpTime: 0.12,
    arpMul: 0.75,
    attack: 0.005,
    sustain: 0.18,
    decay: 0.2,
    vibratoRate: 14,
    vibratoDepth: 0.03,
    lowpass: 3000,
    volume: 0.45,
  }),
  place: sfx({
    wave: 'square',
    baseFreq: 300,
    slide: 1.2,
    duty: 0.5,
    attack: 0.002,
    sustain: 0.04,
    decay: 0.1,
    punch: 0.3,
    lowpass: 4000,
    volume: 0.4,
  }),
  sell: sfx({
    wave: 'square',
    baseFreq: 880,
    arpTime: 0.06,
    arpMul: 1.5,
    duty: 0.4,
    attack: 0.002,
    sustain: 0.06,
    decay: 0.14,
    volume: 0.35,
  }),
  upgrade: sfx({
    wave: 'square',
    baseFreq: 440,
    slide: 2,
    arpTime: 0.09,
    arpMul: 1.5,
    duty: 0.35,
    attack: 0.002,
    sustain: 0.12,
    decay: 0.2,
    punch: 0.3,
    volume: 0.4,
  }),
  uiTap: sfx({
    wave: 'sine',
    baseFreq: 700,
    attack: 0.001,
    sustain: 0.005,
    decay: 0.04,
    volume: 0.4,
  }),
  uiError: sfx({
    wave: 'square',
    baseFreq: 160,
    slide: -0.3,
    duty: 0.5,
    attack: 0.002,
    sustain: 0.1,
    decay: 0.1,
    vibratoRate: 25,
    vibratoDepth: 0.06,
    lowpass: 1800,
    volume: 0.4,
  }),
  roundStart: sfx({
    wave: 'square',
    baseFreq: 330,
    arpTime: 0.1,
    arpMul: 1.5,
    duty: 0.5,
    attack: 0.005,
    sustain: 0.15,
    decay: 0.25,
    volume: 0.4,
  }),
  roundWin: sfx({
    wave: 'triangle',
    baseFreq: 523,
    arpTime: 0.15,
    arpMul: 1.5,
    attack: 0.005,
    sustain: 0.3,
    decay: 0.5,
    vibratoRate: 6,
    vibratoDepth: 0.01,
    volume: 0.5,
  }),
  gameOver: sfx({
    wave: 'saw',
    baseFreq: 400,
    slide: -0.7,
    arpTime: 0.3,
    arpMul: 0.8,
    attack: 0.01,
    sustain: 0.5,
    decay: 0.7,
    lowpass: 2500,
    volume: 0.5,
  }),
};

/** Throttle groups: names that share a play budget. Presets absent here are their own group. */
export const THROTTLE_GROUPS: Partial<Record<PresetName, string>> = {
  pop1: 'pop',
  pop2: 'pop',
  pop3: 'pop',
  pop4: 'pop',
};

/** Rotation order for the `pop` group. */
export const POP_ROTATION: readonly PresetName[] = ['pop1', 'pop2', 'pop3', 'pop4'];

/** Throttle settings: at most `max` plays of a group per `windowMs`. */
export const THROTTLE_WINDOW_MS = 50;
export const THROTTLE_DEFAULT_MAX = 2;
export const THROTTLE_MAX: Record<string, number> = {
  pop: 3,
  pulseShot: 2,
  leak: 1,
};
