/**
 * P2-02 test harness: the combat arena (tests/sim/combat-helpers.ts) plus the Wave 2.0 example
 * towers and units, with the default behavior registry.
 */
import { exampleDroneBay, exampleOreExtractor } from '@data/examples';
import type { GameContentInput, TowerDefInput } from '@data/schemas';
import type { WorldConfig, World } from '@sim/world';
import { arena } from './combat-helpers';
import { copy } from './helpers';

export const droneDef = (patch: (t: TowerDefInput) => void = () => {}): TowerDefInput => {
  const t = copy(exampleDroneBay);
  patch(t);
  return t;
};

export const oreDef = (patch: (t: TowerDefInput) => void = () => {}): TowerDefInput => {
  const t = copy(exampleOreExtractor);
  patch(t);
  return t;
};

/** Main behavior input of a tower def (for patching numbers in tests). */
export const mainOf = (t: TowerDefInput) => t.base.behaviors![0]! as Record<string, unknown>;

/** Arena with extra towers (replacing same ids). */
export function arenaWith(
  towers: TowerDefInput[],
  mutate?: (c: GameContentInput) => void,
  extra: Partial<WorldConfig> = {},
  seed = 1,
): World {
  return arena(
    (raw) => {
      raw.towers = [...raw.towers!.filter((t) => !towers.some((x) => x.id === t.id)), ...towers];
      mutate?.(raw);
    },
    extra,
    seed,
  );
}

/** Ticks until `pred` holds (throws after `max`). */
export function until(w: World, pred: () => boolean, max = 20000): number {
  for (let i = 0; i < max; i++) {
    if (pred()) return i;
    w.tick();
  }
  throw new Error('condition never held');
}
