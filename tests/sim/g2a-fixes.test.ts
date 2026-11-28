/**
 * G2a-fix-opus: regression tests for docs/reviews/G2a.md F1, F2, F3, F6, F7, F8 (F5 is pinned in
 * tests/sim/p2-02-drone.test.ts, F4 in tests/sim/g2a-f4.test.ts, sandbox commands in
 * tests/sim/g2a-sandbox.test.ts).
 */
import { describe, expect, it } from 'vitest';
import { DamageSpecSchema, type GameContentInput } from '@data/schemas';
import type { DroneState } from '@sim/behaviors/drone';
import type { EconomyState } from '@sim/behaviors/economy';
import { DT, TICK_RATE } from '@sim/constants';
import { STATUS_FREEZE, STATUS_SLOW, STATUS_STUN } from '@sim/status';
import { internals } from '@sim/testing';
import type { World } from '@sim/world';
import { collect, gun, placeAt, slot, spawn } from './combat-helpers';
import { exec, run } from './helpers';
import { p2Arena, roundPhase, testTower } from './p2-01-helpers';
import { arenaWith, droneDef, mainOf, oreDef } from './p2-02-helpers';

const KINETIC = DamageSpecSchema.parse({ amount: 1, type: 'kinetic' });
const snapJson = (w: World) => JSON.stringify(w.snapshot());

// ── F1 ──────────────────────────────────────────────────────────────────────────────────────
describe('F1: restore rebuilds tower buffs before the pending commands run', () => {
  const amp = testTower(
    'amp',
    [
      {
        kind: 'aura',
        id: 'amp',
        selector: { scope: 'global', includeSelf: true },
        buff: { stackKey: 'amp', mul: { damage: 2 } },
      } as never,
    ],
    { category: 'support' },
  );
  const orb = testTower('orb', [], {
    abilities: [
      {
        id: 'orbital',
        name: 'Orbital',
        description: 'Strike.',
        cooldown: 30,
        iconKey: 'i',
        targeting: 'point',
        effects: [
          {
            effect: 'strike',
            area: { area: 'point', radius: 60 },
            damage: { amount: 5, type: 'kinetic' },
          },
        ],
      },
    ],
  });

  function setup(): World {
    const w = p2Arena([amp, orb]);
    placeAt(w, 'amp', 200, 560);
    placeAt(w, 'orb', 400, 560);
    spawn(w, 'tank', 300);
    roundPhase(w);
    w.tick(); // step 4 computes the aura buff (damage × 2) on both towers
    return w;
  }

  it('a queued strike with an active damage aura hits the same after a restore', () => {
    const a = setup();
    a.enqueue({ type: 'useAbility', towerId: 2, abilityId: 'orbital', x: 300, y: 450 });
    const snap = JSON.parse(snapJson(a)) as ReturnType<World['snapshot']>;
    const b = p2Arena([amp, orb]);
    b.restore(snap);
    a.tick();
    b.tick();
    const tank = (w: World) => w.units.hp[w.units.indexOf(1)];
    expect(tank(a)).toBe(990); // 1000 − 5 × 2
    expect(tank(b)).toBe(990); // was 995 before the fix (neutral buffs)
    expect(snapJson(b)).toBe(snapJson(a));
    run(a, 120);
    run(b, 120);
    expect(snapJson(b)).toBe(snapJson(a));
  });
});

