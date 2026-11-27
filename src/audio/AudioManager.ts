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
  type PresetName,
} from './presets';
import { renderSfx, SAMPLE_RATE } from './sfxr';
import { createThrottleState, nextRotation, tryPlay, type ThrottleConfig } from './throttle';

export interface PlayOptions {
  /** 0..1 multiplier. */
  volume?: number;
  /** Cents. */
  detune?: number;
}

export interface MusicTrack {
  /** URL of a streamable audio file. */
  url: string;
  loop?: boolean;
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
  private music: { el: HTMLAudioElement; gain: GainNode } | null = null;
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

  /**
   * Music stub: streams `track` through a media element with a crossfade from the current one.
   * No tracks ship yet (Phase 2); pass `null` to fade out.
   */
  playMusic(track: MusicTrack | null, fadeSeconds = 1): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicGain) return;
    const old = this.music;
    const t = ctx.currentTime;
    if (old) {
      old.gain.gain.cancelScheduledValues(t);
      old.gain.gain.setValueAtTime(old.gain.gain.value, t);
      old.gain.gain.linearRampToValueAtTime(0, t + fadeSeconds);
      const el = old.el;
      setTimeout(() => el.pause(), fadeSeconds * 1000);
    }
    if (!track) {
      this.music = null;
      return;
    }
    const el = new Audio(track.url);
    el.loop = track.loop ?? true;
    el.crossOrigin = 'anonymous';
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(1, t + fadeSeconds);
    ctx.createMediaElementSource(el).connect(gain);
    gain.connect(this.musicGain);
    void el.play();
    this.music = { el, gain };
  }
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
