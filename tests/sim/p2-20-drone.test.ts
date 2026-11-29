/** P2-20: Drone Bay data (PLAN §1.4). */
import { describe, expect, it } from 'vitest';
import { resolveLoadout } from '@data/patch';
import { TowerDefSchema } from '@data/schemas';
import { standardContent } from '@data/standard';
import { droneBay } from '@data/towers/drone';
import { manifestKeys } from '../../src/game/assets/manifest';
import { validateAll } from '@data/validate';
import { createWorld } from '@sim/world';
import { collect, placeAt, spawn } from './combat-helpers';
import { copy, exec } from './helpers';
import { SPOTS } from './standard-harness';

const SPOT = SPOTS[0];

const keys = new Set(manifestKeys);

function world() {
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

describe('P2-20 Drone Bay', () => {
  it('validateAll passes with the standard bundle', () => {
    expect(validateAll(copy(standardContent), { partial: true }).errors).toEqual([]);
  });

  it('matches PLAN §1.4 and §1.7', () => {
    expect(droneBay.cost).toBe(700);
    expect(droneBay.unlockLevel).toBe(5);
    expect(droneBay.base.targets).toBe('both');
    expect(droneBay.paths.slice(0, 2).map((p) => p.tiers.slice(0, 4).map((t) => t.name))).toEqual([
      ['Twin Drones', 'Homing Darts', 'Gunship', 'Spectre Swarm'],
      ['Missile Pods', 'Interceptor AI', 'Strafing Run', 'Orbital Carrier'],
    ]);
  });

  it('every legal tier combination resolves', () => {
    for (let a = 0; a <= 4; a++)
      for (let b = 0; b <= 4; b++) {
        if (a > 2 && b > 2) continue;
        expect(resolveLoadout(TowerDefSchema.parse(droneBay), [a, b]).behaviors[0]!.kind).toBe(
          'drone',
        );
      }
  });

  it('visual keys exist in the asset manifest', () => {
    const used = [
      droneBay.visualKey,
      ...droneBay.paths.flatMap((p) => p.tiers.map((t) => t.visualKey)),
      'tower-drone-head',
      'tower-drone-craft',
      'proj-drone-dart',
      'ability-strafing-run',
      'ability-orbital-strike',
    ].filter((k): k is string => !!k);
    for (const k of used) expect(keys.has(k), k).toBe(true);
  });

  it('a base Drone Bay pops flying units on Dustfall', () => {
    const w = world();
    placeAt(w, 'drone-bay', SPOT.x, SPOT.y);
    let pops = 0;
    w.events.on('layerPopped', () => pops++);
    const shots = collect(w, 'projectileFired');
    spawn(w, 'spark', 1100, ['flying']);
    for (let i = 0; i < 60 * 20 && pops === 0; i++) w.tick();
    expect(shots.length).toBeGreaterThan(0);
    expect(pops).toBeGreaterThan(0);
  });

  it('T2 path A has 2 drones, base has 1', () => {
    const w = world();
    const id = placeAt(w, 'drone-bay', SPOT.x, SPOT.y);
    w.tick();
    expect(w.drones.count).toBe(1);
    expect(exec(w, { type: 'upgradeTower', towerId: id, path: 0 }).ok).toBe(true);
    w.tick();
    expect(w.drones.count).toBe(2);
  });

  it('Strafing Run is usable at B3', () => {
    const w = world();
    const id = placeAt(w, 'drone-bay', SPOT.x, SPOT.y);
    for (let i = 0; i < 3; i++) exec(w, { type: 'upgradeTower', towerId: id, path: 1 });
    expect(exec(w, { type: 'useAbility', towerId: id, abilityId: 'strafe' }).ok).toBe(true);
  });
});