// ── F2 ──────────────────────────────────────────────────────────────────────────────────────
describe('F2: split children keep freeze / stun / slow / vulnerable', () => {
  const cryo = (status: object, damage = true) =>
    testTower('cryo', [
      {
        kind: 'burst',
        id: 'main',
        interval: 1000,
        range: 120,
        ...(damage ? { damage: { amount: 1, type: 'cryo' } } : {}),
        status,
        visualKey: 'fx',
      } as never,
    ]);

  it('a damaging freeze pulse freezes every child it splits off (Cryo example numbers)', () => {
    const w = p2Arena([cryo({ status: 'freeze', duration: 1 })]);
    placeAt(w, 'cryo', 300, 520);
    for (const d of [260, 280, 300, 320, 340]) spawn(w, 'quad', d); // 4 children each
    roundPhase(w);
    w.tick();
    expect(w.units.count).toBe(20);
    let frozen = 0;
    for (let i = 0; i < w.units.count; i++) if (w.statusMask[i]! & STATUS_FREEZE) frozen++;
    expect(frozen).toBe(20); // was 5 before the fix
  });

  it('a frozen unit popped by another tower splits into frozen children', () => {
    const w = p2Arena([cryo({ status: 'freeze', duration: 2 }, false)]);
    placeAt(w, 'cryo', 300, 520);
    const id = spawn(w, 'quad', 300);
    roundPhase(w);
    w.tick(); // frozen, not damaged
    internals(w).hit(slot(w, id), KINETIC, 1, -1);
    for (let i = 0; i < w.units.count; i++) {
      if (w.units.alive[i]) expect(w.statusMask[i]! & STATUS_FREEZE).toBe(STATUS_FREEZE);
    }
    const at = Array.from({ length: w.units.count }, (_, i) => w.units.distance[i]);
    run(w, 30);
    expect(Array.from({ length: w.units.count }, (_, i) => w.units.distance[i])).toEqual(at);
  });

  it('an inherited freeze re-checks cryo immunity (bypassImmunity still freezes)', () => {
    const mixed = (raw: GameContentInput) =>
      raw.units!.push({
        id: 'mixed',
        name: 'Mixed',
        layerColor: '#123456',
        speed: 1,
        size: 10,
        visualKey: 'u-mixed',
        children: [
          { unit: 'spark', count: 1 },
          { unit: 'icy', count: 1 },
        ],
      });
    for (const bypass of [false, true]) {
      const w = p2Arena(
        [cryo({ status: 'freeze', duration: 2, bypassImmunity: bypass }, false)],
        mixed,
      );
      placeAt(w, 'cryo', 300, 520);
      const id = spawn(w, 'mixed', 300);
      roundPhase(w);
      w.tick();
      const spawned = collect(w, 'unitSpawned');
      internals(w).hit(slot(w, id), KINETIC, 1, -1);
      w.tick(); // events flush at the end of the tick
      const icy = spawned[0]!.unitId as number;
      expect(w.statusMask[slot(w, id)]! & STATUS_FREEZE).toBe(STATUS_FREEZE); // the spark
      expect(w.statusMask[slot(w, icy)]! & STATUS_FREEZE).toBe(bypass ? STATUS_FREEZE : 0);
    }
  });

  it('a boss-only stun is not inherited by non-boss children', () => {
    const w = p2Arena([cryo({ status: 'stun', duration: 2, appliesTo: 'boss' }, false)]);
    placeAt(w, 'cryo', 300, 520);
    const id = spawn(w, 'boss', 300); // 4 HP boss → 2 drones
    roundPhase(w);
    w.tick();
    expect(w.statusMask[slot(w, id)]! & STATUS_STUN).toBe(STATUS_STUN);
    const spawned = collect(w, 'unitSpawned');
    internals(w).hit(slot(w, id), KINETIC, 4, -1);
    w.tick();
    expect(w.statusMask[slot(w, spawned[0]!.unitId as number)]! & STATUS_STUN).toBe(0);
  });

  it('projectile onHit reaches the children the hit spawned', () => {
    const slowGun = gun('slow-gun', (t) => {
      const p = (t.base.behaviors![0] as { projectile: Record<string, unknown> }).projectile;
      p.onHit = [{ status: 'slow', factor: 0.5, duration: 3 }];
    });
    const w = p2Arena([slowGun]);
    placeAt(w, 'slow-gun', 300, 520);
    spawn(w, 'quad', 300);
    roundPhase(w);
    const hits = collect(w, 'layerPopped');
    let guard = 0;
    while (hits.length === 0 && guard++ < 300) w.tick();
    expect(w.units.count).toBe(4);
    for (let i = 0; i < w.units.count; i++)
      expect(w.statusMask[i]! & STATUS_SLOW).toBe(STATUS_SLOW);
  });
});

