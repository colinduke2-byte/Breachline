/**
 * P5-53: the "Reduce motion" accessibility setting (P5-51 reads it via `isReduceMotion()`).
 *
 * P5-58: the value now lives in `Settings.reduceMotion` (src/data/schemas.ts `SettingsSchema`,
 * src/meta/settings.ts): null = follow the OS `prefers-reduced-motion`, a boolean = the player's
 * choice. This class is a thin adapter over the settings storage; it keeps no copy of its own,
 * so it can never disagree with a `SettingsStore` elsewhere (every read and write goes through a
 * fresh store over the same storage). The pre-P5-58 key `breachline.reduceMotion.v1` is migrated
 * by `SettingsStore` on load (`LEGACY_REDUCE_MOTION_KEY`).
 */
import {
  LEGACY_REDUCE_MOTION_KEY,
  SettingsStore,
  effectiveReduceMotion,
  type StorageLike,
} from '@meta/settings';

/** @deprecated P5-58: the old storage key, read once by the settings migration. */
export const REDUCE_MOTION_KEY = LEGACY_REDUCE_MOTION_KEY;

type Listener = (on: boolean) => void;

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function osPrefersReducedMotion(): boolean {
  try {
    return (
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  } catch {
    return false;
  }
}

export class ReduceMotionSetting {
  private readonly listeners = new Set<Listener>();

  constructor(
    private readonly storage: StorageLike | null = defaultStorage(),
    private readonly fallback: () => boolean = osPrefersReducedMotion,
  ) {}

  /** The value in effect: the stored choice, else the OS preference. */
  get(): boolean {
    return effectiveReduceMotion(new SettingsStore(this.storage).get(), this.fallback());
  }

  /** Store the player's choice in the settings (other fields are re-read, never overwritten). */
  set(on: boolean): void {
    const before = this.get();
    new SettingsStore(this.storage).set({ reduceMotion: on });
    if (before !== on) for (const fn of [...this.listeners]) fn(on);
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }
}

const shared = new ReduceMotionSetting();

/** The shared setting (motion code reads `isReduceMotion()`). */
export const sharedReduceMotion = (): ReduceMotionSetting => shared;
export const isReduceMotion = (): boolean => shared.get();
