/**
 * P3-02 test harness: `exampleContentP3` (heroes, research, support drops, challenges) on the
 * straight range map of combat-helpers (ground lane y = 450, x = distance; air lane y = 150).
 */
import { exampleContentP3 } from '@data/examples';
import type { GameContentInput } from '@data/schemas';
import { loadContent } from '@data/validate';
import type { CommandResult } from '@sim/commands';
import { createWorld, type World, type WorldConfig } from '@sim/world';
import { EXTRA_UNITS, RANGE_MAP } from './combat-helpers';
import { copy, exec } from './helpers';

export const SUPPORT = 'example-support-hero';
export const DAMAGE = 'example-damage-hero';

export function p3Content(mutate?: (c: GameContentInput) => void) {
  const raw = copy(exampleContentP3);
  raw.units!.push(...copy(EXTRA_UNITS));
  raw.maps!.push(copy(RANGE_MAP));
  mutate?.(raw);
  return loadContent(raw, { partial: true });
}

/** A world on the range map (medium) with `extra` config. */
export function p3World(
  extra: Partial<WorldConfig> = {},
  mutate?: (c: GameContentInput) => void,
  seed = 1,
): World {
  return createWorld(
    { content: p3Content(mutate), mapId: 'range', difficultyId: 'medium', ...extra },
    seed,
  );
}

/** Place a hero, return its id (throws if rejected). */
export function placeHero(w: World, heroType: string, x = 400, y = 350): number {
  let id = -1;
  const off = w.events.on('commandResult', (e) => (id = e.entityId));
  const r = exec(w, { type: 'placeHero', heroType, x, y });
  off();
  if (!r.ok) throw new Error(`placeHero ${heroType}: ${r.reason}`);
  return id;
}

/** Finish the current round quickly: kill nothing, just run until build (guarded). */
export function runRound(w: World, maxTicks = 60 * 600): void {
  let n = 0;
  w.tick();
  while (w.state.phase === 'round' && n++ < maxTicks) w.tick();
}

/** The reject reason of a check result (null when ok). */
export const why = (r: CommandResult): string | null => (r.ok ? null : r.reason);
