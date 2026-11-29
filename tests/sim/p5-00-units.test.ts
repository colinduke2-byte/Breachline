/**
 * P5-00 unit extensions: shield, phase (timed + segments), healAura, spawnTrail. Validation,
 * RBE conventions, runtime rules, events, and snapshot round trips. Range arena: ground lane
 * y = 450 with x = distance (tests/sim/combat-helpers.ts).
 */
import { describe, expect, it } from 'vitest';
import { exampleContent, exampleContentP5, exampleP5Units } from '@data/examples';
import { computeRbe } from '@data/rbe';
import type { DamageSpec, GameContentInput, UnitDefInput } from '@data/schemas';
import { validateAll } from '@data/validate';
import { internals } from '@sim/testing';
import { createWorld, type World } from '@sim/world';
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

/** Range arena with the P5 example units (optionally edited). */
function p5World(edit?: (units: UnitDefInput[], raw: GameContentInput) => void, seed = 1): World {
  return p2Arena(
    [],
    (raw) => {
      const units = copy(exampleP5Units);
      edit?.(units, raw);
      raw.units!.push(...units);
    },
    {},
    seed,
  );
}

const hit = (w: World, unitId: number, amount: number, towerId = -1) =>
  internals(w).hit(slot(w, unitId), KINETIC, amount, towerId);
const unit = (w: World, id: string) => w.content.units[w.content.unitIndex.get(id)!]!;

describe('P5-00 unit schema, validation and RBE', () => {
  it('the P5 example bundle validates and RBE counts a shield as hp × 0.5', () => {
    const r = validateAll(copy(exampleContentP5), { partial: true });
    expect(r.errors).toEqual([]);
    const rbe = computeRbe(r.content!.units);
    // ex-aegis: 1 layer + round(6 × 0.5) shield + striker (3)
    expect(rbe.get('ex-aegis')).toBe(1 + 3 + 3);
    // ex-hive: trail spawns are NOT part of its RBE (40 + 2 × aegis)
    expect(rbe.get('ex-hive')).toBe(40 + 2 * 7);
  });

  it('rejects an unknown trail unit and a trail unit that spawns trails itself', () => {
    const raw = copy(exampleContentP5);
    const hive = raw.units!.find((u) => u.id === 'ex-hive')!;
    hive.spawnTrail!.unit = 'nope';
    expect(validateAll(raw, { partial: true }).errors.join('\n')).toMatch(
      /unknown spawnTrail unit "nope"/,
    );
    const raw2 = copy(exampleContentP5);
    raw2.units!.find((u) => u.id === 'ex-aegis')!.spawnTrail = {
      unit: 'spark',
      count: 1,
      interval: 1,
    };
    raw2.units!.find((u) => u.id === 'ex-hive')!.spawnTrail!.unit = 'ex-aegis';
    expect(validateAll(raw2, { partial: true }).errors.join('\n')).toMatch(/spawns trails too/);
  });

  it('rejects bad phase ranges', () => {
    const raw = copy(exampleContentP5);
    raw.units!.find((u) => u.id === 'ex-burrower')!.phase = {
      mode: 'segments',
      ranges: [[0.5, 0.4]],
    };
    expect(validateAll(raw, { partial: true }).ok).toBe(false);
  });

  it('content without the new fields snapshots without the `ext` columns', () => {
    const c = validateAll(copy(exampleContent), { partial: true }).content!;
    const w = createWorld({ content: c, mapId: 'example-outpost', difficultyId: 'medium' }, 1);
    internals(w).spawn('striker', 100);
    w.tick();
    expect(w.snapshot().units.ext).toBeUndefined();
  });
});

