/**
 * Damage pipeline (P1-01 deliverable 5): immunities + bypass, vsBoss / vsFlying, fortified,
 * overkill carried into EVERY child, in-place pops, extra-child spread, events, pop cash and
 * pop credit.
 */
import { describe, expect, it } from 'vitest';
import { DamageSpecSchema, type DamageSpecInput } from '@data/schemas';
import { internals } from '@sim/testing';
import { MOD_CAMO, MOD_FLYING, MOD_FORTIFIED } from '@sim/masks';
import { arena, collect, placeAt, slot, spawn } from './combat-helpers';

const dmg = (d: Partial<DamageSpecInput> = {}) =>
  DamageSpecSchema.parse({ amount: 1, type: 'kinetic', ...d });
/** An arena with no towers; hits are applied directly through the pipeline. */
const bare = () => arena();
const hit = (w: ReturnType<typeof arena>, id: number, amount: number, d = dmg(), towerId = -1) => {
  const n = internals(w).hit(slot(w, id), d, amount, towerId);
  w.tick(); // flush events, compact
  return n;
};

describe('overkill', () => {
  it('one hit pops several layers when damage > layer HP (striker → drone → spark → gone)', () => {
    const w = bare();
    const id = spawn(w, 'striker', 100);
    const pops = collect(w, 'layerPopped');
    const removed = collect(w, 'unitRemoved');
    expect(hit(w, id, 3)).toBe(3);
    expect(pops.map((e) => [e.unitType, e.childType])).toEqual([
      ['striker', 'drone'],
      ['drone', 'spark'],
      ['spark', ''],
    ]);
    expect(removed).toEqual([expect.objectContaining({ unitId: id, reason: 'destroyed' })]);
    expect(w.units.count).toBe(0);
  });

  it('partial overkill: the unit keeps its id and index, its type becomes the child', () => {
    const w = bare();
    const id = spawn(w, 'striker', 100);
    expect(hit(w, id, 2)).toBe(2);
    expect(w.units.count).toBe(1);
    expect(w.units.id[0]).toBe(id);
    expect(w.content.units[w.units.type[0]!]!.def.id).toBe('spark');
  });

  it('overkill carries into EVERY child (pair → 2 sparks, all popped by one 2-damage hit)', () => {
    const w = bare();
    const id = spawn(w, 'pair', 100);
    const spawned = collect(w, 'unitSpawned');
    expect(hit(w, id, 2)).toBe(3);
    expect(spawned.filter((e) => e.parentId === id)).toEqual([
      expect.objectContaining({ parentId: id, unitType: 'spark' }),
    ]);
    expect(w.units.count).toBe(0);
  });

  it('without overkill both children survive: the first in place, the extra appended', () => {
    const w = bare();
    const id = spawn(w, 'pair', 100);
    expect(hit(w, id, 1)).toBe(1);
    expect(w.units.count).toBe(2);
    expect(w.units.id[0]).toBe(id);
    expect(w.units.id[1]).toBeGreaterThan(id);
    expect([w.units.distance[0], w.units.distance[1]]).toEqual([
      100,
      100 - w.content.rules.childSpread,
    ]);
  });

  it('extra children spread deterministically within ±childSpread, alternating behind/ahead', () => {
    const w = bare();
    const id = spawn(w, 'quad', 100);
    hit(w, id, 1);
    const s = w.content.rules.childSpread;
    expect(Array.from({ length: 4 }, (_, i) => w.units.distance[i])).toEqual([
      100,
      100 - s / 2,
      100 + s / 2,
      100 - s,
    ]);
  });

  it('an immune child stops the overkill (kinetic through cage → plated)', () => {
    const w = bare();
    const id = spawn(w, 'cage', 100);
    expect(hit(w, id, 5)).toBe(1);
    expect(w.content.units[w.units.type[0]!]!.def.id).toBe('plated');
    expect(w.units.hp[0]).toBe(1);
  });

  it('bypassImmunity lets the hit through every layer', () => {
    const w = bare();
    const id = spawn(w, 'cage', 100);
    expect(hit(w, id, 5, dmg({ bypassImmunity: ['kinetic'] }))).toBe(4); // cage, plated, 2 sparks
    expect(w.units.count).toBe(0);
  });

  it('an immune top layer takes nothing and emits nothing', () => {
    const w = bare();
    const id = spawn(w, 'plated', 100);
    const pops = collect(w, 'layerPopped');
    expect(hit(w, id, 5)).toBe(0);
    expect(pops).toEqual([]);
    expect(w.units.hp[0]).toBe(1);
  });

  it('multi-HP layers: damage below HP just reduces it; layerPopped once per layer', () => {
    const w = bare();
    const id = spawn(w, 'shell', 100);
    const pops = collect(w, 'layerPopped');
    expect(hit(w, id, 2)).toBe(0);
    expect(w.units.hp[0]).toBe(1);
    expect(hit(w, id, 1.5)).toBe(1); // shell (1 hp left) pops; 0.5 into the spark is not enough
    expect(pops.map((e) => e.unitType)).toEqual(['shell']);
    expect(w.units.hp[0]).toBe(0.5);
  });
});

