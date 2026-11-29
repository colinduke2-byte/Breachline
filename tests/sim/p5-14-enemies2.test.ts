/**
 * P5-14: Mender (healer), Burrower (segment phase) and the Hive Queen (trail boss), run on the
 * real roster from src/data/units.ts. Range arena: ground lane y = 450 with x = distance.
 */
import { describe, expect, it } from 'vitest';
import { exampleContent } from '@data/examples';
import { bossRushRounds, BOSS_RUSH } from '@data/modes/bossRush';
import { computeRbe, unitRbe } from '@data/rbe';
import type { DamageSpec, GameContentInput, UnitDefInput } from '@data/schemas';
import { units as rosterUnits } from '@data/units';
import { validateAll } from '@data/validate';
import { internals } from '@sim/testing';
import type { World } from '@sim/world';
import { collect, slot, spawn } from './combat-helpers';
import { copy, run } from './helpers';
import { p2Arena, roundPhase } from './p2-01-helpers';

const KINETIC: DamageSpec = {
  amount: 1,
  type: 'kinetic',
  bypassImmunity: [],
  vsBoss: 1,
  vsFlying: 1,
  ignoreFortified: false,
};

/** Range arena running the real roster (arena extras that collide by id are dropped). */
function world(edit?: (units: UnitDefInput[]) => void, seed = 1): World {
  return p2Arena(
    [],
    (raw: GameContentInput) => {
      const roster = copy(rosterUnits) as UnitDefInput[];
      edit?.(roster);
      const ids = new Set(roster.map((u) => u.id));
      raw.units = [...roster, ...raw.units!.filter((u) => !ids.has(u.id))];
    },
    {},
    seed,
  );
}
const hit = (w: World, id: number, amount: number) =>
  internals(w).hit(slot(w, id), KINETIC, amount, -1);
const type = (w: World, id: string) => w.content.units[w.content.unitIndex.get(id)!]!.index;
const typeOf = (w: World, id: number) => w.units.type[slot(w, id)];

describe('P5-14 data and RBE', () => {
  it('the roster validates and the new units have the documented RBE', () => {
    const raw = copy(exampleContent);
    raw.units = copy(rosterUnits) as UnitDefInput[];
    const r = validateAll(raw, { partial: true });
    expect(r.errors.filter((e) => /mender|burrower|hive/.test(e))).toEqual([]);
    const rbe = computeRbe(r.content!.units);
    expect(rbe.get('mender')).toBe(1 + 2 * 47);
    expect(rbe.get('burrower')).toBe(3 + 2 * 23);
    // trail spawns are not in the Queen's RBE: 1200 + 2 bulwarks (104) + 4 swarmers (5)
    expect(rbe.get('hive-queen')).toBe(1200 + 2 * 104 + 4 * 5);
    const queen = r.content!.units.find((u) => u.id === 'hive-queen')!;
    expect(unitRbe(rbe, queen, true)).toBe(1428 + 1200);
  });

  it('matches the card: speeds, children, boss flags, trail shape', () => {
    const by = (id: string) => rosterUnits.find((u) => u.id === id)!;
    expect(by('mender').speed).toBe(1.6);
    expect(by('mender').healAura).toEqual({ radius: 90, interval: 1.5, layers: 1 });
    expect(by('mender').children).toEqual([{ unit: 'prism', count: 2 }]);
    expect(by('burrower').speed).toBe(1.2);
    expect(by('burrower').children).toEqual([{ unit: 'plated', count: 2 }]);
    const q = by('hive-queen');
    expect(q.boss).toBe(true);
    expect(q.fortifiable).toBe(true);
    expect(q.speed).toBe(0.3);
    expect(q.spawnTrail).toMatchObject({ unit: 'swarmer', count: 3, interval: 2 });
    expect(q.spawnTrail!.maxAlive).toBeGreaterThan(0);
  });

  it('the Hive Queen guests in Boss Rush (r15, r25) and the set still validates', () => {
    const has = (n: number) =>
      bossRushRounds.rounds.find((r) => r.round === n)!.groups.some((g) => g.unit === 'hive-queen');
    expect(has(15)).toBe(true);
    expect(has(25)).toBe(true);
    expect(bossRushRounds.rounds).toHaveLength(BOSS_RUSH.finalRound);
  });
});

