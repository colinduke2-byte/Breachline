/**
 * `tutorialDone` flag (P4-10). The profile schema (`ProfileSchema`) and `SettingsSchema` have no
 * free-form flags and both live in `src/data/schemas.ts` (Opus-owned), so the flag is its own
 * localStorage key. Consequence: it is per device and not part of save codes. See docs/requests.md.
 */
import { TUTORIAL_UI } from '@data/tutorial';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function isTutorialDone(storage: StorageLike | null = defaultStorage()): boolean {
  try {
    const text = storage?.getItem(TUTORIAL_UI.storageKey);
    if (!text) return false;
    const v: unknown = JSON.parse(text);
    return typeof v === 'object' && v !== null && (v as { done?: unknown }).done === true;
  } catch {
    return false;
  }
}

export function setTutorialDone(
  done: boolean,
  storage: StorageLike | null = defaultStorage(),
): void {
  try {
    storage?.setItem(TUTORIAL_UI.storageKey, JSON.stringify({ done }));
  } catch {
    /* not persisted: the tutorial shows again next time */
  }
}
