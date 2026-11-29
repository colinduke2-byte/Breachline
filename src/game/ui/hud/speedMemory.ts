/** P5-53: remembers the last game speed the player chose (1, 2 or 3). Storage is injected. */
import { SPEED_MEMORY_KEY } from './qolConfig';

export type SpeedChoice = 1 | 2 | 3;

export interface SpeedStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function defaultStorage(): SpeedStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function sanitizeSpeed(v: unknown): SpeedChoice {
  return v === 2 || v === 3 ? v : 1;
}

/** The speed after `s` in the 1 -> 2 -> 3 -> 1 cycle. */
export function nextSpeed(s: SpeedChoice): SpeedChoice {
  return s === 1 ? 2 : s === 2 ? 3 : 1;
}

/** Button presses (each advances the cycle once) to get from `from` to `to`. */
export function pressesToReach(from: SpeedChoice, to: SpeedChoice): number {
  return (to - from + 3) % 3;
}

export class SpeedMemory {
  private cur: SpeedChoice;

  constructor(private readonly storage: SpeedStorage | null = defaultStorage()) {
    let v: SpeedChoice = 1;
    try {
      v = sanitizeSpeed(Number(storage?.getItem(SPEED_MEMORY_KEY)));
    } catch {
      /* unreadable: default */
    }
    this.cur = v;
  }

  get(): SpeedChoice {
    return this.cur;
  }

  set(s: SpeedChoice): void {
    if (s === this.cur) return;
    this.cur = s;
    try {
      this.storage?.setItem(SPEED_MEMORY_KEY, String(s));
    } catch {
      /* not persisted */
    }
  }
}
