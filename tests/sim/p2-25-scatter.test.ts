/** P2-25: Scatter Node data (PLAN §1.3, §1.4, §1.7). */
import { describe, expect, it } from 'vitest';
import { resolveLoadout } from '@data/patch';
import { TowerDefSchema } from '@data/schemas';
import { standardContent } from '@data/standard';
import { scatterNode } from '@data/towers/scatter';
import { validateAll } from '@data/validate';
import { STATUS_BURN } from '@sim/status';
import { createWorld, type World } from '@sim/world';
import { manifestKeys } from '../../src/game/assets/manifest';
import { collect, placeAt, spawn } from './combat-helpers';
import { copy, exec } from './helpers';
import { SPOTS } from './standard-harness';

const SPOT = SPOTS[0];
const keys = new Set(manifestKeys);
const DIST = 1000; // path distance inside the base range of SPOT on Dustfall

function world(): World {
  const r = validateAll(copy(standardContent), { partial: true });
  expect(r.errors).toEqual([]);
  return createWorld(
    {
      content: r.content!,
      mapId: 'dustfall-mine',
      difficultyId: 'medium',
      rules: { infiniteCash: true },
    },
    7,
  );
}

function tower(path: [number, number]): { w: World; id: number } {
  const w = world();
  const id = placeAt(w, 'scatter-node', SPOT.x, SPOT.y);
  for (let i = 0; i < path[0]; i++)
    expect(exec(w, { type: 'upgradeTower', towerId: id, path: 0 }).ok).toBe(true);
  for (let i = 0; i < path[1]; i++)
    expect(exec(w, { type: 'upgradeTower', towerId: id, path: 1 }).ok).toBe(true);
  return { w, id };
}

function popsAgainst(
  unit: string,
  path: [number, number],
  mods: 'flying'[] = [],
  ticks = 60 * 6,
): number {
  const { w } = tower(path);
  let pops = 0;
  w.events.on('layerPopped', () => pops++);
  spawn(w, unit, DIST, mods);
  for (let i = 0; i < ticks; i++) w.tick();
  return pops;
}

describe('P2-25 Scatter Node', () => {
  it('validateAll passes with the standard bundle', () => {
    expect(validateAll(copy(standardContent), { partial: true }).errors).toEqual([]);
  });

  it('matches PLAN §1.4 and §1.7', () => {
    expect(scatterNode.cost).toBe(300);
    expect(scatterNode.unlockLevel).toBe(1);
    expect(scatterNode.base.targets).toBe('ground');
    // P6-11: the original 2 paths x 4 tiers (T5 and path C are covered by p6-11-paths.test.ts)
    expect(
      scatterNode.paths.slice(0, 2).map((p) => p.tiers.slice(0, 4).map((t) => t.name)),
    ).toEqual([
      ['Fast Cycle', 'Wide Burst', 'Plasma Ring', 'Supernova Ring'],
      ['Long Shards', 'Incendiary', 'Blade Disc', 'Maelstrom'],
    ]);
  });

  it('every legal tier combination resolves', () => {
    for (let a = 0; a <= 4; a++)
      for (let b = 0; b <= 4; b++) {
        if (a > 2 && b > 2) continue;
        const l = resolveLoadout(TowerDefSchema.parse(scatterNode), [a, b]);
        expect(l.behaviors[0]!.kind).toBe('projectile');
      }
  });

  it('visual keys exist in the asset manifest', () => {
    const used = [
      scatterNode.visualKey,
      ...scatterNode.paths.flatMap((p) => p.tiers.map((t) => t.visualKey)),
      'tower-scatter-head',
      'proj-scatter',
      'ability-maelstrom',
    ].filter((k): k is string => !!k);
    for (const k of used) expect(keys.has(k), k).toBe(true);
  });

  it('a base Scatter Node fires a ring of 8 and pops units on Dustfall', () => {
    const { w } = tower([0, 0]);
    let pops = 0;
    w.events.on('layerPopped', () => pops++);
    const shots = collect(w, 'projectileFired');
    spawn(w, 'spark', DIST);
    for (let i = 0; i < 60 * 20 && pops === 0; i++) w.tick();
    expect(pops).toBeGreaterThan(0);
    expect(shots.length % 8).toBe(0);
    expect(shots.length).toBeGreaterThanOrEqual(8);
  });

  it('is ground-only: never fires at flying units (PLAN §1.3)', () => {
    const { w } = tower([0, 0]);
    const shots = collect(w, 'projectileFired');
    spawn(w, 'spark', DIST, ['flying']);
    for (let i = 0; i < 60 * 5; i++) w.tick();
    expect(shots.length).toBe(0);
    expect(popsAgainst('spark', [0, 0], ['flying'])).toBe(0);
  });

  it('base kinetic cannot pop Plated, Plasma Ring (energy) can', () => {
    expect(popsAgainst('plated', [0, 0])).toBe(0);
    expect(popsAgainst('plated', [3, 0])).toBeGreaterThan(0);
  });

  it('Supernova Ring (A4) fires a much bigger ring', () => {
    const { w } = tower([4, 0]);
    const shots = collect(w, 'projectileFired');
    spawn(w, 'spark', DIST);
    for (let i = 0; i < 60 * 3 && shots.length === 0; i++) w.tick();
    expect(shots.length).toBe(20);
  });

  it('Incendiary (B2) sets hit units on fire', () => {
    const { w } = tower([0, 2]);
    const id = spawn(w, 'hybrid', DIST); // tough enough to survive until the burn is read
    let burning = false;
    for (let i = 0; i < 60 * 6 && !burning; i++) {
      w.tick();
      const s = w.units.indexOf(id);
      burning = s >= 0 && (w.statusMask[s]! & STATUS_BURN) !== 0;
    }
    expect(burning).toBe(true);
  });

  it('Maelstrom (B4) ability adds a blade storm that expires', () => {
    const { w, id } = tower([0, 4]);
    const shots = collect(w, 'projectileFired');
    const storm = () => shots.filter((s) => s.behaviorId === 'storm').length;
    // keep a fresh target in range so the storm always has something to shoot at
    const run = (ticks: number) => {
      for (let i = 0; i < ticks; i++) {
        if (i % 30 === 0) spawn(w, 'hybrid', DIST);
        w.tick();
      }
    };
    // match timers (ability durations) only run in the round phase
    w.enqueue({ type: 'startRound' });
    run(60);
    expect(w.state.phase).toBe('round');
    expect(storm()).toBe(0);
    expect(exec(w, { type: 'useAbility', towerId: id, abilityId: 'maelstrom' }).ok).toBe(true);
    run(60 * 3);
    expect(storm()).toBeGreaterThanOrEqual(16);
    run(60 * 8); // well past the 8 s duration
    const after = storm();
    run(60 * 3);
    expect(storm()).toBe(after);
    expect(exec(w, { type: 'useAbility', towerId: id, abilityId: 'maelstrom' }).ok).toBe(false);
  });
});