describe('P5-14 Mender heal limits', () => {
  it('regrows a popped layer on a neighbour and never above its origin', () => {
    const w = world();
    const m = spawn(w, 'mender', 400);
    const s = spawn(w, 'striker', 420);
    const full = spawn(w, 'drone', 410);
    hit(w, s, 1); // striker -> drone
    expect(typeOf(w, s)).toBe(type(w, 'drone'));
    const heals = collect(w, 'unitHeal');
    roundPhase(w);
    run(w, 100); // one pulse at 1.5 s
    expect(heals.length).toBeGreaterThanOrEqual(1);
    expect(typeOf(w, s)).toBe(type(w, 'striker'));
    expect(typeOf(w, full)).toBe(type(w, 'drone')); // undamaged: already at its origin
    run(w, 200); // more pulses: still never above the origin
    expect(typeOf(w, s)).toBe(type(w, 'striker'));
    expect(typeOf(w, m)).toBe(type(w, 'mender')); // untouched, never grows a layer past its origin
  });

  it('never heals a boss', () => {
    const w = world();
    spawn(w, 'mender', 400);
    const boss = spawn(w, 'dreadnought', 410);
    hit(w, boss, 50);
    const hp = w.units.hp[slot(w, boss)]!;
    expect(hp).toBeLessThan(700);
    roundPhase(w);
    run(w, 400);
    expect(w.units.hp[slot(w, boss)]).toBe(hp);
  });

  it('does not heal units outside the 90 px radius', () => {
    const w = world();
    spawn(w, 'mender', 400);
    const far = spawn(w, 'striker', 400 + 140);
    hit(w, far, 1);
    roundPhase(w);
    run(w, 100);
    // both drift apart or together at near-equal speed; 140 px stays out of range
    expect(typeOf(w, far)).toBe(type(w, 'drone'));
  });

  it('regrown layers pay no cash', () => {
    const w = world();
    spawn(w, 'mender', 400);
    const s = spawn(w, 'striker', 420);
    hit(w, s, 1);
    roundPhase(w);
    run(w, 100);
    expect(typeOf(w, s)).toBe(type(w, 'striker'));
    const pops = collect(w, 'layerPopped');
    hit(w, s, 1);
    w.tick();
    expect(pops[0]!.cash).toBe(0);
  });
});

describe('P5-14 Burrower windows', () => {
  const ranges = [
    [0.15, 0.3],
    [0.45, 0.6],
    [0.72, 0.87],
  ] as const;

  it('is phased exactly inside its three ~15% segments (by lane fraction)', () => {
    const w = world();
    const len = w.content.lanes[0]!.length;
    const probe = (f: number): number => {
      const id = spawn(w, 'burrower', len * f);
      return w.units.phased[slot(w, id)]!;
    };
    for (const [a, b] of ranges) {
      expect(b - a).toBeCloseTo(0.15, 5);
      expect(probe(a - 0.02)).toBe(0);
      expect(probe((a + b) / 2)).toBe(1);
      expect(probe(b + 0.02)).toBe(0);
    }
    expect(probe(0.02)).toBe(0);
    expect(probe(0.95)).toBe(0);
  });

  it('underground it takes no damage; on the surface it does; it keeps moving', () => {
    const w = world();
    const len = w.content.lanes[0]!.length;
    const under = spawn(w, 'burrower', len * 0.22);
    const up = spawn(w, 'burrower', len * 0.4);
    expect(hit(w, under, 10)).toBe(0);
    expect(w.units.hp[slot(w, under)]).toBe(3);
    hit(w, up, 1);
    expect(w.units.hp[slot(w, up)]).toBe(2);
    const x0 = w.units.x[slot(w, under)]!;
    roundPhase(w);
    run(w, 30);
    expect(w.units.x[slot(w, under)]!).toBeGreaterThan(x0);
  });

  it('pops into 2 Plated (it spawns on the ground lane; flying is a round modifier, never set)', () => {
    const w = world();
    const len = w.content.lanes[0]!.length;
    const id = spawn(w, 'burrower', len * 0.05);
    const spawned = collect(w, 'unitSpawned');
    hit(w, id, 3);
    w.tick();
    // the first child keeps the parent's id; the second is announced by unitSpawned
    expect(typeOf(w, id)).toBe(type(w, 'plated'));
    expect(spawned.filter((e) => e.unitType === 'plated')).toHaveLength(1);
  });
});

