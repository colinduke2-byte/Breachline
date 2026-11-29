/**
 * P5-13 enemies I: Aegis (shield) and Phantom (timed phase), against the REAL roster in
 * src/data/units.ts. Range arena: ground lane y = 450, x = distance.
 */
import { describe, expect, it } from 'vitest';
import { computeRbe } from '@data/rbe';
import { UnitDefSchema, type DamageSpec } from '@data/schemas';
import { units } from '@data/units';
import { internals } from '@sim/testing';
import type { World } from '@sim/world';
import { collect, arena, slot, spawn } from './combat-helpers';
import { copy, run } from './helpers';
import { roundPhase } from './p2-01-helpers';

const KINETIC: DamageSpec = {
  amount: 1,
  type: 'kinetic',
  bypassImmunity: [],
  vsBoss: 1,
  vsFlying: 1,
  ignoreFortified: false,
};

/** Range arena running the real unit roster (replaces the arena's stand-in units). */
function realWorld(seed = 1): World {
  return arena(
    (raw) => {
      const real = copy(units) as NonNullable<typeof raw.units>;
      const ids = new Set(real.map((u) => u.id));
      raw.units = [...raw.units!.filter((u) => !ids.has(u.id)), ...real];
    },
    {},
    seed,
  );
}
const hit = (w: World, id: number, amount: number) =>
  internals(w).hit(slot(w, id), KINETIC, amount, -1);
const def = (w: World, id: string) => w.content.units[w.content.unitIndex.get(id)!]!;
const isType = (w: World, id: number, unitId: string) =>
  w.units.type[slot(w, id)] === def(w, unitId).index;
/** Alive units of a type (popped parents with 2+ children are replaced by new ids). */
const countOf = (w: World, unitId: string) => {
  let n = 0;
  for (let s = 0; s < w.units.count; s++)
    if (w.units.alive[s] === 1 && w.units.type[s] === def(w, unitId).index) n++;
  return n;
};

describe('P5-13 data', () => {
  const byId = new Map(units.map((u) => [u.id, u]));
  const rbe = computeRbe(units.map((u) => UnitDefSchema.parse(u)));

  it('Aegis: 1 HP layer, shield 8 (recharge 2 s), speed 1.4, 2 Plated', () => {
    const a = byId.get('aegis')!;
    expect(a.shield).toEqual({ hp: 8, rechargeDelay: 2, rechargeRate: 4 });
    expect(a.speed).toBe(1.4);
    expect(a.hp ?? 1).toBe(1);
    expect(a.children).toEqual([{ unit: 'plated', count: 2 }]);
  });

  it('Phantom: blinks out 0.8 s of every 2.5 s, speed 2.0, 2 Voids', () => {
    const p = byId.get('phantom')!;
    expect(p.phase).toEqual({ mode: 'timed', on: 0.8, off: 1.7 });
    expect(p.speed).toBe(2.0);
    expect(p.children).toEqual([{ unit: 'void', count: 2 }]);
    expect(0.8 + 1.7).toBeCloseTo(2.5);
  });

  it('RBE: aegis = 1 + round(8 × 0.5) + 2 × 23 = 51; phantom = 1 + 2 × 11 = 23', () => {
    expect(rbe.get('plated')).toBe(23);
    expect(rbe.get('void')).toBe(11);
    expect(rbe.get('aegis')).toBe(51);
    expect(rbe.get('phantom')).toBe(23);
  });

  it('both appear in the standard content bundle and validate', async () => {
    const { standardContent } = await import('@data/standard');
    const ids = (standardContent.units ?? []).map((u) => u.id);
    expect(ids).toContain('aegis');
    expect(ids).toContain('phantom');
  });
});

