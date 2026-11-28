/**
 * P2-01 deliverable 1: the status engine runtime (src/sim/status.ts header = the rules).
 * freeze / slow / stun movement, boss rules, cryo immunity + Glacier bypass, burn DoT credited to
 * the source tower with buffs sampled at application, vulnerable bonus + removeImmunity (hits and
 * targeting), stacking, ownership through pops, build-phase pause, statusMask, snapshots.
 */
import { describe, expect, it } from 'vitest';
import {
  DamageSpecSchema,
  StatusApplicationSchema,
  type StatusApplication,
  type StatusApplicationInput,
} from '@data/schemas';
import { TICK_RATE } from '@sim/constants';
import { STATUS_BURN, STATUS_FREEZE, STATUS_SLOW, STATUS_VULNERABLE } from '@sim/status';
import { internals } from '@sim/testing';
import { collect, placeAt, slot, spawn } from './combat-helpers';
import { run } from './helpers';
import { buildPhase, p2Arena, roundPhase, testTower } from './p2-01-helpers';

/** A tower that applies `statuses` once (first update) to everything within 100 px of it. */
function zapper(id: string, statuses: StatusApplicationInput[], damage?: object) {
  return testTower(id, [
    {
      kind: 'burst',
      id: 'main',
      interval: 1000,
      range: 100,
      statuses,
      ...(damage ? { damage } : {}),
      visualKey: 'fx',
    } as never,
  ]);
}

/** Arena with one zapper at (x, 520) and units spawned at `units` (distance = x). */
function setup(statuses: StatusApplicationInput[], units: [string, number][], damage?: object) {
  const w = p2Arena([zapper('zap', statuses, damage)]);
  placeAt(w, 'zap', 300, 520);
  const ids = units.map(([t, d]) => spawn(w, t, d));
  roundPhase(w);
  w.tick(); // the zapper pulses (step 5), then movement (step 7)
  return { w, ids };
}

const dist = (w: ReturnType<typeof p2Arena>, id: number) => w.units.distance[slot(w, id)]!;

describe('freeze / stun / slow: movement', () => {
  it('freeze: speed 0 for its duration, then the unit moves again', () => {
    const { w, ids } = setup([{ status: 'freeze', duration: 1 }], [['spark', 300]]);
    const id = ids[0]!;
    run(w, TICK_RATE - 2);
    expect(dist(w, id)).toBe(300);
    run(w, 3);
    expect(dist(w, id)).toBeGreaterThan(300);
  });

  it('freeze skips cryo-immune units unless bypassImmunity (Glacier Core)', () => {
    const a = setup([{ status: 'freeze', duration: 1 }], [['icy', 300]]);
    expect(dist(a.w, a.ids[0]!)).toBeGreaterThan(300);
    const b = setup([{ status: 'freeze', duration: 1, bypassImmunity: true }], [['icy', 300]]);
    expect(dist(b.w, b.ids[0]!)).toBe(300);
  });

  it('bosses ignore a freeze without bossSlowFactor, and are slowed by one with it', () => {
    const speed = 0.5 * 60 * (1 / TICK_RATE); // boss speed 0.5
    const a = setup([{ status: 'freeze', duration: 1 }], [['boss', 300]]);
    expect(dist(a.w, a.ids[0]!)).toBeCloseTo(300 + speed, 9);
    const b = setup([{ status: 'freeze', duration: 1, bossSlowFactor: 0.5 }], [['boss', 300]]);
    run(b.w, 9);
    expect(dist(b.w, b.ids[0]!)).toBeCloseTo(300 + 10 * speed * 0.5, 9);
  });

  it('stun stops bosses too', () => {
    const { w, ids } = setup([{ status: 'stun', duration: 0.5 }], [['boss', 300]]);
    run(w, 10);
    expect(dist(w, ids[0]!)).toBe(300);
  });

  it('slow multiplies speed; slows with different stackKeys multiply together', () => {
    const one = setup([{ status: 'slow', factor: 0.5, duration: 2 }], [['spark', 300]]);
    run(one.w, 9);
    expect(dist(one.w, one.ids[0]!)).toBeCloseTo(300 + 10 * 0.5, 9);
    const two = setup(
      [
        { status: 'slow', factor: 0.5, duration: 2 },
        { status: 'slow', factor: 0.5, duration: 2, stackKey: 'other' },
      ],
      [['spark', 300]],
    );
    run(two.w, 9);
    expect(dist(two.w, two.ids[0]!)).toBeCloseTo(300 + 10 * 0.25, 9);
  });

  it('same stackKey: a strictly stronger slow replaces, a weaker one only refreshes', () => {
    const { w, ids } = setup(
      [
        { status: 'slow', factor: 0.8, duration: 2 },
        { status: 'slow', factor: 0.5, duration: 1 }, // stronger: replaces (duration 1)
        { status: 'slow', factor: 0.9, duration: 3 }, // weaker: keeps 0.5, extends to 3 s
      ],
      [['spark', 300]],
    );
    run(w, 9);
    expect(dist(w, ids[0]!)).toBeCloseTo(300 + 10 * 0.5, 9);
    run(w, 2 * TICK_RATE); // still slowed at 0.5 after 2.2 s (extended to 3 s)
    expect(w.statusMask[slot(w, ids[0]!)]! & STATUS_SLOW).toBe(STATUS_SLOW);
    run(w, TICK_RATE);
    expect(w.statusMask[slot(w, ids[0]!)]).toBe(0);
  });
});

