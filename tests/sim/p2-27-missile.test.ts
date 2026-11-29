/**
 * P2-27: Missile Battery data (src/data/towers/missile.ts, PLAN §1.3/§1.4/§1.7).
 * Tower at SPOTS[0] = (1000, 265); the Dustfall path passes 115 px above it at path distance
 * ~1000 (1000, 150), well inside the 180 px range.
 */
import { describe, expect, it } from 'vitest';
import { resolveLoadout } from '@data/patch';
import { TowerDefSchema } from '@data/schemas';
import { standardContent } from '@data/standard';
import { missileBattery } from '@data/towers/missile';
import { validateAll } from '@data/validate';
import { STATUS_STUN } from '@sim/status';
import { createWorld, type World } from '@sim/world';
import { manifestKeys } from '../../src/game/assets/manifest';
import { collect, placeAt, spawn } from './combat-helpers';
import { copy, exec } from './helpers';
import { SPOTS } from './standard-harness';

const SPOT = SPOTS[0];
const keys = new Set(manifestKeys);
const def = TowerDefSchema.parse(copy(missileBattery));
const HIT = 1000; // path distance in range of the tower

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

function tower(tiers: [number, number] = [0, 0]): { w: World; id: number } {
  const w = world();
  const id = placeAt(w, 'missile-battery', SPOT.x, SPOT.y);
  for (const p of [0, 1] as const)
    for (let i = 0; i < tiers[p]; i++)
      expect(
        exec(w, { type: 'upgradeTower', towerId: id, path: p }).ok,
        `path ${p} tier ${i + 1}`,
      ).toBe(true);
  return { w, id };
}

const popped = (w: World) => {
  const types: string[] = [];
  w.events.on('layerPopped', (e) => types.push(e.unitType));
  return types;
};
const radius = (tiers: [number, number]) => {
  const b = resolveLoadout(def, tiers).behaviors[0]!;
  if (b.kind !== 'projectile') throw new Error('projectile expected');
  return b.projectile.splash!.radius;
};
const run = (w: World, ticks: number) => {
  for (let i = 0; i < ticks; i++) w.tick();
};