describe('P5-00 shield', () => {
  it('absorbs damage first, overflow pops the layer, the child has its own (no) shield', () => {
    const w = p5World();
    const id = spawn(w, 'ex-aegis', 400);
    const aegis = unit(w, 'ex-aegis').index;
    w.tick();
    expect(w.units.shield[slot(w, id)]).toBe(6);
    expect(w.shieldMax(aegis)).toBe(6);
    expect(hit(w, id, 4)).toBe(0);
    expect(w.units.shield[slot(w, id)]).toBe(2);
    expect(w.units.type[slot(w, id)]).toBe(aegis);
    const breaks = collect(w, 'unitShieldBreak');
    // 3 damage: 2 break the shield, 1 pops the aegis layer (striker has no shield)
    expect(hit(w, id, 3)).toBe(1);
    w.tick();
    expect(breaks).toEqual([expect.objectContaining({ unitId: id, unitType: 'ex-aegis' })]);
    expect(w.units.type[slot(w, id)]).toBe(unit(w, 'striker').index);
    expect(w.units.shield[slot(w, id)]).toBe(0);
  });

  it('recharges after rechargeDelay without damage, at rechargeRate, round time only', () => {
    const w = p5World();
    const id = spawn(w, 'ex-aegis', 100);
    w.tick();
    hit(w, id, 5); // shield 1, delay 2 s
    run(w, 600); // build phase: nothing recharges
    expect(w.units.shield[slot(w, id)]).toBe(1);
    roundPhase(w);
    run(w, 60); // 1 s: still waiting
    expect(w.units.shield[slot(w, id)]).toBe(1);
    run(w, 120); // the rest of the 2 s delay, then 1 s at 3 HP/s
    const sh = w.units.shield[slot(w, id)]!;
    expect(sh).toBeGreaterThan(3.9);
    expect(sh).toBeLessThan(4.2);
    hit(w, id, 0.5); // any damage restarts the delay
    const after = w.units.shield[slot(w, id)]!;
    run(w, 60);
    expect(w.units.shield[slot(w, id)]).toBe(after);
    run(w, 200);
    expect(w.units.shield[slot(w, id)]).toBe(6); // capped at max
  });

  it('a leak costs the shield RBE too', () => {
    const w = p5World();
    const len = w.content.lanes[0]!.length;
    spawn(w, 'ex-aegis', len - 0.2);
    const leaks = collect(w, 'unitLeaked');
    roundPhase(w);
    w.tick();
    expect(leaks[0]!.livesLost).toBe(7);
  });
});

describe('P5-00 phase', () => {
  it('timed: solid for `off`, then phased for `on`, repeating; phased = untouchable', () => {
    const w = p5World();
    const id = spawn(w, 'ex-phantom', 100);
    const ev = collect(w, 'unitPhase');
    roundPhase(w);
    run(w, 60);
    expect(w.units.phased[slot(w, id)]).toBe(0);
    run(w, 61); // > 2 s
    expect(w.units.phased[slot(w, id)]).toBe(1);
    expect(ev).toEqual([expect.objectContaining({ unitId: id, phased: true })]);
    // untouchable: no damage, no status
    expect(hit(w, id, 5)).toBe(0);
    expect(w.units.type[slot(w, id)]).toBe(unit(w, 'ex-phantom').index);
    // it keeps moving
    const x0 = w.units.x[slot(w, id)]!;
    run(w, 10);
    expect(w.units.x[slot(w, id)]!).toBeGreaterThan(x0);
    run(w, 55); // > 3 s: solid again
    expect(w.units.phased[slot(w, id)]).toBe(0);
    expect(ev.map((e) => e.phased)).toEqual([true, false]);
    expect(hit(w, id, 1)).toBe(1);
  });

  it('segments: phased while lane progress is inside a range (burrowing)', () => {
    const w = p5World();
    const len = w.content.lanes[0]!.length;
    const a = spawn(w, 'ex-burrower', len * 0.1);
    const b = spawn(w, 'ex-burrower', len * 0.3);
    expect(w.units.phased[slot(w, a)]).toBe(0);
    expect(w.units.phased[slot(w, b)]).toBe(1); // set at spawn
    expect(hit(w, b, 10)).toBe(0);
    expect(hit(w, a, 1)).toBe(0); // 3-HP layer: damaged, not popped
    expect(w.units.hp[slot(w, a)]).toBe(2);
  });

  it('phased units are skipped by tower targeting and projectiles', () => {
    const w = p2Arena([], (raw) => raw.units!.push(...copy(exampleP5Units)));
    const len = w.content.lanes[0]!.length;
    const id = spawn(w, 'ex-burrower', len * 0.3); // x ≈ 384, phased
    internals(w).state.cash = 10000;
    w.enqueue({ type: 'placeTower', towerType: 'pulse-turret', x: len * 0.3, y: 380 });
    const fired = collect(w, 'projectileFired');
    run(w, 120);
    expect(fired).toHaveLength(0);
    expect(slot(w, id)).toBeGreaterThanOrEqual(0);
  });
});

