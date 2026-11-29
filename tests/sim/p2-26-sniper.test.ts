/** P2-26: Rail Sniper data (PLAN §1.3, §1.4, §1.7). */
import { describe, expect, it } from 'vitest';
import { resolveLoadout } from '@data/patch';
import { TowerDefSchema } from '@data/schemas';
import { standardContent } from '@data/standard';
import { railSniper } from '@data/towers/sniper';
import { validateAll } from '@data/validate';
import { createWorld, type World } from '@sim/world';
import { manifestKeys } from '../../src/game/assets/manifest';
import { collect, placeAt, spawn } from './combat-helpers';
import { copy, exec } from './helpers';
import { SPOTS } from './standard-harness';

const keys = new Set(manifestKeys);
const SPOT = SPOTS[0];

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

function sniper(
  w: World,
  tiers: [number, number] = [0, 0],
  at: { x: number; y: number } = SPOT,
): number {
  const id = placeAt(w, 'rail-sniper', at.x, at.y);
  for (const p of [0, 1] as const)
    for (let i = 0; i < tiers[p]!; i++)
      expect(exec(w, { type: 'upgradeTower', towerId: id, path: p }).ok).toBe(true);
  return id;
}

/** Pops of `type` after ticking up to `ticks`. */
function popsOf(w: World, type: string, ticks: number): number {
  let n = 0;
  w.events.on('layerPopped', (e) => {
    if (e.unitType === type) n++;
  });
  for (let i = 0; i < ticks; i++) w.tick();
  return n;
}

const hpOf = (w: World, id: number): number => w.units.hp[w.units.indexOf(id)]!;

