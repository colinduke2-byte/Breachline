/**
 * P5-53: the "Reduce motion" accessibility setting (P5-51 reads it via `isReduceMotion()`).
 *
 * TODO(P5-00/Opus): this belongs in `SettingsSchema` (src/data/schemas.ts) and `Settings`
 * (src/meta/settings.ts) next to `graphics`; both are Opus-owned, so the request is in
 * docs/requests.md. Until then it persists under its own localStorage key. When the schema field
 * lands, make `isReduceMotion` read `store.get().reduceMotion` and delete this storage.
 * Defaults to the OS "prefers-reduced-motion" setting until the player picks a value.
 */
export const REDUCE_MOTION_KEY = 'breachline.reduceMotion.v1';

type Listener = (on: boolean) => void;

interface Store {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function defaultStorage(): Store | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function osPrefers(): boolean {
  try {
    return (
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  } catch {
    return false;
  }
}

export class ReduceMotionSetting {
  private value: boolean | null = null;
  private readonly listeners = new Set<Listener>();

  constructor(
    private readonly storage: Store | null = defaultStorage(),
    private readonly fallback: () => boolean = osPrefers,
  ) {
    try {
      const raw = storage?.getItem(REDUCE_MOTION_KEY);
      if (raw === '1') this.value = true;
      else if (raw === '0') this.value = false;
    } catch {
      /* unreadable: use the OS preference */
    }
  }

  get(): boolean {
    return this.value ?? this.fallback();
  }

  set(on: boolean): void {
    const before = this.get();
    this.value = on;
    try {
      this.storage?.setItem(REDUCE_MOTION_KEY, on ? '1' : '0');
    } catch {
      /* not persisted */
    }
    if (before !== on) for (const fn of [...this.listeners]) fn(on);
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }
}

const shared = new ReduceMotionSetting();

/** The shared setting (the panel writes it, motion code reads `isReduceMotion()`). */
export const sharedReduceMotion = (): ReduceMotionSetting => shared;
export const isReduceMotion = (): boolean => shared.get();