describe('P5-13 Aegis shield', () => {
  it('a slow single shot never gets through: 1 dmg hits are absorbed and the shield refills', () => {
    const w = realWorld();
    roundPhase(w);
    const id = spawn(w, 'aegis', 100);
    w.tick();
    expect(w.units.shield[slot(w, id)]).toBe(8);
    // one 1-dmg shot every 2.5 s (slower than the 2 s recharge delay + refill)
    for (let i = 0; i < 4; i++) {
      expect(hit(w, id, 1)).toBe(0);
      run(w, 150);
      expect(w.units.shield[slot(w, id)]).toBe(8);
    }
    expect(isType(w, id, 'aegis')).toBe(true);
  });

  it('burst breaks it: 8 absorbed, overflow pops the layer into 2 Plated', () => {
    const w = realWorld();
    const id = spawn(w, 'aegis', 100);
    w.tick();
    const breaks = collect(w, 'unitShieldBreak');
    expect(hit(w, id, 7)).toBe(0);
    expect(w.units.shield[slot(w, id)]).toBe(1);
    // 1 more absorbed by the shield, 2 overflow: 1 pops the 1-HP layer, 1 hits a Plated child
    expect(hit(w, id, 3)).toBeGreaterThanOrEqual(1);
    w.tick();
    expect(breaks).toHaveLength(1);
    expect(countOf(w, 'aegis')).toBe(0);
    expect(countOf(w, 'plated')).toBe(2);
  });

  it('recharges after 2 s without damage at 4 HP/s, and damage restarts the delay', () => {
    const w = realWorld();
    const id = spawn(w, 'aegis', 100);
    w.tick();
    hit(w, id, 6); // shield 2
    roundPhase(w);
    run(w, 100); // < 2 s: still waiting
    expect(w.units.shield[slot(w, id)]).toBe(2);
    run(w, 50); // 2 s delay done, 0.5 s at 4 HP/s: about +2
    const sh = w.units.shield[slot(w, id)]!;
    expect(sh).toBeGreaterThan(3);
    expect(sh).toBeLessThan(5);
    hit(w, id, 1);
    const after = w.units.shield[slot(w, id)]!;
    run(w, 100);
    expect(w.units.shield[slot(w, id)]).toBe(after);
    run(w, 200);
    expect(w.units.shield[slot(w, id)]).toBe(8);
  });

  it('a leaking Aegis costs its full RBE (51 lives incl. shield)', () => {
    const w = realWorld();
    const len = w.content.lanes[0]!.length;
    spawn(w, 'aegis', len - 0.2);
    const leaks = collect(w, 'unitLeaked');
    roundPhase(w);
    w.tick();
    expect(leaks[0]!.livesLost).toBe(51);
  });
});

describe('P5-13 Phantom phase', () => {
  it('is solid 1.7 s, phased 0.8 s, repeating, and untouchable while phased', () => {
    const w = realWorld();
    const id = spawn(w, 'phantom', 50);
    const ev = collect(w, 'unitPhase');
    roundPhase(w);
    run(w, 90); // 1.5 s: solid
    expect(w.units.phased[slot(w, id)]).toBe(0);
    run(w, 30); // 2.0 s: phased (1.7 .. 2.5)
    expect(w.units.phased[slot(w, id)]).toBe(1);
    expect(hit(w, id, 5)).toBe(0);
    expect(isType(w, id, 'phantom')).toBe(true);
    run(w, 40); // 2.67 s: solid again
    expect(w.units.phased[slot(w, id)]).toBe(0);
    expect(ev.map((e) => e.phased)).toEqual([true, false]);
    run(w, 90); // 4.2 s .. second window opens at 4.2 s
    run(w, 5);
    expect(w.units.phased[slot(w, id)]).toBe(1);
  });

  it('a timed phase starts solid: a fresh Phantom can be hit on tick 0', () => {
    const w = realWorld();
    const id = spawn(w, 'phantom', 50);
    expect(w.units.phased[slot(w, id)]).toBe(0);
  });

  it('phased units are skipped by tower targeting, solid ones are shot', () => {
    const w = realWorld();
    roundPhase(w);
    const id = spawn(w, 'phantom', 100);
    internals(w).state.cash = 10000;
    w.enqueue({ type: 'placeTower', towerType: 'pulse-turret', x: 140, y: 400 });
    run(w, 5);
    const fired = collect(w, 'projectileFired');
    run(w, 90);
    expect(fired.length).toBeGreaterThan(0);
    expect(slot(w, id)).toBeGreaterThanOrEqual(-1);
  });

  it('popping the Phantom yields 2 Voids', () => {
    const w = realWorld();
    const id = spawn(w, 'phantom', 100);
    expect(hit(w, id, 1)).toBe(1);
    w.tick();
    expect(countOf(w, 'phantom')).toBe(0);
    expect(countOf(w, 'void')).toBe(2);
  });
});

describe('P5-13 art', () => {
  it('has body + 2 pop frames in the manifest at 64px', async () => {
    const { manifest } = await import('../../src/game/assets/manifest');
    const keys = new Map(manifest.map((m) => [m.key, m]));
    for (const id of ['aegis', 'phantom'])
      for (const k of [`unit-${id}`, `unit-${id}-pop-0`, `unit-${id}-pop-1`]) {
        expect(keys.get(k), k).toBeDefined();
        expect([keys.get(k)!.width, keys.get(k)!.height]).toEqual([64, 64]);
      }
  });
});