// ── F3 ──────────────────────────────────────────────────────────────────────────────────────
// (1-HP layers and whole-dollar pop income: tests/sim/p2-02-rounds.test.ts; multi-HP layers and
// sandbox scaling: tests/sim/g2a-sandbox.test.ts)

// ── F6 ──────────────────────────────────────────────────────────────────────────────────────
describe('F6: regrown layers pay no pop cash', () => {
  // P4-03: regen no longer grows back past a split (a regen pair's sparks stay sparks), so these
  // use the single-child chain striker → drone → spark. A regrown layer can no longer split, so
  // the -1 marking for extras of a regrown pop is now unreachable in practice (kept, harmless).
  it('a regen striker popped to a spark, regrown and destroyed pays its RBE once (3), not 5', () => {
    const w = p2Arena([]);
    const a = spawn(w, 'striker', 100, ['regen']);
    roundPhase(w);
    const pops = collect(w, 'layerPopped');
    const regrew = collect(w, 'unitRegrew');
    const before = w.state.cash;
    internals(w).hit(slot(w, a), KINETIC, 2, -1); // striker → drone → spark (pays 2)
    run(w, 2 * Math.ceil(w.content.rules.regenInterval * TICK_RATE) + 2);
    expect(regrew.length).toBe(2); // spark → drone → striker
    expect(w.units.regrown[slot(w, a)]).toBe(2);
    internals(w).hit(slot(w, a), KINETIC, 10, -1); // the two regrown layers pay $0, the spark $1
    w.tick();
    expect(w.units.count).toBe(0);
    expect(w.state.cash - before).toBe(3);
    expect(pops.reduce((s, p) => s + (p.cash as number), 0)).toBe(3);
    expect(pops.length).toBe(2 + 3); // 5 pops, only 3 paid
  });

  it('the watermark survives a snapshot (unit column `regrown`, SNAPSHOT_VERSION 5)', () => {
    const w = p2Arena([]);
    const a = spawn(w, 'striker', 100, ['regen']);
    roundPhase(w);
    internals(w).hit(slot(w, a), KINETIC, 2, -1);
    run(w, 2 * Math.ceil(w.content.rules.regenInterval * TICK_RATE) + 2);
    const snap = w.snapshot();
    expect(snap.v).toBe(5);
    expect(snap.units.regrown).toEqual([2]);
    const b = p2Arena([]);
    b.restore(JSON.parse(JSON.stringify(snap)));
    expect(snapJson(b)).toBe(snapJson(w));
  });
});

