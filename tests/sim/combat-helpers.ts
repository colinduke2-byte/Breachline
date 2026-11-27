/**
 * Combat test harness: the example content plus a straight test range and extra unit types.
 *
 * In the BUILD phase units don't move (movement is round-only) but towers and projectiles still
 * run, so tests can spawn units at exact positions with `internals(w).spawn(...)` and watch a
 * tower deal with them deterministically.
 *
 * Range map "range": ground lane y = 450 from x = 0 to 1280 (distance d ⇒ x = d), air lane y = 150
 * from x = 0 to 1280.
 */
import type { GameContentInput, TowerDefInput, UnitDefInput } from '@data/schemas';
import { BehaviorRegistry } from '@sim/behaviors/registry';
import type { BehaviorModule } from '@sim/behaviors/types';
import { internals } from '@sim/testing';
import { createWorld, type World, type WorldConfig } from '@sim/world';
import { content, copy, exec, rawContent } from './helpers';

export const EXTRA_UNITS: UnitDefInput[] = [
  // two children: overkill must reach both
  {
    id: 'pair',
    name: 'Pair',
    layerColor: '#aa00aa',
    speed: 1,
    size: 10,
    visualKey: 'u-pair',
    children: [{ unit: 'spark', count: 2 }],
  },
  // four children (spread pattern)
  {
    id: 'quad',
    name: 'Quad',
    layerColor: '#aa00ab',
    speed: 1,
    size: 10,
    visualKey: 'u-quad',
    children: [{ unit: 'spark', count: 4 }],
  },
  // kinetic-immune, splits into two sparks
  {
    id: 'plated',
    name: 'Plated',
    layerColor: '#888888',
    speed: 1,
    size: 10,
    immunities: ['kinetic'],
    visualKey: 'u-plated',
    children: [{ unit: 'spark', count: 2 }],
  },
  // blast-immune
  {
    id: 'void',
    name: 'Void',
    layerColor: '#111111',
    speed: 1,
    size: 8,
    immunities: ['blast'],
    visualKey: 'u-void',
    children: [{ unit: 'spark', count: 1 }],
  },
  // its child is kinetic-immune: kinetic overkill stops there
  {
    id: 'cage',
    name: 'Cage',
    layerColor: '#999999',
    speed: 1,
    size: 10,
    visualKey: 'u-cage',
    children: [{ unit: 'plated', count: 1 }],
  },
  // a multi-HP shell that can be fortified
  {
    id: 'shell',
    name: 'Shell',
    layerColor: '#bb8844',
    speed: 1,
    size: 12,
    hp: 3,
    fortifiable: true,
    visualKey: 'u-shell',
    children: [{ unit: 'spark', count: 1 }],
  },
  // boss: 4 HP, splits into 2 drones
  {
    id: 'boss',
    name: 'Boss',
    layerColor: '#ff00ff',
    speed: 0.5,
    size: 30,
    hp: 4,
    boss: true,
    fortifiable: true,
    visualKey: 'u-boss',
    children: [{ unit: 'drone', count: 2 }],
  },
  // a tanky dummy for perf runs
  {
    id: 'dummy',
    name: 'Dummy',
    layerColor: '#123456',
    speed: 0.2,
    size: 10,
    hp: 1000000,
    visualKey: 'u-dummy',
  },
];

export const RANGE_MAP = {
  id: 'range',
  name: 'Range',
  flavor: 'Flat and straight.',
  tier: 'beginner' as const,
  size: { w: 1280, h: 900 },
  backgroundKey: 'bg-range',
  lanes: [
    {
      id: 'ground-0',
      kind: 'ground' as const,
      halfWidth: 22,
      points: [
        [0, 450],
        [1280, 450],
      ] as [number, number][],
    },
    {
      id: 'air',
      kind: 'air' as const,
      points: [
        [0, 150],
        [1280, 150],
      ] as [number, number][],
    },
  ],
};

/** A copy of a tower from the example bundle by id. */
export const towerDef = (raw: GameContentInput, id: string): TowerDefInput =>
  raw.towers!.find((t) => t.id === id)!;

/** A world on the range map with the extra units. `mutate` edits the raw content first. */
export function arena(
  mutate?: (c: GameContentInput) => void,
  extra: Partial<WorldConfig> = {},
  seed = 1,
): World {
  const c = content((raw) => {
    raw.units!.push(...copy(EXTRA_UNITS));
    raw.maps!.push(copy(RANGE_MAP));
    mutate?.(raw);
  });
  return createWorld(
    { content: c, mapId: 'range', difficultyId: 'medium', rules: { infiniteCash: true }, ...extra },
    seed,
  );
}

/** Place a tower and return its id (throws if rejected). */
export function placeAt(w: World, towerType: string, x: number, y: number): number {
  let id = -1;
  const off = w.events.on('commandResult', (e) => (id = e.entityId));
  const r = exec(w, { type: 'placeTower', towerType, x, y });
  off();
  if (!r.ok) throw new Error(`placeTower ${towerType} at ${x},${y}: ${r.reason}`);
  return id;
}

/** Spawn a unit on the ground lane (x = distance, y = 450) or the air lane if flying. */
export const spawn = (
  w: World,
  type: string,
  distance: number,
  mods: ('camo' | 'regen' | 'flying' | 'fortified')[] = [],
) => internals(w).spawn(type, distance, mods);

/** Current slot of a unit id (or -1). */
export const slot = (w: World, unitId: number): number => w.units.indexOf(unitId);

/** Pulse-like single tower def with a configurable projectile, for precise tests. */
export function gun(id: string, patch: (t: TowerDefInput) => void = () => {}): TowerDefInput {
  const t = copy(towerDef(rawContent(), 'pulse-turret'));
  t.id = id;
  patch(t);
  return t;
}

/** Registry with the default modules plus a scripted `projectile` replacement when needed. */
export function registryWith(module: BehaviorModule<'projectile', never>): BehaviorRegistry {
  return new BehaviorRegistry().register(module as never);
}

/** Collect events of one type (copied). */
export function collect<T extends Parameters<World['events']['on']>[0]>(w: World, type: T) {
  const out: Record<string, unknown>[] = [];
  w.events.on(type, (e) => out.push({ ...e }));
  return out;
}
