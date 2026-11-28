import { exampleContent } from '@data/examples';
import { loadContent } from '@data/validate';
import type { GameContent, GameContentInput, TowerDefInput } from '@data/schemas';
import { createWorld, type WorldConfig, type World } from '@sim/world';

/** Deep copy so tests can mutate content freely. */
export const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export function rawContent(): GameContentInput {
  return copy(exampleContent);
}

export function content(mutate?: (c: GameContentInput) => void): GameContent {
  const c = rawContent();
  mutate?.(c);
  return loadContent(c, { partial: true });
}

export function world(overrides: Partial<WorldConfig> = {}, seed = 1234): World {
  return createWorld(
    {
      content: content(),
      mapId: 'example-outpost',
      difficultyId: 'medium',
      allowMissingBehaviors: overrides.behaviors === undefined,
      ...overrides,
    },
    seed,
  );
}

/** Run n ticks. */
export function run(w: World, n: number): void {
  for (let i = 0; i < n; i++) w.tick();
}

/** Enqueue then tick once; returns the commandResult for it. */
export function exec(
  w: World,
  cmd: Parameters<World['enqueue']>[0],
): { ok: boolean; reason: string | null } {
  let result: { ok: boolean; reason: string | null } = { ok: false, reason: 'no result' };
  const seq = w.enqueue(cmd);
  const off = w.events.on('commandResult', (e) => {
    if (e.seq === seq) result = { ok: e.ok, reason: e.reason };
  });
  w.tick();
  off();
  return result;
}

/** A tower with a cheap grant-cash ability, for ability tests. */
export function abilityTower(): TowerDefInput {
  const t = copy(rawContent().towers![0]!) as TowerDefInput;
  t.id = 'cash-turret';
  t.base.abilities = [
    {
      id: 'payday',
      name: 'Payday',
      description: 'Grants cash.',
      cooldown: 10,
      iconKey: 'ability-payday',
      effects: [{ effect: 'grantCash', amount: 50 }],
    },
  ];
  return t;
}

/** Valid spot on the example map (above the first lane segment). */
export const SPOT = { x: 300, y: 300 } as const;

/**
 * Narrow a behavior to the `projectile` kind (P2-01 widened `BehaviorDef` with more kinds).
 * Works on parsed defs and on authoring inputs; throws if it is another kind.
 */
export function proj<T extends { kind: string }>(
  b: T | undefined,
): Extract<T, { kind: 'projectile' }> {
  if (!b || b.kind !== 'projectile') throw new Error('expected a projectile behavior');
  return b as Extract<T, { kind: 'projectile' }>;
}