describe('P5-14 Hive Queen', () => {
  const slowBrood = (units: UnitDefInput[]) => {
    units.find((u) => u.id === 'swarmer')!.speed = 0.01; // none leaks during the test
  };

  it('lays 3 Swarmers every 2 s, capped at maxAlive, paying no cash', () => {
    const w = world(slowBrood);
    const q = spawn(w, 'hive-queen', 600);
    w.tick();
    const trails = collect(w, 'unitSpawnTrail');
    roundPhase(w);
    run(w, 121); // 2 s
    expect(trails).toHaveLength(1);
    expect(trails[0]).toMatchObject({ unitId: q, unitType: 'swarmer', count: 3 });
    const cap = w.content.units[type(w, 'hive-queen')]!.def.spawnTrail!.maxAlive!;
    run(w, 120 * (Math.ceil(cap / 3) + 3));
    let alive = 0;
    for (let i = 0; i < w.units.count; i++) {
      if (w.units.trailOwner[i] === q) alive++;
    }
    expect(alive).toBeLessThanOrEqual(cap);
    expect(alive).toBe(cap); // the brood fills to the cap and stops there
    // brood pops pay no cash
    const pops = collect(w, 'layerPopped');
    const victim =
      w.units.id[
        Array.from({ length: w.units.count }, (_, i) => i).find((i) => w.units.trailOwner[i] === q)!
      ]!;
    hit(w, victim, 5);
    w.tick();
    expect(pops.length).toBeGreaterThan(0);
    expect(pops.every((p) => p.cash === 0)).toBe(true);
  });

  it('is deterministic: same seed, same snapshot; restore continues identically', () => {
    const build = () => {
      const w = world(slowBrood, 11);
      spawn(w, 'hive-queen', 500);
      spawn(w, 'mender', 300);
      roundPhase(w);
      return w;
    };
    const a = build();
    const b = build();
    run(a, 700);
    run(b, 700);
    expect(JSON.stringify(a.snapshot())).toBe(JSON.stringify(b.snapshot()));
    const snap = JSON.parse(JSON.stringify(a.snapshot()));
    const c = build();
    c.restore(snap);
    run(a, 300);
    run(c, 300);
    expect(JSON.stringify(c.snapshot())).toBe(JSON.stringify(a.snapshot()));
  });

  it('pops into 2 Bulwarks + 4 Swarmers', () => {
    const w = world();
    const q = spawn(w, 'hive-queen', 300);
    const spawned = collect(w, 'unitSpawned');
    hit(w, q, 1200);
    w.tick();
    const kids = [w.content.units[typeOf(w, q)!]!.def.id, ...spawned.map((e) => e.unitType)];
    expect(kids.filter((t) => t === 'bulwark')).toHaveLength(2);
    expect(kids.filter((t) => t === 'swarmer')).toHaveLength(4);
  });

  it('can be fortified: double HP on her layer', () => {
    const w = world();
    const id = spawn(w, 'hive-queen', 300, ['fortified']);
    expect(w.units.hp[slot(w, id)]).toBe(2400);
  });
});
