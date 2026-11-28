/**
 * Original procedural music, as data. Each track is a chord progression (one chord per bar) plus
 * step patterns (16 steps per bar) that are RELATIVE to the current chord, so every note is
 * consonant. Rendered by music.ts; nothing here is sampled or borrowed.
 *
 * Pattern tokens (space separated, one per step, `.` = rest):
 * - bass:  `r` root, `5` fifth, `8` octave, `3` third
 * - arp/lead: `0`..`3` chord tone index, `4`..`7` the same tones an octave up
 * - drums: `k` kick, `s` snare, `h` closed hat, `o` open hat
 */
export type MusicMode = 'menu' | 'game' | 'boss';

export interface Chord {
  /** MIDI note of the root (bass octave). */
  root: number;
  /** Semitone offsets of the four chord tones above the root. */
  tones: readonly [number, number, number, number];
}

export interface MusicTrackDef {
  id: MusicMode;
  bpm: number;
  chords: readonly Chord[];
  bass: string;
  arp: string;
  /** One 16-step pattern per bar of the progression (cycled). */
  lead: readonly string[];
  drums: string;
  /** Per-voice mix 0..1. */
  mix: { bass: number; arp: number; lead: number; drums: number };
  leadWave: 'square' | 'triangle' | 'saw';
  arpWave: 'square' | 'triangle' | 'saw';
  /** Square duty for lead/arp voices. */
  duty: number;
  /** Low-pass cutoff on the whole mix (Hz). */
  lowpass: number;
}

const MIN7: Chord['tones'] = [0, 3, 7, 10];
const MAJ7: Chord['tones'] = [0, 4, 7, 11];
const MIN: Chord['tones'] = [0, 3, 7, 12];
const DOM7: Chord['tones'] = [0, 4, 7, 10];

export const MUSIC_TRACKS: Readonly<Record<MusicMode, MusicTrackDef>> = {
  // Calm, open, slow. A minor.
  menu: {
    id: 'menu',
    bpm: 84,
    chords: [
      { root: 45, tones: MIN7 },
      { root: 41, tones: MAJ7 },
      { root: 48, tones: MAJ7 },
      { root: 43, tones: DOM7 },
      { root: 45, tones: MIN7 },
      { root: 41, tones: MAJ7 },
      { root: 40, tones: MIN7 },
      { root: 43, tones: DOM7 },
    ],
    bass: 'r . . . . . . . 5 . . . . . . .',
    arp: '0 . 1 . 2 . 3 . 2 . 1 . 0 . 1 .',
    lead: [
      '4 . . . . . 6 . . . 5 . . . . .',
      '. . 5 . . . . . 4 . . . 2 . . .',
      '6 . . . 5 . . . 4 . . . . . . .',
      '. . 4 . 5 . 6 . . . . . . . . .',
    ],
    drums: 'k . . . . . . . h . . . . . h .',
    mix: { bass: 0.5, arp: 0.28, lead: 0.3, drums: 0.18 },
    leadWave: 'triangle',
    arpWave: 'triangle',
    duty: 0.5,
    lowpass: 4500,
  },
  // Driving, steady. D minor.
  game: {
    id: 'game',
    bpm: 124,
    chords: [
      { root: 38, tones: MIN },
      { root: 34, tones: MAJ7 },
      { root: 41, tones: MAJ7 },
      { root: 36, tones: DOM7 },
      { root: 38, tones: MIN },
      { root: 34, tones: MAJ7 },
      { root: 43, tones: MIN7 },
      { root: 45, tones: DOM7 },
    ],
    bass: 'r . r . 8 . r . r . r . 5 . 8 .',
    arp: '0 2 1 3 0 2 1 3 0 2 1 3 0 2 1 3',
    lead: [
      '4 . . 5 . . 6 . 5 . . . 4 . . .',
      '. . 6 . 5 . 4 . . . 5 . . . . .',
      '5 . . 6 . . 7 . 6 . . . 5 . . .',
      '. . 7 . 6 . 5 . 4 . . . . . 5 .',
    ],
    drums: 'k . h . s . h . k . h k s . h h',
    mix: { bass: 0.5, arp: 0.2, lead: 0.26, drums: 0.3 },
    leadWave: 'square',
    arpWave: 'square',
    duty: 0.25,
    lowpass: 6500,
  },
  // Tense, fast, low. E minor with a flat-six lift.
  boss: {
    id: 'boss',
    bpm: 148,
    chords: [
      { root: 40, tones: MIN },
      { root: 40, tones: MIN },
      { root: 36, tones: MAJ7 },
      { root: 38, tones: DOM7 },
      { root: 40, tones: MIN },
      { root: 41, tones: MAJ7 },
      { root: 43, tones: MIN7 },
      { root: 47, tones: DOM7 },
    ],
    bass: 'r r . r r . r . r r . r 5 . 8 .',
    arp: '0 1 2 3 4 3 2 1 0 1 2 3 4 3 2 1',
    lead: [
      '4 4 . 4 . 6 . 4 . . 5 . 4 . . .',
      '4 4 . 4 . 7 . 6 . 5 . . 4 . . .',
      '6 6 . 6 . 7 . 6 . 5 . . 4 . 5 .',
      '7 . 6 . 5 . 4 . 5 . 6 . 7 . . .',
    ],
    drums: 'k h k h s h k h k h k k s h s s',
    mix: { bass: 0.55, arp: 0.18, lead: 0.28, drums: 0.38 },
    leadWave: 'saw',
    arpWave: 'square',
    duty: 0.125,
    lowpass: 5500,
  },
};

export const MUSIC_MODES: readonly MusicMode[] = ['menu', 'game', 'boss'];