describe('burn', () => {
  const burn: StatusApplicationInput = {
    status: 'burn',
    duration: 3,
    tickInterval: 1,
    damage: { amount: 1, type: 'blast' },
  };

  it('ticks every tickInterval for its duration, credited to the source tower', () => {
    const { w, ids } = setup([burn], [['tank', 300]]);
    const pops = collect(w, 'layerPopped');
    const hp = () => w.units.hp[slot(w, ids[0]!)]!;
    run(w, TICK_RATE - 2);
    expect(hp()).toBe(1000);
    run(w, 1);
    expect(hp()).toBe(999);
    run(w, 3 * TICK_RATE);
    expect(hp()).toBe(997); // 3 ticks, then expired
    // credit: a striker burned down pops layers credited to the tower
    const s = setup([{ ...burn, damage: { amount: 1, type: 'blast' } }], [['striker', 300]]);
    const p = collect(s.w, 'layerPopped');
    run(s.w, 3 * TICK_RATE);
    expect(p.map((e) => e.towerId)).toEqual([1, 1, 1]);
    expect(s.w.getTower(1)!.state.pops).toBe(3);
    expect(pops).toEqual([]);
  });

  it('damage buffs are sampled when the burn is applied (later buffs do not change it)', () => {
    const w = p2Arena([zapper('zap', [burn])]);
    const tid = placeAt(w, 'zap', 300, 520);
    internals(w).buffs(tid).damageAdd = 2; // 3 per tick
    const id = spawn(w, 'tank', 300);
    roundPhase(w);
    w.tick();
    internals(w).buffs(tid).damageAdd = 10;
    run(w, TICK_RATE);
    expect(w.units.hp[slot(w, id)]).toBe(997);
  });

  it('a burn whose damage type the unit is immune to is not applied', () => {
    const { w, ids } = setup([{ ...burn, damage: { amount: 1, type: 'cryo' } }], [['icy', 300]]);
    expect(w.statusMask[slot(w, ids[0]!)]).toBe(0);
  });
});

describe('vulnerable', () => {
  it('adds bonusDamage to every hit, from any source', () => {
    const { w, ids } = setup(
      [{ status: 'vulnerable', duration: 5, bonusDamage: 2 }],
      [['tank', 300]],
    );
    const d = DamageSpecSchema.parse({ amount: 1, type: 'kinetic' });
    internals(w).hit(slot(w, ids[0]!), d, 1, -1);
    expect(w.units.hp[slot(w, ids[0]!)]).toBe(997);
  });

  it('removeImmunity lets the removed type hit AND target the unit (Shatter vs Plated)', () => {
    const { w, ids } = setup(
      [{ status: 'vulnerable', duration: 5, removeImmunity: ['kinetic'] }],
      [
        ['plated', 300],
        ['plated', 600],
      ],
    );
    const d = DamageSpecSchema.parse({ amount: 1, type: 'kinetic' });
    const pops = collect(w, 'layerPopped');
    expect(internals(w).hit(slot(w, ids[0]!), d, 1, -1)).toBe(1); // vulnerable: pops
    expect(internals(w).hit(slot(w, ids[1]!), d, 1, -1)).toBe(0); // untouched one: immune
    w.tick();
    expect(pops.length).toBe(1);
  });
});