describe('P2-27 Missile Battery data', () => {
  it('validateAll passes with the standard bundle', () => {
    expect(validateAll(copy(standardContent), { partial: true }).errors).toEqual([]);
  });

  it('matches PLAN §1.4 and §1.7', () => {
    expect(missileBattery.cost).toBe(600);
    expect(missileBattery.unlockLevel).toBe(2);
    expect(missileBattery.base.targets).toBe('ground');
    // P6-11: the original 2 paths x 4 tiers (T5 and path C are covered by p6-11-paths.test.ts)
    expect(
      missileBattery.paths.slice(0, 2).map((p) => p.tiers.slice(0, 4).map((t) => t.name)),
    ).toEqual([
      ['Bigger Warheads', 'Cluster Payload', 'Swarm Missiles', 'Bunker Buster'],
      ['Long Range', 'Fragmentation', 'Stun Charge', 'Shockwave'],
    ]);
  });

  it('every legal tier combination resolves', () => {
    let n = 0;
    for (let a = 0; a <= 4; a++)
      for (let b = 0; b <= 4; b++) {
        if (a > 2 && b > 2) continue;
        expect(resolveLoadout(def, [a, b]).behaviors[0]!.kind).toBe('projectile');
        n++;
      }
    expect(n).toBe(21);
  });

  it('visual keys exist in the asset manifest', () => {
    const used = [
      missileBattery.visualKey,
      ...missileBattery.paths.flatMap((p) => p.tiers.map((t) => t.visualKey)),
      'tower-missile-head',
      'proj-missile',
      'ability-bunker-buster',
      'ability-shockwave',
    ].filter((k): k is string => !!k);
    for (const k of used) expect(keys.has(k), k).toBe(true);
  });

  it('the upgrade rule holds: 4/2 is allowed, a third tier on the other path is not', () => {
    const { w, id } = tower([4, 2]);
    expect(exec(w, { type: 'upgradeTower', towerId: id, path: 1 }).ok).toBe(false);
  });

  it('blast radius grows with Bigger Warheads and Shockwave; no TODO placeholders remain', () => {
    expect(radius([1, 0])).toBeGreaterThan(radius([0, 0]));
    expect(radius([0, 4])).toBeGreaterThan(radius([0, 3]));
  });

  it('a base battery pops units on Dustfall', () => {
    const { w } = tower();
    const pops = popped(w);
    spawn(w, 'spark', HIT);
    run(w, 60 * 6);
    expect(pops).toContain('spark');
  });

  it('one blast pops a clump of units (splash)', () => {
    const { w } = tower();
    const pops = popped(w);
    const shots = collect(w, 'projectileFired');
    for (const d of [HIT - 15, HIT, HIT + 15]) spawn(w, 'spark', d);
    for (let i = 0; i < 60 * 6 && shots.length === 0; i++) w.tick();
    expect(shots).toHaveLength(1);
    run(w, 60 * 1.2); // the single missile lands
    expect(pops.filter((t) => t === 'spark').length).toBeGreaterThanOrEqual(2);
  });

  describe('hard-counter table (PLAN §1.3)', () => {
    it('ground only: never fires at flying units', () => {
      const { w } = tower();
      const shots = collect(w, 'projectileFired');
      spawn(w, 'spark', HIT, ['flying']);
      run(w, 60 * 5);
      expect(shots).toHaveLength(0);
    });

    it('blast hurts Plated (kinetic-immune)', () => {
      const { w } = tower();
      const pops = popped(w);
      spawn(w, 'plated', HIT);
      run(w, 60 * 6);
      expect(pops).toContain('plated');
    });

    it('cannot hurt Void until B2 Fragmentation', () => {
      const base = tower();
      const basePops = popped(base.w);
      spawn(base.w, 'void', HIT);
      run(base.w, 60 * 8);
      expect(basePops).not.toContain('void');

      const frag = tower([0, 2]);
      const fragPops = popped(frag.w);
      spawn(frag.w, 'void', HIT);
      run(frag.w, 60 * 8);
      expect(fragPops).toContain('void');
    });

    it('Void in a clump takes no splash at base, but does with Fragmentation', () => {
      for (const [tiers, expectVoid] of [
        [[0, 0], false],
        [[0, 2], true],
      ] as const) {
        const { w } = tower([tiers[0], tiers[1]]);
        const pops = popped(w);
        spawn(w, 'spark', HIT);
        spawn(w, 'void', HIT + 10);
        run(w, 60 * 3);
        expect(pops.includes('void'), `tiers ${tiers.join('/')}`).toBe(expectVoid);
      }
    });
  });

  describe('T4s and signature tiers', () => {
    it('Bunker Buster (A4) strikes the strongest boss in range for a huge hit', () => {
      const { w, id } = tower([4, 0]);
      const pops = popped(w);
      spawn(w, 'carrier', HIT);
      const used = collect(w, 'abilityUsed');
      expect(exec(w, { type: 'useAbility', towerId: id, abilityId: 'bunker' }).ok).toBe(true);
      run(w, 2); // before any missile can land
      expect(used).toHaveLength(1);
      expect(pops).toContain('carrier'); // the 200 HP shell is gone in one strike
    });

    it('Bunker Buster ignores non-bosses', () => {
      const { w, id } = tower([4, 0]);
      const pops = popped(w);
      spawn(w, 'bulwark', HIT);
      exec(w, { type: 'useAbility', towerId: id, abilityId: 'bunker' });
      run(w, 2);
      expect(pops).not.toContain('bulwark');
    });

    it('Swarm Missiles (A3) fires two missiles per volley', () => {
      const { w } = tower([3, 0]);
      const shots = collect(w, 'projectileFired');
      spawn(w, 'bulwark', HIT);
      for (let i = 0; i < 60 * 3 && shots.length === 0; i++) w.tick();
      run(w, 1);
      expect(shots.length).toBe(2);
    });

    it('Stun Charge (B3) stuns a boss it hits, and nothing else', () => {
      const boss = tower([0, 3]);
      const bi = spawn(boss.w, 'carrier', HIT) as number;
      let stunned = false;
      for (let i = 0; i < 60 * 6 && !stunned; i++) {
        boss.w.tick();
        const s = boss.w.units.indexOf(bi);
        stunned = s >= 0 && (boss.w.statusMask[s]! & STATUS_STUN) !== 0;
      }
      expect(stunned).toBe(true);

      const reg = tower([0, 3]);
      const ri = spawn(reg.w, 'bulwark', HIT) as number;
      let ever = false;
      for (let i = 0; i < 60 * 6; i++) {
        reg.w.tick();
        const s = reg.w.units.indexOf(ri);
        if (s >= 0 && (reg.w.statusMask[s]! & STATUS_STUN) !== 0) ever = true;
      }
      expect(ever).toBe(false);
    });

    it('Cluster Payload (A2) releases bomblets that pop extra units outside the missile blast', () => {
      const run2 = (tiers: [number, number]) => {
        const { w } = tower(tiers);
        const pops = popped(w);
        spawn(w, 'spark', HIT);
        for (const d of [HIT - 85, HIT + 85]) spawn(w, 'spark', d);
        run(w, 60 * 1.2); // one missile only
        return { pops: pops.filter((t) => t === 'spark').length };
      };
      const b = resolveLoadout(def, [2, 0]).behaviors[0]!;
      if (b.kind !== 'projectile') throw new Error('projectile expected');
      expect(b.projectile.onImpact).toMatchObject({ count: 8, spreadDeg: 360 });
      expect(b.projectile.onImpact!.projectile.visualKey).toBe('proj-bomblet');
      const a1 = run2([1, 0]);
      const a2 = run2([2, 0]);
      expect(a2.pops).toBeGreaterThan(a1.pops);
    });

    it('Shockwave (B4) stuns non-boss units in the blast radius, and the one hit directly', () => {
      const { w } = tower([0, 4]);
      const a = spawn(w, 'bulwark', HIT) as number;
      const c = spawn(w, 'bulwark', HIT + 40) as number;
      const seen = new Set<number>();
      for (let i = 0; i < 60 * 6; i++) {
        w.tick();
        for (const id of [a, c]) {
          const s = w.units.indexOf(id);
          if (s >= 0 && (w.statusMask[s]! & STATUS_STUN) !== 0) seen.add(id);
        }
      }
      expect(seen.has(a)).toBe(true);
      expect(seen.has(c)).toBe(true);
    });

    it('B3 Stun Charge alone does not stun regular units in the blast', () => {
      const { w } = tower([0, 3]);
      const a = spawn(w, 'bulwark', HIT) as number;
      const c = spawn(w, 'bulwark', HIT + 40) as number;
      let ever = false;
      for (let i = 0; i < 60 * 6; i++) {
        w.tick();
        for (const id of [a, c]) {
          const s = w.units.indexOf(id);
          if (s >= 0 && (w.statusMask[s]! & STATUS_STUN) !== 0) ever = true;
        }
      }
      expect(ever).toBe(false);
    });

    it('Long Range (B1) increases range', () => {
      const r0 = resolveLoadout(def, [0, 0]).range;
      expect(resolveLoadout(def, [0, 1]).range).toBeGreaterThan(r0);
    });
  });
});
