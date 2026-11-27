/**
 * Small sfxr-style synth. Original implementation (follows the general jsfxr idea: one
 * oscillator, a frequency slide, an ADSR-ish envelope, optional arpeggio jump, vibrato and a
 * one-pole low-pass). Pure and deterministic: noise comes from a seeded PRNG, no DOM, no Web Audio.
 */

export const SAMPLE_RATE = 44100;

export type Waveform = 'square' | 'saw' | 'sine' | 'triangle' | 'noise';

export interface SfxParams {
  wave: Waveform;
  /** Start frequency in Hz. */
  baseFreq: number;
  /** Frequency slide in octaves per second (negative = falling). */
  slide: number;
  /** Square duty cycle, 0..1 (0.5 = symmetric). */
  duty: number;
  /** Envelope segment lengths in seconds. */
  attack: number;
  sustain: number;
  decay: number;
  /** Extra gain at the start of sustain (0..1), fades out over the sustain. */
  punch: number;
  /** Seconds after which the pitch jumps by `arpMul` (0 = no jump). */
  arpTime: number;
  /** Frequency multiplier applied at `arpTime`. */
  arpMul: number;
  /** Vibrato rate in Hz and depth (fraction of the frequency, 0..1). */
  vibratoRate: number;
  vibratoDepth: number;
  /** Low-pass cutoff in Hz (>= Nyquist disables it). */
  lowpass: number;
  /** Output gain 0..1. */
  volume: number;
  /** Noise seed. */
  seed: number;
}

export const DEFAULT_PARAMS: SfxParams = {
  wave: 'square',
  baseFreq: 440,
  slide: 0,
  duty: 0.5,
  attack: 0.005,
  sustain: 0.05,
  decay: 0.1,
  punch: 0,
  arpTime: 0,
  arpMul: 1,
  vibratoRate: 0,
  vibratoDepth: 0,
  lowpass: 22050,
  volume: 0.5,
  seed: 1,
};

/** Fill in defaults for a partial parameter set. */
export function sfx(p: Partial<SfxParams>): SfxParams {
  return { ...DEFAULT_PARAMS, ...p };
}

/** mulberry32: tiny seeded PRNG returning [0, 1). */
export function makeNoise(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Total length in seconds. */
export function sfxDuration(p: SfxParams): number {
  return p.attack + p.sustain + p.decay;
}

/** Render a parameter set to mono samples in [-1, 1]. */
export function renderSfx(p: SfxParams, sampleRate = SAMPLE_RATE): Float32Array {
  const total = Math.max(1, Math.floor(sfxDuration(p) * sampleRate));
  const out = new Float32Array(total);
  const rand = makeNoise(p.seed);
  const nyquist = sampleRate / 2;
  const lpOn = p.lowpass < nyquist;
  const lpK = lpOn ? Math.min(1, (2 * Math.PI * p.lowpass) / sampleRate) : 1;
  let phase = 0;
  let lp = 0;
  let noiseVal = rand() * 2 - 1;
  for (let i = 0; i < total; i++) {
    const t = i / sampleRate;
    let freq = p.baseFreq * Math.pow(2, p.slide * t);
    if (p.arpTime > 0 && t >= p.arpTime) freq *= p.arpMul;
    if (p.vibratoDepth > 0) freq *= 1 + p.vibratoDepth * Math.sin(2 * Math.PI * p.vibratoRate * t);
    freq = Math.min(Math.max(freq, 1), nyquist - 1);
    const prev = phase;
    phase += freq / sampleRate;
    if (phase >= 1) phase -= Math.floor(phase);
    let s: number;
    switch (p.wave) {
      case 'square':
        s = phase < p.duty ? 1 : -1;
        break;
      case 'saw':
        s = 1 - 2 * phase;
        break;
      case 'sine':
        s = Math.sin(2 * Math.PI * phase);
        break;
      case 'triangle':
        s = phase < 0.5 ? 4 * phase - 1 : 3 - 4 * phase;
        break;
      case 'noise':
        // new random value each time the oscillator wraps: pitch controls the noise colour
        if (phase < prev) noiseVal = rand() * 2 - 1;
        s = noiseVal;
        break;
    }
    if (lpOn) {
      lp += (s - lp) * lpK;
      s = lp;
    }
    let env: number;
    if (t < p.attack) env = p.attack > 0 ? t / p.attack : 1;
    else if (t < p.attack + p.sustain) {
      const u = p.sustain > 0 ? (t - p.attack) / p.sustain : 0;
      env = 1 + p.punch * (1 - u);
    } else {
      const u = p.decay > 0 ? (t - p.attack - p.sustain) / p.decay : 1;
      env = Math.max(0, 1 - u);
      env *= env;
    }
    const v = s * env * p.volume;
    out[i] = v > 1 ? 1 : v < -1 ? -1 : v;
  }
  return out;
}
