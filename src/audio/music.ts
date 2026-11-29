/**
 * Chiptune loop renderer: pure and deterministic (seeded noise for drums, no clocks, no Web Audio).
 * `renderTrack` returns one seamless loop of mono samples; AudioManager plays it with `loop = true`.
 */
import { makeNoise } from './sfxr';
import {
  MAP_MUSIC,
  MUSIC_TRACKS,
  type Chord,
  type MusicMode,
  type MusicTrackDef,
} from './musicTracks';

export const MUSIC_SAMPLE_RATE = 22050;
export const STEPS_PER_BAR = 16;

const midiHz = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);

/** Which loop plays: the boss track while a boss is alive, otherwise the scene's own. */
export function pickMusicMode(base: 'menu' | 'game', bossAlive: boolean): MusicMode {
  return base === 'game' && bossAlive ? 'boss' : base;
}

/** The in-match loop for a map (its own track if it has one), or the boss track while a boss lives. */
export function musicModeForMap(mapId: string | undefined, bossAlive: boolean): MusicMode {
  if (bossAlive) return 'boss';
  return (mapId !== undefined ? MAP_MUSIC[mapId] : undefined) ?? 'game';
}

/** Seconds in one loop of a track. */
export function trackSeconds(t: MusicTrackDef): number {
  const stepSec = 60 / t.bpm / 4;
  return t.chords.length * STEPS_PER_BAR * stepSec;
}

function tokens(pattern: string): string[] {
  const out = pattern.trim().split(/\s+/);
  if (out.length !== STEPS_PER_BAR)
    throw new Error(`pattern needs ${STEPS_PER_BAR} steps: "${pattern}"`);
  return out;
}

function chordMidi(c: Chord, index: number): number {
  const oct = Math.floor(index / 4);
  return c.root + 12 + (c.tones[index % 4] as number) + 12 * oct;
}

type Wave = 'square' | 'triangle' | 'saw';

function osc(wave: Wave, phase: number, duty: number): number {
  if (wave === 'square') return phase < duty ? 1 : -1;
  if (wave === 'saw') return 1 - 2 * phase;
  return phase < 0.5 ? 4 * phase - 1 : 3 - 4 * phase;
}

/** Add a pitched note into `buf`. Linear attack, exponential-ish decay; ends within `len`. */
function note(
  buf: Float32Array,
  start: number,
  len: number,
  hz: number,
  wave: Wave,
  duty: number,
  gain: number,
  sr: number,
): void {
  const n = Math.min(len, buf.length - start);
  const atk = Math.max(1, Math.floor(0.004 * sr));
  let phase = 0;
  for (let i = 0; i < n; i++) {
    phase += hz / sr;
    phase -= Math.floor(phase);
    const u = i / len;
    const env = Math.min(1, i / atk) * (1 - u) * (1 - u * 0.5);
    buf[start + i] = (buf[start + i] as number) + osc(wave, phase, duty) * env * gain;
  }
}

function drum(
  buf: Float32Array,
  start: number,
  kind: string,
  gain: number,
  sr: number,
  rand: () => number,
): void {
  const len = Math.floor(
    (kind === 'k' ? 0.14 : kind === 'o' ? 0.12 : kind === 's' ? 0.11 : 0.04) * sr,
  );
  const n = Math.min(len, buf.length - start);
  let phase = 0;
  let nv = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const u = i / len;
    let s: number;
    if (kind === 'k') {
      phase += (120 * Math.pow(2, -t * 14) + 40) / sr;
      s = Math.sin(2 * Math.PI * phase) * (1 - u);
    } else {
      if (i % (kind === 's' ? 3 : 2) === 0) nv = rand() * 2 - 1;
      s = nv * (1 - u) * (1 - u) * (kind === 's' ? 0.8 : 0.45);
    }
    buf[start + i] = (buf[start + i] as number) + s * gain;
  }
}

/** Render one seamless loop of the track at `sr`. Same input always gives the same samples. */
export function renderTrack(
  track: MusicTrackDef | MusicMode,
  sr = MUSIC_SAMPLE_RATE,
): Float32Array {
  const t = typeof track === 'string' ? MUSIC_TRACKS[track] : track;
  const stepSamples = (60 / t.bpm / 4) * sr;
  const total = Math.round(t.chords.length * STEPS_PER_BAR * stepSamples);
  const buf = new Float32Array(total);
  const rand = makeNoise(0x5eed + t.bpm);
  const bass = tokens(t.bass);
  const arp = tokens(t.arp);
  const drums = tokens(t.drums);
  const bassOff: Record<string, number> = { r: 0, '3': 3, '5': 7, '8': 12 };

  t.chords.forEach((c, bar) => {
    const lead = tokens(t.lead[bar % t.lead.length] as string);
    for (let s = 0; s < STEPS_PER_BAR; s++) {
      const at = Math.round((bar * STEPS_PER_BAR + s) * stepSamples);
      const b = bass[s] as string;
      if (b in bassOff)
        note(
          buf,
          at,
          Math.round(stepSamples * 1.8),
          midiHz(c.root + (bassOff[b] as number)),
          'triangle',
          0.5,
          t.mix.bass,
          sr,
        );
      const a = arp[s] as string;
      if (a !== '.')
        note(
          buf,
          at,
          Math.round(stepSamples * 0.9),
          midiHz(chordMidi(c, Number(a))),
          t.arpWave,
          t.duty,
          t.mix.arp * 0.5,
          sr,
        );
      const l = lead[s] as string;
      if (l !== '.')
        note(
          buf,
          at,
          Math.round(stepSamples * 3),
          midiHz(chordMidi(c, Number(l))),
          t.leadWave,
          t.duty,
          t.mix.lead * 0.5,
          sr,
        );
      const d = drums[s] as string;
      if (d !== '.') drum(buf, at, d, t.mix.drums * 0.5, sr, rand);
    }
  });

  // one-pole low-pass over the mix, then a soft clip; a few-ms fade at both ends keeps the loop
  // point click-free (notes still ringing at the end are cut there)
  const k = Math.min(1, (2 * Math.PI * t.lowpass) / sr);
  let lp = 0;
  for (let i = 0; i < total; i++) {
    lp += ((buf[i] as number) - lp) * k;
    const v = Math.tanh(lp * 1.4) * 0.8;
    buf[i] = v;
  }
  const fade = Math.min(Math.floor(0.004 * sr), total >> 2);
  for (let i = 0; i < fade; i++) {
    const g = i / fade;
    buf[i] = (buf[i] as number) * g;
    const j = total - 1 - i;
    buf[j] = (buf[j] as number) * g;
  }
  return buf;
}