describe('P2-26 Rail Sniper', () => {
  it('validateAll passes with the standard bundle', () => {
    expect(validateAll(copy(standardContent), { partial: true }).errors).toEqual([]);
  });

  it('matches PLAN §1.4 and §1.7', () => {
    expect(railSniper.cost).toBe(350);
    expect(railSniper.unlockLevel).toBe(1);
    expect(railSniper.base.targets).toBe('both');
    expect(railSniper.base.behaviors?.[0]).toMatchObject({
      kind: 'chain',
      jumps: 0,
      jumpRadius: 0,
    });
    // P6-11: the original 2 paths x 4 tiers (T5 and path C are covered by p6-11-paths.test.ts)
    expect(railSniper.paths.slice(0, 2).map((p) => p.tiers.slice(0, 4).map((t) => t.name))).toEqual(
      [
        ['Full Metal', 'Thermal Scope', 'Penetrator', 'Deadeye'],
        ['Quick Bolt', 'Burst Fire', 'Supply Drop', 'Overwatch'],
      ],
    );
  });

  it('every legal tier combination resolves', () => {
    const def = TowerDefSchema.parse(railSniper);
    for (let a = 0; a <= 4; a++)
      for (let b = 0; b <= 4; b++) {
        if (a > 2 && b > 2) continue;
        expect(resolveLoadout(def, [a, b]).behaviors[0]!.kind).toBe('chain');
      }
  });

  it('visual keys exist in the asset manifest', () => {
    const used = [
      railSniper.visualKey,
      ...railSniper.paths.flatMap((p) => p.tiers.map((t) => t.visualKey)),
      'tower-sniper-head',
      'proj-sniper',
      'ability-supply-drop',
    ].filter((k): k is string => !!k);
    for (const k of used) expect(keys.has(k), k).toBe(true);
  });

  it('a base Rail Sniper pops units on Dustfall', () => {
    const w = world();
    sniper(w);
    spawn(w, 'spark', 1100);
    expect(popsOf(w, 'spark', 60 * 20)).toBeGreaterThan(0);
  });

  it('is a hitscan with effectively infinite range: it hits the farthest unit chosen', () => {
    const w = world();
    const id = sniper(w, [0, 0], { x: 300, y: 495 });
    exec(w, { type: 'setTargeting', towerId: id, mode: 'first' });
    const far = spawn(w, 'spark', 3000);
    const fx = collect(w, 'towerFx');
    for (let i = 0; i < 60 * 3; i++) w.tick();
    expect(fx.some((e) => e.unitId === far)).toBe(true);
  });

  it('hits flying units too (targets both)', () => {
    const w = world();
    sniper(w);
    spawn(w, 'spark', 1100, ['flying']);
    expect(popsOf(w, 'spark', 60 * 20)).toBeGreaterThan(0);
  });

  describe('hard counters (PLAN §1.3)', () => {
    it('base cannot hurt Plated; A1 Full Metal can', () => {
      const base = world();
      sniper(base);
      spawn(base, 'plated', 1100);
      expect(popsOf(base, 'plated', 60 * 15)).toBe(0);

      const a1 = world();
      sniper(a1, [1, 0]);
      spawn(a1, 'plated', 1100);
      expect(popsOf(a1, 'plated', 60 * 15)).toBeGreaterThan(0);
    });

    it('base cannot see camo; A2 Thermal Scope can', () => {
      const base = world();
      sniper(base);
      spawn(base, 'spark', 1100, ['camo']);
      expect(popsOf(base, 'spark', 60 * 15)).toBe(0);

      const a2 = world();
      sniper(a2, [2, 0]);
      spawn(a2, 'spark', 1100, ['camo']);
      expect(popsOf(a2, 'spark', 60 * 15)).toBeGreaterThan(0);
    });
  });

  it('A4 Deadeye does double damage to bosses (and A3 does not)', () => {
    const dmg = (a: number): number => {
      const w = world();
      sniper(w, [a, 0]);
      const boss = spawn(w, 'carrier', 1100);
      const before = hpOf(w, boss);
      const fx = collect(w, 'towerFx');
      for (let i = 0; i < 60 * 8 && fx.length === 0; i++) w.tick();
      expect(fx.length).toBeGreaterThan(0);
      return before - hpOf(w, boss);
    };
    expect(dmg(3)).toBe(7);
    expect(dmg(4)).toBe(36);
  });

  it('B2 Burst Fire is a real volley: N shots inside one interval', () => {
    const def = TowerDefSchema.parse(railSniper);
    const beh = resolveLoadout(def, [0, 2]).behaviors[0] as {
      interval: number;
      volley?: { shots: number; spacing: number };
    };
    expect(beh.volley).toEqual({ shots: 2, spacing: 0.15 });
    expect((beh.volley!.shots - 1) * beh.volley!.spacing).toBeLessThan(beh.interval);

    const w = world();
    const id = sniper(w, [0, 2]);
    const boss = spawn(w, 'titan', 1100);
    const fx = collect(w, 'towerFx');
    const ticks: number[] = [];
    w.events.on('towerFx', (e) => {
      if (e.towerId === id) ticks.push(w.state.tick);
    });
    for (let i = 0; i < 60 * 1.3 * 1.2; i++) w.tick();
    expect(fx.length).toBeGreaterThanOrEqual(2);
    expect(fx.slice(0, 2).every((e) => e.unitId === boss)).toBe(true);
    expect(ticks[1]! - ticks[0]!).toBeLessThan(beh.interval * 60);
    // the base tower fires once per interval, so Burst Fire doubles the shots in the same time
    const base = world();
    const bid = sniper(base, [0, 0]);
    spawn(base, 'titan', 1100);
    let n = 0;
    base.events.on('towerFx', (e) => {
      if (e.towerId === bid) n++;
    });
    for (let i = 0; i < 60 * 1.3; i++) base.tick();
    expect(n).toBe(1);
  });

  it('B3 Supply Drop grants cash', () => {
    const w = world();
    const id = sniper(w, [0, 3]);
    const before = w.state.cash;
    expect(exec(w, { type: 'useAbility', towerId: id, abilityId: 'supply-drop' }).ok).toBe(true);
    expect(w.state.cash).toBe(before + 400);
  });

  it('B4 Overwatch speeds up every Rail Sniper on the map', () => {
    const shots = (withOverwatch: boolean): number => {
      const w = world();
      const plain = sniper(w, [0, 0], SPOTS[1]);
      if (withOverwatch) sniper(w, [0, 4], SPOTS[2]);
      spawn(w, 'titan', 1100);
      let n = 0;
      w.events.on('towerFx', (e) => {
        if (e.towerId === plain) n++;
      });
      for (let i = 0; i < 60 * 30; i++) w.tick();
      return n;
    };
    expect(shots(true)).toBeGreaterThan(shots(false));
  });
});