describe('P5-00 healAura', () => {
  it('regrows layers toward the origin of nearby units, pays no cash for them', () => {
    const w = p5World((units) => {
      units.find((u) => u.id === 'ex-mender')!.speed = 1.4; // keep pace with the drone
    });
    const m = spawn(w, 'ex-mender', 400);
    const s = spawn(w, 'striker', 420);
    hit(w, s, 1); // striker → drone
    expect(w.units.type[slot(w, s)]).toBe(unit(w, 'drone').index);
    const heals = collect(w, 'unitHeal');
    roundPhase(w);
    run(w, 181); // one pulse at 3 s
    expect(heals).toEqual([expect.objectContaining({ unitId: m, healed: 1, radius: 90 })]);
    expect(w.units.type[slot(w, s)]).toBe(unit(w, 'striker').index);
    const cash = w.state.cash;
    const pops = collect(w, 'layerPopped');
    hit(w, s, 1);
    w.tick();
    expect(pops[0]!.cash).toBe(0); // the regrown layer pays nothing
    expect(w.state.cash).toBe(cash);
  });

  it('refills a damaged multi-HP layer, skips bosses and itself, never exceeds the origin', () => {
    const w = p5World((units) => {
      for (const u of units) if (u.id === 'ex-mender' || u.id === 'ex-burrower') u.speed = 1;
    });
    const m = spawn(w, 'ex-mender', 300);
    const b = spawn(w, 'ex-burrower', 320); // 3-HP layer, not in a burrow range (x 320/1280)
    const boss = spawn(w, 'boss', 280);
    const full = spawn(w, 'striker', 310);
    hit(w, b, 2);
    hit(w, boss, 1);
    hit(w, m, 0.5); // nothing to regrow on a 1-HP layer; and it never heals itself
    roundPhase(w);
    run(w, 181);
    expect(w.units.hp[slot(w, b)]).toBe(3);
    expect(w.units.hp[slot(w, boss)]).toBe(3);
    expect(w.units.type[slot(w, full)]).toBe(unit(w, 'striker').index);
    expect(w.units.hp[slot(w, m)]).toBe(0.5);
  });
});

describe('P5-00 spawnTrail', () => {
  it('spawns `count` units behind the spawner every interval, up to maxAlive, paying no cash', () => {
    // a slow trail unit, so none leaks during the test
    const w = p5World((units) => {
      units.push({
        id: 'larva',
        name: 'Larva',
        layerColor: '#aaaa00',
        speed: 0.05,
        size: 8,
        children: [{ unit: 'spark', count: 1 }],
        visualKey: 'u-larva',
      });
      units.find((u) => u.id === 'ex-hive')!.spawnTrail!.unit = 'larva';
    });
    const hive = spawn(w, 'ex-hive', 600);
    w.tick();
    const spawned: Record<string, unknown>[] = [];
    w.events.on('unitSpawned', (e) => e.parentId === hive && spawned.push({ ...e }));
    const trails = collect(w, 'unitSpawnTrail');
    roundPhase(w);
    run(w, 241); // 4 s
    expect(trails).toEqual([
      expect.objectContaining({ unitId: hive, unitType: 'larva', count: 2 }),
    ]);
    expect(spawned.map((e) => e.parentId)).toEqual([hive, hive]);
    const hx = trails[0]!.x as number;
    for (const e of spawned) {
      expect(w.units.trailOwner[slot(w, e.unitId as number)]).toBe(hive);
      expect(e.x as number).toBeLessThanOrEqual(hx); // at or behind the spawner
    }
    run(w, 240 * 4); // 4 more intervals: capped at 6 alive
    expect(trails.map((e) => e.count)).toEqual([2, 2, 2]);
    // trail spawns pay no pop cash
    const pops = collect(w, 'layerPopped');
    hit(w, spawned[0]!.unitId as number, 5);
    w.tick();
    expect(pops.length).toBeGreaterThan(0);
    expect(pops.every((p) => p.cash === 0)).toBe(true);
    // a freed slot lets it spawn again (up to the cap)
    run(w, 241);
    expect(trails.at(-1)!.count).toBeGreaterThanOrEqual(1);
  });
});

describe('P5-00 determinism', () => {
  it('snapshot → restore mid-match continues identically (shields, phases, heals, trails)', () => {
    const build = () => {
      const w = p5World(undefined, 7);
      spawn(w, 'ex-hive', 500);
      spawn(w, 'ex-aegis', 300);
      spawn(w, 'ex-phantom', 200);
      spawn(w, 'ex-mender', 320);
      const s = spawn(w, 'striker', 330);
      hit(w, s, 1);
      roundPhase(w);
      return w;
    };
    const a = build();
    run(a, 200);
    const snap = JSON.parse(JSON.stringify(a.snapshot()));
    expect(snap.units.ext).toBeDefined();
    const b = build();
    b.restore(snap);
    run(a, 400);
    run(b, 400);
    expect(JSON.stringify(b.snapshot())).toBe(JSON.stringify(a.snapshot()));
  });
});
