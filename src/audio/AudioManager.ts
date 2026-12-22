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
import { makeNoise, renderSfx, SAMPLE_RATE } from './sfxr';
import {
  AUDIO_RNG_SEED,
  CATEGORY_MAX,
  CATEGORY_WINDOW_MS,
  BOSS_LAYER_FADE_S,
  BOSS_LAYER_GAIN,
  DUCK,
  DUCKING_PRESETS,
  JITTER,
  SFX_CATEGORY,
  UI_CLICK_ROTATION,
} from './tuning';
import { MUSIC_SAMPLE_RATE, renderTrack } from './music';
import type { MusicMode } from './musicTracks';
import {
  createThrottleState,
  nextRotation,
  tryPlay,
  wouldPlay,
  type ThrottleConfig,
} from './throttle';

export interface PlayOptions {
  /** 0..1 multiplier. */
  volume?: number;
  /** Cents. */
  detune?: number;
  /** Skip the seeded pitch/volume variation (tests, loops that must stay in tune). */
  noJitter?: boolean;
}

export interface AudioManagerOptions {
  /** Injectable for tests. */
  createContext?: () => AudioContext;
  now?: () => number;
  /** Runs a low-priority job after the current frame (default: requestIdleCallback / timeout). */
  defer?: (job: () => void) => void;
  /** Unlock listener target (default: window, when present). */
  target?: Pick<EventTarget, 'addEventListener' | 'removeEventListener'> | null;
}