describe('multipliers', () => {
  it('vsBoss scales damage on boss layers; leftover is converted back to raw for children', () => {
    const w = bare();
    const id = spawn(w, 'boss', 100);
    const boss = collect(w, 'bossDamaged');
    expect(hit(w, id, 1, dmg({ vsBoss: 2 }))).toBe(0);
    expect(boss).toEqual([
      { type: 'bossDamaged', unitId: id, hp: 2, maxHp: 4, unitType: 'boss', belowHp: 0 },
    ]);
    // 3 raw × 2 = 6 vs 2 hp left: pops, leftover 4 effective = 2 raw → each drone takes 2 raw
    expect(hit(w, id, 3, dmg({ vsBoss: 2 }))).toBe(5); // boss + 2 drones + 2 sparks
    expect(boss.at(-1)).toMatchObject({ unitId: id, hp: 0 });
    expect(w.units.count).toBe(0);
  });

  it('vsBoss 0: cannot hurt bosses at all', () => {
    const w = bare();
    const id = spawn(w, 'boss', 100);
    expect(hit(w, id, 100, dmg({ vsBoss: 0 }))).toBe(0);
    expect(w.units.hp[0]).toBe(4);
  });

  it('vsFlying scales damage on flying units', () => {
    const w = bare();
    const id = spawn(w, 'striker', 100, ['flying']);
    expect(hit(w, id, 1, dmg({ vsFlying: 3 }))).toBe(3);
  });

  it('fortified doubles layer HP; ignoreFortified hits it as if unfortified', () => {
    const w = bare();
    const a = spawn(w, 'shell', 100, ['fortified']);
    const b = spawn(w, 'shell', 200, ['fortified']);
    expect(w.units.hp[0]).toBe(6);
    expect(hit(w, a, 3)).toBe(0);
    expect(hit(w, b, 3, dmg({ ignoreFortified: true }))).toBe(1);
  });
});

describe('children inherit modifiers and HP rules', () => {
  it('camo/flying are inherited, fortified is not; rules.unitHpMul applies to children', () => {
    const w = arena(undefined, { rules: { infiniteCash: true, unitHpMul: 2 } });
    const id = spawn(w, 'shell', 100, ['camo', 'flying', 'fortified']);
    expect(w.units.hp[0]).toBe(12); // 3 × 2 fortified × 2 rules
    hit(w, id, 12);
    expect(w.units.mods[0]).toBe(MOD_CAMO | MOD_FLYING);
    expect(w.units.mods[0]! & MOD_FORTIFIED).toBe(0);
    expect([w.units.hp[0], w.units.maxHp[0]]).toEqual([2, 2]);
  });
});

describe('cash, credit and events', () => {
  it('pop cash is paid per layer and aggregated into one cashChanged per tick', () => {
    const w = bare();
    const cash0 = w.state.cash;
    const a = spawn(w, 'striker', 100);
    const b = spawn(w, 'pair', 300);
    const cash = collect(w, 'cashChanged');
    const pops = collect(w, 'layerPopped');
    internals(w).hit(slot(w, a), dmg(), 3, -1);
    internals(w).hit(slot(w, b), dmg(), 2, -1);
    w.tick();
    expect(pops.map((e) => e.cash)).toEqual([1, 1, 1, 1, 1, 1]);
    expect(cash).toEqual([
      { type: 'cashChanged', cash: cash0 + 6, delta: 6, reason: 'pop', towerId: -1 },
    ]);
  });

  it('pops are credited to the tower and named on layerPopped', () => {
    const w = bare();
    const t = placeAt(w, 'pulse-turret', 100, 380);
    const pops = collect(w, 'layerPopped');
    spawn(w, 'striker', 100);
    for (let i = 0; i < 150; i++) w.tick(); // 3 shots, 0.8 s apart
    expect(pops.length).toBe(3);
    expect(pops.every((e) => e.towerId === t)).toBe(true);
    expect(w.getTower(t)!.state.pops).toBe(3);
    expect(w.getTower(t)!.state.used).toBe(true);
  });
});
