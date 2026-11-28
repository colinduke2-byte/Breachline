/**
 * Web Audio facade: lazy unlock + bake, SFX/music gain buses, master limiter, throttled play.
 * Pure logic lives in sfxr.ts / throttle.ts; this file is the only one touching Web Audio.
 */
import {
  PRESETS,
  PRESET_NAMES,
  POP_ROTATION,
  THROTTLE_DEFAULT_MAX,
  THROTTLE_GROUPS,
  THROTTLE_MAX,
  THROTTLE_WINDOW_MS,
  THROTTLE_WINDOW_OVERRIDE_MS,
  type PresetName,
} from './presets';
import { renderSfx, SAMPLE_RATE } from './sfxr';
import { MUSIC_SAMPLE_RATE, renderTrack } from './music';
import type { MusicMode } from './musicTracks';
import { createThrottleState, nextRotation, tryPlay, type ThrottleConfig } from './throttle';

export interface PlayOptions {
  /** 0..1 multiplier. */
  volume?: number;
  /** Cents. */
  detune?: number;
}

export interface AudioManagerOptions {
  /** Injectable for tests. */
  createContext?: () => AudioContext;
  now?: () => number;
  /** Unlock listener target (default: window, when present). */
  target?: Pick<EventTarget, 'addEventListener' | 'removeEventListener'> | null;
}

const THROTTLE: ThrottleConfig = {
  windowMs: THROTTLE_WINDOW_MS,
  defaultMax: THROTTLE_DEFAULT_MAX,
  max: THROTTLE_MAX,
  windowMsByGroup: THROTTLE_WINDOW_OVERRIDE_MS,
};

export class AudioManager {
  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private readonly buffers = new Map<PresetName, AudioBuffer>();
  private readonly throttle = createThrottleState();
  private popIndex = 0;
  private sfxVolume = 0.8;
  private musicVolume = 0.5;
  private music: { src: AudioBufferSourceNode; gain: GainNode; mode: MusicMode } | null = null;
  private readonly musicBuffers = new Map<MusicMode, AudioBuffer>();
  /** Wanted track; applied now if unlocked, else on unlock. */
  private wantedMode: MusicMode | null = null;
  private wantedFade = 1;
  private readonly opts: AudioManagerOptions;
  private unlockHandler: (() => void) | null = null;

  constructor(opts: AudioManagerOptions = {}) {
    this.opts = opts;
  }

  get unlocked(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  /** Register first-gesture listeners (pointerdown/keydown/touchend) that unlock audio. */
  attachUnlock(): void {
    const target =
      this.opts.target === undefined
        ? typeof window !== 'undefined'
          ? window
          : null
        : this.opts.target;
    if (!target || this.unlockHandler) return;
    const handler = (): void => {
      void this.unlock();
      this.detachUnlock();
    };
    this.unlockHandler = handler;
    for (const ev of ['pointerdown', 'keydown', 'touchend'] as const)
      target.addEventListener(ev, handler, { passive: true });
    this.unlockTarget = target;
  }
  private unlockTarget: Pick<EventTarget, 'addEventListener' | 'removeEventListener'> | null = null;

  private detachUnlock(): void {
    if (!this.unlockHandler || !this.unlockTarget) return;
    for (const ev of ['pointerdown', 'keydown', 'touchend'] as const)
      this.unlockTarget.removeEventListener(ev, this.unlockHandler);
    this.unlockHandler = null;
  }

  /** Create the context (first call), resume it, and bake all presets once. */
  async unlock(): Promise<void> {
    if (!this.ctx) {
      const make = this.opts.createContext ?? ((): AudioContext => new AudioContext());
      const ctx = make();
      this.ctx = ctx;
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -6;
      limiter.knee.value = 0;
      limiter.ratio.value = 20;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.1;
      limiter.connect(ctx.destination);
      this.sfxGain = ctx.createGain();
      this.sfxGain.gain.value = this.sfxVolume;
      this.sfxGain.connect(limiter);
      this.musicGain = ctx.createGain();
      this.musicGain.gain.value = this.musicVolume;
      this.musicGain.connect(limiter);
      this.bake(ctx);
    }
    if (this.ctx.state !== 'running') await this.ctx.resume();
    this.applyMusic();
  }

  private bake(ctx: AudioContext): void {
    for (const name of PRESET_NAMES) {
      const data = renderSfx(PRESETS[name], SAMPLE_RATE);
      const buf = ctx.createBuffer(1, data.length, SAMPLE_RATE);
      buf.getChannelData(0).set(data);
      this.buffers.set(name, buf);
    }
  }

  setSfxVolume(v: number): void {
    this.sfxVolume = clamp01(v);
    if (this.sfxGain) this.sfxGain.gain.value = this.sfxVolume;
  }

  setMusicVolume(v: number): void {
    this.musicVolume = clamp01(v);
    if (this.musicGain) this.musicGain.gain.value = this.musicVolume;
  }

  /** Play a preset. Returns false if locked, unknown, or throttled. Pop names rotate in-group. */
  play(name: PresetName, options: PlayOptions = {}): boolean {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return false;
    const group = THROTTLE_GROUPS[name] ?? name;
    const nowMs = (this.opts.now ?? ((): number => ctx.currentTime * 1000))();
    if (!tryPlay(this.throttle, THROTTLE, group, nowMs)) return false;
    let actual = name;
    if (group === 'pop') {
      actual = POP_ROTATION[this.popIndex] as PresetName;
      this.popIndex = nextRotation(this.popIndex, POP_ROTATION.length);
    }
    const buffer = this.buffers.get(actual);
    if (!buffer) return false;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    if (options.detune) src.detune.value = options.detune;
    if (options.volume !== undefined && options.volume !== 1) {
      const g = ctx.createGain();
      g.gain.value = clamp01(options.volume);
      src.connect(g);
      g.connect(this.sfxGain);
    } else {
      src.connect(this.sfxGain);
    }
    src.start();
    return true;
  }

  /** Currently wanted music track (null = silence). */
  get musicMode(): MusicMode | null {
    return this.wantedMode;
  }

  /**
   * Switch to a procedural music loop with a crossfade (`null` fades out). Safe to call before
   * the audio is unlocked: the track starts on unlock. Re-requesting the current mode is a no-op.
   */
  setMusicMode(mode: MusicMode | null, fadeSeconds = 1): void {
    if (mode === this.wantedMode) return;
    this.wantedMode = mode;
    this.wantedFade = fadeSeconds;
    this.applyMusic();
  }

  private applyMusic(): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicGain || ctx.state !== 'running') return;
    const mode = this.wantedMode;
    if (this.music?.mode === mode) return;
    const fade = this.wantedFade;
    const t = ctx.currentTime;
    const old = this.music;
    if (old) {
      old.gain.gain.cancelScheduledValues(t);
      old.gain.gain.setValueAtTime(old.gain.gain.value, t);
      old.gain.gain.linearRampToValueAtTime(0, t + fade);
      old.src.stop(t + fade + 0.05);
    }
    this.music = null;
    if (!mode) return;
    let buffer = this.musicBuffers.get(mode);
    if (!buffer) {
      const data = renderTrack(mode, MUSIC_SAMPLE_RATE);
      buffer = ctx.createBuffer(1, data.length, MUSIC_SAMPLE_RATE);
      buffer.getChannelData(0).set(data);
      this.musicBuffers.set(mode, buffer);
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(1, t + (old ? fade : Math.min(fade, 0.5)));
    src.connect(gain);
    gain.connect(this.musicGain);
    src.start();
    this.music = { src, gain, mode };
  }
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