const CATEGORY_THROTTLE: ThrottleConfig = {
  windowMs: CATEGORY_WINDOW_MS,
  defaultMax: CATEGORY_MAX.tower,
  max: CATEGORY_MAX,
};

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
  private clickIndex = 0;
  /** Seeded UI RNG for sound variation. Never the sim RNG. */
  private readonly rng = makeNoise(AUDIO_RNG_SEED);
  private readonly categoryThrottle = createThrottleState();
  private duckGain: GainNode | null = null;
  private bossLayer: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private wantBossLayer = false;
  private sfxVolume = 0.8;
  private musicVolume = 0.5;
  private music: { src: AudioBufferSourceNode; gain: GainNode; mode: MusicMode } | null = null;
  private readonly musicBuffers = new Map<MusicMode, AudioBuffer>();
  /** Wanted track; applied now if unlocked, else on unlock. */
  private wantedMode: MusicMode | null = null;
  private wantedFade = 1;
  private readonly warming = new Set<MusicMode>();
  private readonly opts: AudioManagerOptions;
  private unlockHandler: (() => void) | null = null;

  constructor(opts: AudioManagerOptions = {}) {
    this.opts = opts;
  }

  get unlocked(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  /**
   * Register gesture listeners (pointerdown/keydown/touchend) that unlock audio. They stay until
   * the context really runs: on touch screens `pointerdown` is not a user activation, so only the
   * `touchend` after it can start the sound. `unlock` re-registers them when the system stops the
   * context (a phone call, Siri), so the next tap brings the sound back.
   */
  attachUnlock(): void {
    const target =
      this.opts.target === undefined
        ? typeof window !== 'undefined'
          ? window
          : null
        : this.opts.target;
    if (!target || this.unlockHandler) return;
    const handler = (): void => {
      this.unlock().then(
        () => {
          if (this.unlocked) this.detachUnlock();
        },
        () => undefined, // refused: the listeners stay for the next gesture
      );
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
      ctx.onstatechange = () => {
        if (ctx.state !== 'running') this.attachUnlock();
      };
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
      // music -> musicGain (settings slider) -> duckGain (ducking under warnings) -> limiter
      this.musicGain = ctx.createGain();
      this.musicGain.gain.value = this.musicVolume;
      this.duckGain = ctx.createGain();
      this.duckGain.gain.value = 1;
      this.duckGain.connect(limiter);
      this.musicGain.connect(this.duckGain);
      this.bake(ctx);
    }
    if (this.ctx.state !== 'running') await this.ctx.resume();
    this.applyMusic();
    if (this.wantBossLayer) this.setBossLayer(true);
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

  /**
   * Allocation-free pre-check for hot event handlers: would `play(name)` pass the throttle now?
   * (False when locked.) Callers build option objects only after this returns true.
   */
  canPlay(name: PresetName): boolean {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return false;
    const group = THROTTLE_GROUPS[name] ?? name;
    const nowMs = (this.opts.now ?? ((): number => ctx.currentTime * 1000))();
    return (
      wouldPlay(this.throttle, THROTTLE, group, nowMs) &&
      wouldPlay(this.categoryThrottle, CATEGORY_THROTTLE, categoryOf(name), nowMs)
    );
  }

  /** Play a preset. Returns false if locked, unknown, or throttled. Pop names rotate in-group. */
  play(name: PresetName, options: PlayOptions = {}): boolean {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return false;
    const group = THROTTLE_GROUPS[name] ?? name;
    const nowMs = (this.opts.now ?? ((): number => ctx.currentTime * 1000))();
    const category = categoryOf(name);
    if (!wouldPlay(this.categoryThrottle, CATEGORY_THROTTLE, category, nowMs)) return false;
    if (!tryPlay(this.throttle, THROTTLE, group, nowMs)) return false;
    tryPlay(this.categoryThrottle, CATEGORY_THROTTLE, category, nowMs);
    let actual = name;
    if (name === 'uiTap') {
      actual = UI_CLICK_ROTATION[this.clickIndex] as PresetName;
      this.clickIndex = nextRotation(this.clickIndex, UI_CLICK_ROTATION.length);
    } else if (group === 'pop') {
      actual = POP_ROTATION[this.popIndex] as PresetName;
      this.popIndex = nextRotation(this.popIndex, POP_ROTATION.length);
    }
    const buffer = this.buffers.get(actual);
    if (!buffer) return false;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    let detune = options.detune ?? 0;
    let volume = options.volume ?? 1;
    if (!options.noJitter) {
      const j = JITTER[category];
      if (j.cents > 0) detune += (this.rng() * 2 - 1) * j.cents;
      if (j.volume > 0) volume *= 1 - this.rng() * j.volume;
    }
    if (detune) src.detune.value = detune;
    if (volume !== 1) {
      const g = ctx.createGain();
      g.gain.value = clamp01(volume);
      src.connect(g);
      g.connect(this.sfxGain);
    } else {
      src.connect(this.sfxGain);
    }
    src.start();
    if ((DUCKING_PRESETS as readonly string[]).includes(name)) this.duck();
    return true;
  }

  /** Dip the music bus under a loud cue, hold, then release. Safe when locked (no-op). */
  duck(depth: number = DUCK.depth, hold: number = DUCK.hold): void {
    const ctx = this.ctx;
    const g = this.duckGain?.gain;
    if (!ctx || !g) return;
    const t = ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(depth, t + DUCK.attack);
    g.setValueAtTime(depth, t + DUCK.attack + hold);
    g.linearRampToValueAtTime(1, t + DUCK.attack + hold + DUCK.release);
  }

  /**
   * Boss theme layer: a low pulse loop mixed over whatever music is playing (map tracks keep
   * their own bed; the layer adds menace). Starts on unlock if requested earlier.
   */
  setBossLayer(on: boolean): void {
    this.wantBossLayer = on;
    const ctx = this.ctx;
    if (!ctx || !this.musicGain || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    if (!on) {
      const old = this.bossLayer;
      this.bossLayer = null;
      if (!old) return;
      old.gain.gain.cancelScheduledValues(t);
      old.gain.gain.setValueAtTime(old.gain.gain.value, t);
      old.gain.gain.linearRampToValueAtTime(0, t + BOSS_LAYER_FADE_S);
      old.src.stop(t + BOSS_LAYER_FADE_S + 0.05);
      return;
    }
    if (this.bossLayer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.musicBuffer(ctx, 'bossLayer');
    src.loop = true;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(BOSS_LAYER_GAIN, t + BOSS_LAYER_FADE_S);
    src.connect(gain);
    gain.connect(this.musicGain);
    src.start();
    this.bossLayer = { src, gain };
  }

  get bossLayerActive(): boolean {
    return this.bossLayer !== null;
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
    const buffer = this.musicBuffer(ctx, mode);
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
    // G2b delta N3: the boss loop is rendered while the game loop plays, never mid-round.
    if (mode === 'game' || mode === 'cinder' || mode === 'orbit') this.prerender('boss');
  }

  private musicBuffer(ctx: AudioContext, mode: MusicMode): AudioBuffer {
    let buffer = this.musicBuffers.get(mode);
    if (!buffer) {
      const data = renderTrack(mode, MUSIC_SAMPLE_RATE);
      buffer = ctx.createBuffer(1, data.length, MUSIC_SAMPLE_RATE);
      buffer.getChannelData(0).set(data);
      this.musicBuffers.set(mode, buffer);
    }
    return buffer;
  }

  /** Render a music track later (after the current frame) so its first use costs nothing. */
  prerender(mode: MusicMode): void {
    if (this.musicBuffers.has(mode) || this.warming.has(mode)) return;
    this.warming.add(mode);
    const run = (): void => {
      this.warming.delete(mode);
      if (this.ctx) this.musicBuffer(this.ctx, mode);
    };
    const defer = this.opts.defer ?? defaultDefer;
    defer(run);
  }

  /** Is this track already rendered? (tests / diagnostics) */
  hasMusicBuffer(mode: MusicMode): boolean {
    return this.musicBuffers.has(mode);
  }
}

function defaultDefer(job: () => void): void {
  const ric = (
    globalThis as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }
  ).requestIdleCallback;
  if (ric) ric(job, { timeout: 3000 });
  else setTimeout(job, 400);
}

function categoryOf(name: PresetName): keyof typeof CATEGORY_MAX {
  return SFX_CATEGORY[name] ?? 'tower';
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
