/**
 * Player settings (PLAN §1.12), stored in localStorage. Every storage access is wrapped in
 * try/catch (private mode, quota, disabled storage): a failure just means "not persisted".
 * Pure TypeScript: the storage object is injected so tests do not need a DOM.
 */
import { SettingsSchema, type SETTINGS_VERSION, type SettingsData } from '@data/schemas';
/** P5-30: 'auto' (default) = High until the frame time says Low (src/game/loop/autoGraphics.ts). */
export type GraphicsQuality = 'auto' | 'low' | 'high';

export interface Settings {
  /** 0..1 */
  musicVolume: number;
  /** 0..1 */
  sfxVolume: number;
  /** Low = `reducedEffects` (single-sprite units, fewer FX, no shake); Auto picks Low or High. */
  graphics: GraphicsQuality;
  /** Default for the in-match Auto-start toggle. */
  autoStart: boolean;
  /** Stored only; Phase 3 reads it to unlock every tower/map. */
  unlockAll: boolean;
  /**
   * P5-58: Reduce motion (no slides, zooms, shakes, springs). null = follow the OS
   * `prefers-reduced-motion` (default); a boolean is the player's choice and wins. Read it through
   * `effectiveReduceMotion`, never directly.
   */
  reduceMotion: boolean | null;
  /**
   * G5 F8: format version (`SETTINGS_VERSION`). Set by every parse, so every save writes it; a
   * stored object without it is from 1.0.x and gets the one-time 'high' → 'auto' step.
   */
  settingsVersion?: typeof SETTINGS_VERSION;
}

/** P5-58: the Reduce-motion value in effect: the player's choice, else the OS preference. */
export function effectiveReduceMotion(
  s: Pick<Settings, 'reduceMotion'>,
  osPrefersReduced: boolean,
): boolean {
  return s.reduceMotion ?? osPrefersReduced;
}

// The interface above documents the fields; the schema must produce exactly this shape.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;
const settingsShapeMatches: Same<Settings, SettingsData> = true;
void settingsShapeMatches;

/** The defaults are `SettingsSchema`'s fallbacks (src/data/schemas.ts). */
export const DEFAULT_SETTINGS: Readonly<Settings> = Object.freeze(SettingsSchema.parse({}));

export const SETTINGS_KEY = 'breachline.settings.v1';

/**
 * P5-58 migration: P5-53 stored Reduce motion under its own key ('1' / '0') before the field
 * existed. `SettingsStore` folds it in once (when the stored settings have no `reduceMotion`
 * yet) and the next save writes it into the settings object. The old key is left in place
 * (harmless; never read again once the field is saved).
 */
export const LEGACY_REDUCE_MOTION_KEY = 'breachline.reduceMotion.v1';

export type SettingsListener = (
  s: Readonly<Settings>,
  changed: readonly (keyof Settings)[],
) => void;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/**
 * Coerce anything (parsed JSON, garbage) into a valid Settings object; unknown keys are dropped.
 * `SettingsSchema` (src/data/schemas.ts) is the single definition.
 */
export function sanitizeSettings(raw: unknown): Settings {
  return SettingsSchema.parse(raw);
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
    if (this.migrated) this.save(); // G5 F8: write the version once, so the step never repeats
  }

  /** G5 F8: the stored object predates `settingsVersion` (the 1.0.x → 2 step ran on it). */
  private migrated = false;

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
    let out: Settings;
    let raw: unknown = null;
    try {
      const text = this.storage?.getItem(SETTINGS_KEY);
      raw = text ? JSON.parse(text) : null;
      out = raw === null ? { ...DEFAULT_SETTINGS } : sanitizeSettings(raw);
    } catch {
      out = { ...DEFAULT_SETTINGS };
    }
    this.migrated =
      typeof raw === 'object' &&
      raw !== null &&
      (raw as { settingsVersion?: unknown }).settingsVersion === undefined;
    // P5-58: migrate the pre-schema Reduce-motion key
    const has =
      typeof raw === 'object' &&
      raw !== null &&
      typeof (raw as { reduceMotion?: unknown }).reduceMotion === 'boolean';
    if (!has) {
      try {
        const legacy = this.storage?.getItem(LEGACY_REDUCE_MOTION_KEY);
        if (legacy === '1') out.reduceMotion = true;
        else if (legacy === '0') out.reduceMotion = false;
      } catch {
        /* unreadable: keep the default (follow the OS) */
      }
    }
    return out;
  }

  private save(): void {
    try {
      this.storage?.setItem(SETTINGS_KEY, JSON.stringify(this.cur));
    } catch {
      /* not persisted */
    }
  }
}