// ── F7 ──────────────────────────────────────────────────────────────────────────────────────
describe('F7: an Ore Extractor placed mid-round is paid pro-rata', () => {
  const X = 600;
  const Y = 300;
  function eco(seconds = 30): World {
    return arenaWith([oreDef()], (raw) => {
      raw.units!.push({
        id: 'walker',
        name: 'Walker',
        layerColor: '#123123',
        speed: 1280 / 60 / seconds,
        size: 10,
        visualKey: 'u-walker',
      });
      raw.roundSets![0]!.rounds = [1, 2, 3].map((round) => ({
        round,
        groups: [{ unit: 'walker', count: 1, spacing: 0 }],
      }));
    });
  }
  const st = (w: World, id: number) =>
    w.getTower(id)!.state.behaviors[0]!.state as unknown as EconomyState;
  function finishRound(w: World): number {
    let guard = 0;
    while (w.state.phase === 'round' && guard++ < 60 * 300) w.tick();
    return w.state.roundTick * DT;
  }

  it('placed halfway through a round: half the payouts at its end, full ones after', () => {
    const w = eco();
    exec(w, { type: 'startRound' });
    run(w, 15 * TICK_RATE);
    const id = placeAt(w, 'ore-extractor', X, Y);
    const late = st(w, id).late;
    expect(late).toBeGreaterThan(14.9);
    expect(st(w, id).pickups).toBe(0);
    run(w, 5 * TICK_RATE);
    expect(st(w, id).pickups).toBe(0); // no timed payouts while late
    const T = finishRound(w);
    expect(st(w, id).pickups).toBe(Math.floor((4 * (T - late)) / T + 0.5));
    expect(st(w, id).pickups).toBe(2);
    expect(st(w, id).late).toBe(-1);
    exec(w, { type: 'startRound' });
    finishRound(w);
    expect(st(w, id).pickups).toBe(2 + 4);
  });

  it('placed in the last moments of a round: nothing for that round', () => {
    const w = eco();
    exec(w, { type: 'startRound' });
    // the walker leaks after ~30 s: place one tick before it does
    let guard = 0;
    while (w.units.distance[0]! < 1280 - 30 && guard++ < 60 * 60) w.tick();
    const id = placeAt(w, 'ore-extractor', X, Y);
    finishRound(w);
    expect(st(w, id).pickups).toBe(0);
  });

  it('placed in the build phase it is never late (the short-round rule still pays in full)', () => {
    const w = eco(5);
    const id = placeAt(w, 'ore-extractor', X, Y);
    run(w, 2);
    expect(st(w, id).late).toBe(-1);
    exec(w, { type: 'startRound' });
    finishRound(w);
    expect(st(w, id).pickups).toBe(4);
  });
});

// ── F8 ──────────────────────────────────────────────────────────────────────────────────────
describe('F8: drone hunt lock, stagger after idle, pierce bound', () => {
  const TX = 600;
  const TY = 300;
  const droneState = (w: World) =>
    w.getTower(1)!.state.behaviors[0]!.state as unknown as DroneState;

  it('the hunt lock drops a unit that popped into an immune layer', () => {
    const w = arenaWith([
      droneDef((t) => Object.assign(mainOf(t), { patrol: 'hunt', interval: 1000 })),
    ]);
    placeAt(w, 'drone-bay', TX, TY);
    const cage = spawn(w, 'cage', TX); // pops into a kinetic-immune 'plated' (same id)
    w.tick();
    expect(droneState(w).target).toBe(cage);
    internals(w).hit(slot(w, cage), KINETIC, 1, -1);
    w.tick();
    expect(droneState(w).target).toBe(-1); // was kept until it left the range
  });

  it('reloads re-stagger after an idle: drone k waits k/n of an interval', () => {
    const w = arenaWith([
      droneDef((t) =>
        Object.assign(mainOf(t), { count: 4, patrol: 'orbit', range: 2000, interval: 1 }),
      ),
    ]);
    placeAt(w, 'drone-bay', TX, TY);
    run(w, 2 * TICK_RATE); // idle: every reload clamps to 0
    expect(droneState(w).cd).toEqual([0, 0, 0, 0]);
    expect(droneState(w).idle).toEqual([1, 1, 1, 1]);
    spawn(w, 'dummy', 300);
    const shots = collect(w, 'projectileFired');
    w.tick();
    expect(shots.length).toBe(1); // only drone 0 fires at once (was 4: lockstep)
    expect(droneState(w).cd.slice(1)).toEqual([0.25, 0.5, 0.75]);
    run(w, TICK_RATE);
    expect(shots.length).toBe(1 + 4);
  });

  it('pierceBound covers drone projectile specs', () => {
    const w = arenaWith([
      droneDef((t) => {
        (mainOf(t).projectile as Record<string, unknown>).pierce = 300;
      }),
    ]);
    expect(w.content.variants.pierceBound).toBeGreaterThanOrEqual(300);
  });
});