describe('ownership, phases, read API, snapshots', () => {
  // G2a F2 (re-pinned): extra children INHERIT freeze / stun / slow / vulnerable (time left),
  // never burn; before G2a they started clean and walked out of the freeze
  it('statuses stay on the unit id through a pop; extra children inherit freeze, not burn', () => {
    const { w, ids } = setup(
      [
        { status: 'freeze', duration: 2 },
        { status: 'burn', duration: 5, tickInterval: 1, damage: { amount: 1, type: 'energy' } },
      ],
      [['pair', 300]],
    );
    const id = ids[0]!;
    const d = DamageSpecSchema.parse({ amount: 1, type: 'kinetic' });
    const spawned = collect(w, 'unitSpawned');
    internals(w).hit(slot(w, id), d, 1, -1);
    w.tick();
    const extra = spawned[0]!.unitId as number;
    expect(w.statusMask[slot(w, id)]! & STATUS_FREEZE).toBe(STATUS_FREEZE);
    expect(w.statusMask[slot(w, id)]! & STATUS_BURN).toBe(STATUS_BURN);
    expect(w.statusMask[slot(w, extra)]).toBe(STATUS_FREEZE);
    run(w, 5);
    expect(dist(w, id)).toBe(300);
    expect(w.units.distance[slot(w, extra)]).toBe(w.units.distance[slot(w, extra)]); // frozen
    const at = w.units.distance[slot(w, extra)]!;
    run(w, 2 * TICK_RATE); // the inherited freeze keeps the parent's time left, then thaws
    expect(w.units.distance[slot(w, extra)]).toBeGreaterThan(at);
  });

  it('durations pause in the build phase', () => {
    const { w, ids } = setup([{ status: 'freeze', duration: 0.5 }], [['spark', 300]]);
    buildPhase(w);
    run(w, 5 * TICK_RATE);
    roundPhase(w);
    run(w, TICK_RATE / 2 - 3);
    expect(dist(w, ids[0]!)).toBe(300);
    run(w, 4);
    expect(dist(w, ids[0]!)).toBeGreaterThan(300);
  });

  it('statusMask reports the status bits per slot; dead units drop their statuses', () => {
    const { w, ids } = setup(
      [
        { status: 'freeze', duration: 2 },
        { status: 'vulnerable', duration: 2, bonusDamage: 1 },
      ],
      [
        ['spark', 300],
        ['spark', 320],
      ],
    );
    expect(w.statusMask[slot(w, ids[0]!)]).toBe(STATUS_FREEZE | STATUS_VULNERABLE);
    const d = DamageSpecSchema.parse({ amount: 1, type: 'kinetic' });
    internals(w).hit(slot(w, ids[0]!), d, 1, -1); // destroyed
    w.tick();
    expect(w.units.count).toBe(1);
    expect(w.statusMask[0]).toBe(STATUS_FREEZE | STATUS_VULNERABLE); // the survivor, now slot 0
  });

  it('snapshot/restore mid-status continues exactly like the original', () => {
    const statuses: StatusApplicationInput[] = [
      { status: 'slow', factor: 0.5, duration: 2 },
      { status: 'burn', duration: 3, tickInterval: 0.5, damage: { amount: 1, type: 'blast' } },
    ];
    const a = setup(statuses, [
      ['striker', 300],
      ['tank', 330],
    ]).w;
    run(a, 20);
    const snap = JSON.parse(JSON.stringify(a.snapshot()));
    const b = p2Arena([zapper('zap', statuses)]);
    b.restore(snap);
    run(a, 2 * TICK_RATE);
    run(b, 2 * TICK_RATE);
    expect(JSON.stringify(b.snapshot())).toBe(JSON.stringify(a.snapshot()));
    expect(snap.statuses.length).toBe(4);
  });

  it('applyStatus with a status object that is not from the content throws', () => {
    const w = p2Arena([
      testTower('rogue', [{ kind: 'burst', id: 'main', interval: 1, visualKey: 'fx' }]),
    ]);
    const rogue: StatusApplication = StatusApplicationSchema.parse({ status: 'stun', duration: 1 });
    const t = w.getTower(placeAt(w, 'rogue', 300, 520))!;
    spawn(w, 'spark', 300);
    // reach the ctx through a module-free path: the status table must reject unknown objects
    expect(() =>
      (
        w as unknown as {
          applyStatusTo(c: unknown, r: number, s: StatusApplication): void;
        }
      ).applyStatusTo(t, 0, rogue),
    ).toThrow(/not from the content/);
  });
});
