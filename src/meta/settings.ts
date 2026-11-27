/**
 * Player settings (PLAN §1.12), stored in localStorage. Every storage access is wrapped in
 * try/catch (private mode, quota, disabled storage): a failure just means "not persisted".
 * Pure TypeScript: the storage object is injected so tests do not need a DOM.
 */
export type GraphicsQuality = 'low' | 'high';

export interface Settings {
  /** 0..1 */
  musicVolume: number;
  /** 0..1 */
  sfxVolume: number;
  /** Low = `reducedEffects` (pop pool ÷4, no shake). */
  graphics: GraphicsQuality;
  /** Default for the in-match Auto-start toggle. */
  autoStart: boolean;
  /** Stored only; Phase 3 reads it to unlock every tower/map. */
  unlockAll: boolean;
}

export const DEFAULT_SETTINGS: Readonly<Settings> = {
  musicVolume: 0.5,
  sfxVolume: 0.8,
  graphics: 'high',
  autoStart: false,
  unlockAll: false,
};

export const SETTINGS_KEY = 'breachline.settings.v1';

export type SettingsListener = (
  s: Readonly<Settings>,
  changed: readonly (keyof Settings)[],
) => void;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

function num(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? clamp01(v) : fallback;
}

/** Coerce anything (parsed JSON, garbage) into a valid Settings object; unknown keys are dropped. */
export function sanitizeSettings(raw: unknown): Settings {
  const o = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_SETTINGS;
  return {
    musicVolume: num(o.musicVolume, d.musicVolume),
    sfxVolume: num(o.sfxVolume, d.sfxVolume),
    graphics: o.graphics === 'low' || o.graphics === 'high' ? o.graphics : d.graphics,
    autoStart: typeof o.autoStart === 'boolean' ? o.autoStart : d.autoStart,
    unlockAll: typeof o.unlockAll === 'boolean' ? o.unlockAll : d.unlockAll,
  };
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export class SettingsStore {
  private cur: Settings;
  private readonly listeners = new Set<SettingsListener>();

  constructor(private readonly storage: StorageLike | null = defaultStorage()) {
    this.cur = this.load();
  }

  get(): Readonly<Settings> {
    return this.cur;
  }

  /** Merge a patch (sanitized), persist it and notify listeners with the keys that changed. */
  set(patch: Partial<Settings>): void {
    const next = sanitizeSettings({ ...this.cur, ...patch });
    const changed = (Object.keys(next) as (keyof Settings)[]).filter(
      (k) => next[k] !== this.cur[k],
    );
    if (changed.length === 0) return;
    this.cur = next;
    this.save();
    for (const fn of [...this.listeners]) fn(next, changed);
  }

  subscribe(fn: SettingsListener): () => void {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }

  private load(): Settings {
    try {
      const text = this.storage?.getItem(SETTINGS_KEY);
      if (!text) return { ...DEFAULT_SETTINGS };
      return sanitizeSettings(JSON.parse(text));
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  private save(): void {
    try {
      this.storage?.setItem(SETTINGS_KEY, JSON.stringify(this.cur));
    } catch {
      /* not persisted */
    }
  }
}
