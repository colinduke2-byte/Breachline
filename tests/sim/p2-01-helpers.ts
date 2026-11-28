/**
 * Shared harness for the P2-01 tests: the combat arena (range map, ground lane y = 450 with
 * x = distance; air lane y = 150) plus extra units, quick tower builders and a "round without
 * spawns" switch so status timers and movement run while the test controls every unit.
 */
import type {
  AbilityDefInput,
  BehaviorDefInput,
  GameContentInput,
  TowerDefInput,
  UnitDefInput,
} from '@data/schemas';
import { internals } from '@sim/testing';
import type { World, WorldConfig } from '@sim/world';
import { arena } from './combat-helpers';

export const P2_UNITS: UnitDefInput[] = [
  // cryo-immune, splits into one spark
  {
    id: 'icy',
    name: 'Icy',
    layerColor: '#ddeeff',
    speed: 1,
    size: 10,
    immunities: ['cryo'],
    visualKey: 'u-icy',
    children: [{ unit: 'spark', count: 1 }],
  },
  // energy-immune
  {
    id: 'grounded',
    name: 'Grounded',
    layerColor: '#444444',
    speed: 1,
    size: 10,
    immunities: ['energy'],
    visualKey: 'u-grounded',
  },
  // a sturdy single layer for damage accounting
  {
    id: 'tank',
    name: 'Tank',
    layerColor: '#556677',
    speed: 1,
    size: 10,
    hp: 1000,
    visualKey: 'u-tank',
  },
];

const empty = (name: string): TowerDefInput['paths'][0] => ({
  name,
  tiers: [1, 2, 3, 4].map((i) => ({
    name: `${name}${i}`,
    description: 'Test tier.',
    cost: 1,
    patch: {},
  })) as TowerDefInput['paths'][0]['tiers'],
});

export interface TowerOpts {
  range?: number;
  targets?: 'ground' | 'air' | 'both';
  camoDetection?: boolean;
  abilities?: AbilityDefInput[];
  category?: 'attack' | 'support' | 'economy';
  targetingModes?: ('first' | 'last' | 'strong' | 'close')[];
  defaultTargeting?: 'first' | 'last' | 'strong' | 'close';
  paths?: TowerDefInput['paths'];
}

/** A test tower with the given behaviors and empty upgrade paths (unless `paths`). */
export function testTower(id: string, behaviors: BehaviorDefInput[], o: TowerOpts = {}) {
  const t: TowerDefInput = {
    id,
    name: id,
    flavor: 'Test tower.',
    category: o.category ?? 'attack',
    cost: 100,
    footprint: 20,
    visualKey: `t-${id}`,
    ...(o.targetingModes ? { targetingModes: o.targetingModes } : {}),
    ...(o.defaultTargeting ? { defaultTargeting: o.defaultTargeting } : {}),
    base: {
      range: o.range ?? 200,
      targets: o.targets ?? 'both',
      camoDetection: o.camoDetection ?? false,
      behaviors,
      abilities: o.abilities ?? [],
    },
    paths: o.paths ?? [empty('A'), empty('B')],
  };
  return t;
}

/** Arena with the P2 units and the given towers (default registry: every P2-01 module). */
export function p2Arena(
  towers: TowerDefInput[],
  mutate?: (c: GameContentInput) => void,
  extra: Partial<WorldConfig> = {},
  seed = 1,
): World {
  return arena(
    (raw) => {
      raw.units!.push(...JSON.parse(JSON.stringify(P2_UNITS)));
      raw.towers!.push(...JSON.parse(JSON.stringify(towers)));
      mutate?.(raw);
    },
    extra,
    seed,
  );
}

/**
 * Put the world in the round phase WITHOUT a round definition: nothing spawns and the round
 * never ends on its own, but every round-only system (status timers, movement, cooldowns) runs.
 */
export function roundPhase(w: World): void {
  internals(w).state.phase = 'round';
}

/** Back to the build phase (timers pause). */
export function buildPhase(w: World): void {
  internals(w).state.phase = 'build';
}

/** Freeze movement for tests that only check damage: unit speed 0 via the content. */
export const unitId = (w: World, slot: number): number => w.units.id[slot] as number;
