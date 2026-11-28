/**
 * P2-01 deliverables 2–5: the `burst`, `chain`, `beam` and `rampBeam` behaviors.
 * Arena: ground lane y = 450 (x = distance), air lane y = 150. Units don't move in the build
 * phase, so most tests run there; `roundPhase` is used where time-based accrual matters.
 */
import { describe, expect, it } from 'vitest';
import type { BehaviorDefInput } from '@data/schemas';
import { exampleCryoEmitter, exampleLaserLance } from '@data/examples';
import { TICK_RATE } from '@sim/constants';
import { internals } from '@sim/testing';
import { collect, placeAt, slot, spawn } from './combat-helpers';
import { exec, run } from './helpers';
import { p2Arena, roundPhase, testTower, type TowerOpts } from './p2-01-helpers';

const one = (id: string, b: BehaviorDefInput, o: TowerOpts = {}) =>
  p2Arena([testTower(id, [b], o)]);
const hp = (w: ReturnType<typeof p2Arena>, id: number) => w.units.hp[slot(w, id)]!;

describe('burst (AoE pulse)', () => {
  const pulse = (o: Partial<BehaviorDefInput> = {}): BehaviorDefInput =>
    ({
      kind: 'burst',
      id: 'main',
      interval: 1,
      range: 100,
      damage: { amount: 1, type: 'cryo' },
      visualKey: 'fx',
      ...o,
    }) as BehaviorDefInput;

  it('hits every targetable unit in range once per pulse, ground-only via targets', () => {
    const w = one('b', pulse(), { targets: 'ground' });
    placeAt(w, 'b', 300, 520);
    const ids = [spawn(w, 'tank', 280), spawn(w, 'tank', 320), spawn(w, 'tank', 600)];
    const air = spawn(w, 'tank', 300, ['flying']);
    const fx = collect(w, 'towerFx');
    w.tick();
    expect(ids.map((id) => hp(w, id))).toEqual([999, 999, 1000]);
    expect(hp(w, air)).toBe(1000);
    expect(fx).toEqual([expect.objectContaining({ fx: 'burst', value: 100, towerId: 1 })]);
    // the reload is exact from the first pulse on (rule 6: the first pulse's tick counts)
    run(w, TICK_RATE - 2);
    expect(hp(w, ids[0]!)).toBe(999);
    run(w, 2);
    expect(hp(w, ids[0]!)).toBe(998);
  });

  it('pierce caps the units per pulse (store order); pierce buffs raise the cap', () => {
    const w = one('b', pulse({ pierce: 1 }));
    const t = placeAt(w, 'b', 300, 520);
    const a = spawn(w, 'tank', 280);
    const b = spawn(w, 'tank', 320);
    w.tick();
    expect([hp(w, a), hp(w, b)]).toEqual([999, 1000]);
    internals(w).buffs(t).pierceAdd = 1;
    run(w, TICK_RATE);
    expect([hp(w, a), hp(w, b)]).toEqual([998, 999]);
  });

  it('idles while nothing is in range (no banked pulses)', () => {
    const w = one('b', pulse());
    placeAt(w, 'b', 300, 520);
    run(w, 5 * TICK_RATE);
    const id = spawn(w, 'tank', 300);
    run(w, 3);
    expect(hp(w, id)).toBe(999);
  });

  it('Cryo example: freezes ground units; Deep Freeze pops 2 layers per pulse', () => {
    const w = p2Arena([exampleCryoEmitter]);
    placeAt(w, 'cryo-example', 300, 520);
    exec(w, { type: 'upgradeTower', towerId: 1, path: 0 });
    exec(w, { type: 'upgradeTower', towerId: 1, path: 0 }); // Deep Freeze
    const id = spawn(w, 'striker', 300);
    roundPhase(w);
    w.tick();
    expect(w.content.units[w.units.type[slot(w, id)]!]!.def.id).toBe('spark');
    run(w, 30);
    expect(w.units.distance[slot(w, id)]).toBe(300); // frozen
  });
});

describe('chain', () => {
  const chain = (o: Partial<BehaviorDefInput> = {}): BehaviorDefInput =>
    ({
      kind: 'chain',
      id: 'main',
      interval: 1,
      damage: { amount: 1, type: 'energy' },
      jumps: 3,
      jumpRadius: 50,
      visualKey: 'fx',
      ...o,
    }) as BehaviorDefInput;

  it('hits the target, then the closest unhit unit within jumpRadius each jump', () => {
    const w = one('c', chain(), { range: 100 });
    placeAt(w, 'c', 300, 520);
    const ids = [300, 340, 380, 450].map((d) => spawn(w, 'tank', d));
    const fx = collect(w, 'towerFx');
    w.tick();
    // 'first' = 380 (most progress in range), then 340, then 300; 450 is 150 px from 300
    expect(fx.map((e) => e.unitId)).toEqual([ids[2], ids[1], ids[0]]);
    expect(fx.map((e) => e.value)).toEqual([0, 1, 2]);
    expect(fx[0]).toMatchObject({ x0: 300, y0: 520, x1: 380, y1: 450 });
    expect(hp(w, ids[3]!)).toBe(1000);
  });

  it('falloff scales each jump; no unit is hit twice in one chain', () => {
    const w = one('c', chain({ damage: { amount: 8, type: 'energy' }, falloff: 0.5, jumps: 5 }));
    placeAt(w, 'c', 300, 520);
    const a = spawn(w, 'tank', 300);
    const b = spawn(w, 'tank', 330);
    w.tick();
    expect([hp(w, b), hp(w, a)]).toEqual([992, 996]);
  });

  it('never jumps to a child its own hit spawned (hit-list inheritance)', () => {
    const w = one('c', chain());
    placeAt(w, 'c', 300, 520);
    const id = spawn(w, 'pair', 300);
    const fx = collect(w, 'towerFx');
    w.tick();
    expect(fx.map((e) => e.unitId)).toEqual([id]);
    expect(w.units.count).toBe(2);
  });

  it('skips units the damage cannot hurt; pierce buffs add hits', () => {
    const w = one('c', chain({ jumps: 1 }));
    const t = placeAt(w, 'c', 300, 520);
    const a = spawn(w, 'tank', 300);
    spawn(w, 'grounded', 290); // energy-immune, closer than b
    const b = spawn(w, 'tank', 330);
    const c = spawn(w, 'tank', 360);
    w.tick();
    expect([hp(w, c), hp(w, b), hp(w, a)]).toEqual([999, 999, 1000]);
    internals(w).buffs(t).pierceAdd = 1;
    run(w, TICK_RATE);
    expect([hp(w, c), hp(w, b), hp(w, a)]).toEqual([998, 998, 999]);
  });

  it('is deterministic across runs and seeds', () => {
    const play = (seed: number) => {
      const w = p2Arena(
        [testTower('c', [chain({ jumps: 6, jumpRadius: 45 })])],
        undefined,
        {},
        seed,
      );
      placeAt(w, 'c', 400, 520);
      for (let i = 0; i < 12; i++) spawn(w, i % 3 === 0 ? 'striker' : 'pair', 330 + i * 13);
      const out: number[] = [];
      w.events.on('towerFx', (e) => out.push(e.unitId));
      run(w, 5 * TICK_RATE);
      return out.join(',');
    };
    expect(play(1)).toBe(play(1));
    expect(play(2)).toBe(play(1));
  });
});

describe('beam (line pierce)', () => {
  const beam = (o: Partial<BehaviorDefInput> = {}): BehaviorDefInput =>
    ({
      kind: 'beam',
      id: 'main',
      interval: 1,
      length: 600,
      width: 12,
      pierce: 5,
      damage: { amount: 1, type: 'energy' },
      visualKey: 'fx',
      ...o,
    }) as BehaviorDefInput;

  it('hits every unit the line touches, nearest first, up to pierce', () => {
    // tower straight below x = 300: the line runs up through the ground lane, then the air lane
    const w = one('r', beam(), { range: 200 });
    placeAt(w, 'r', 300, 600);
    const g = spawn(w, 'tank', 300);
    const off = spawn(w, 'tank', 270); // 30 px off the line (and not the 'first' target)
    const air = spawn(w, 'tank', 300, ['flying']);
    const fx = collect(w, 'towerFx');
    const pops = collect(w, 'layerPopped');
    w.tick();
    expect([hp(w, g), hp(w, off), hp(w, air)]).toEqual([999, 1000, 999]);
    expect(fx[0]).toMatchObject({ fx: 'beam', x0: 300, y0: 600, value: 12 });
    expect(fx[0]!.y1).toBeCloseTo(0, 9);
    expect(pops).toEqual([]);
  });

  it('pierce 1 stops at the nearest; immune units are skipped without using pierce', () => {
    const w = one('r', beam({ pierce: 1 }), { range: 500 }); // the air unit is the target
    placeAt(w, 'r', 300, 600);
    spawn(w, 'grounded', 300); // energy-immune, nearest: skipped
    const air = spawn(w, 'tank', 300, ['flying']);
    w.tick();
    expect(hp(w, air)).toBe(999);
  });
});

describe('rampBeam (Laser Lance)', () => {
  const lance = (o: Partial<BehaviorDefInput> = {}): BehaviorDefInput =>
    ({
      kind: 'rampBeam',
      id: 'main',
      interval: 0.5,
      damage: { amount: 1, type: 'energy' },
      rampTime: 1,
      maxScale: 5,
      visualKey: 'fx',
      ...o,
    }) as BehaviorDefInput;

  /** Damage of each hit on `id` over `ticks` ticks (round phase). */
  function hits(w: ReturnType<typeof p2Arena>, ids: number[], ticks: number) {
    const out: number[] = [];
    const last = new Map(ids.map((id) => [id, hp(w, id)]));
    for (let t = 0; t < ticks; t++) {
      w.tick();
      for (const id of ids) {
        if (slot(w, id) < 0) continue;
        const h = hp(w, id);
        const d = (last.get(id) ?? h) - h;
        if (d > 0) out.push(Math.round(d * 1000) / 1000);
        last.set(id, h);
      }
    }
    return out;
  }

  it('damage ramps from base to maxScale over rampTime on the same unit (round time)', () => {
    const w = one('l', lance());
    placeAt(w, 'l', 300, 520);
    const id = spawn(w, 'tank', 300);
    internals(w).state.phase = 'round';
    // units move in a round: make the tank stay in range for 2 s (speed 60 px/s from 300 → 420)
    const d = hits(w, [id], 2 * TICK_RATE);
    // first hit at held = 1 tick; later hits at 0.5 s steps, capped at 5×
    expect(d[0]).toBeCloseTo(1 + 4 / 60, 3);
    expect(d[1]).toBeCloseTo(1 + 4 * (31 / 60), 3);
    expect(d[2]).toBe(5);
    expect(d[3]).toBe(5);
  });

  it('does not ramp in the build phase (rule 7)', () => {
    const w = one('l', lance());
    placeAt(w, 'l', 300, 520);
    const id = spawn(w, 'tank', 300);
    const d = hits(w, [id], 2 * TICK_RATE);
    expect(d).toEqual([1, 1, 1, 1]);
  });

  it('the lock survives layer pops (same id); a new target resets the ramp', () => {
    const w = one('l', lance({ interval: 0.25 }));
    placeAt(w, 'l', 300, 520);
    const s = spawn(w, 'shell', 300); // 3 HP shell → spark
    const t = spawn(w, 'tank', 260);
    roundPhase(w);
    const fx = collect(w, 'towerFx');
    run(w, TICK_RATE);
    const onShell = fx.filter((e) => e.unitId === s).map((e) => e.value as number);
    expect(onShell.length).toBeGreaterThan(10);
    for (let i = 1; i < onShell.length; i++)
      expect(onShell[i]).toBeGreaterThanOrEqual(onShell[i - 1]!);
    expect(slot(w, s)).toBe(-1); // shell and its spark are gone: the beam moved to the tank
    const onTank = fx.filter((e) => e.unitId === t).map((e) => e.value as number);
    expect(onTank[0]).toBeLessThan(0.1);
  });

  it('Refractor: on a kill the beam keeps exactly retainOnKill of its ramp for the next target', () => {
    const w = one('l', lance({ interval: 0.1, retainOnKill: 0.5, rampTime: 0.5 }));
    placeAt(w, 'l', 300, 520);
    const shell = spawn(w, 'shell', 300);
    const t = spawn(w, 'tank', 250);
    roundPhase(w);
    const fx = collect(w, 'towerFx');
    run(w, TICK_RATE);
    // the shell's last ramp value is its held time at the killing hit (ramp is stepped before the hit)
    const onShell = fx.filter((e) => e.unitId === shell).map((e) => e.value as number);
    const atKill = onShell[onShell.length - 1]!;
    expect(atKill).toBeCloseTo(13 / TICK_RATE / 0.5, 6); // hits on ticks 1, 7, 13: dead with 13 ticks held
    // next tick the beam relocks on the tank: kept = 0.5 × held, plus one tick of ramp
    const first = fx.find((e) => e.unitId === t)!;
    expect(first.value as number).toBeCloseTo(0.5 * atKill + 1 / TICK_RATE / 0.5, 6);
  });

  it('Refractor: a beam that finds no target the tick after a kill drops its carry to 0', () => {
    const w = one('l', lance({ interval: 0.1, retainOnKill: 0.5, rampTime: 0.5 }));
    placeAt(w, 'l', 300, 520);
    spawn(w, 'shell', 300);
    roundPhase(w);
    run(w, TICK_RATE); // the shell is dead, the beam is free and finds nothing
    const t = spawn(w, 'tank', 250);
    const fx = collect(w, 'towerFx');
    run(w, 2);
    const first = fx.find((e) => e.unitId === t)!;
    expect(first.value as number).toBeCloseTo(1 / TICK_RATE / 0.5, 6);
  });

  it('two beams with one unit in range: one beam fires, nothing cross-boosts it', () => {
    const w = one('l', lance({ beams: 2, crossBoost: 1 }));
    placeAt(w, 'l', 300, 520);
    const a = spawn(w, 'tank', 300);
    roundPhase(w);
    const fx = collect(w, 'towerFx');
    run(w, 2 * TICK_RATE);
    expect(new Set(fx.map((e) => e.unitId))).toEqual(new Set([a]));
    expect(fx.filter((e) => e.unitId === a).length).toBe(2 * TICK_RATE); // one beam, one fx a tick
    const before = hp(w, a);
    run(w, TICK_RATE / 2);
    // one hit per interval at full ramp: 5 × (1 + 1 × 0) = 5, not 10
    expect(before - hp(w, a)).toBe(5);
  });

  it('beams lock different units; crossBoost multiplies by the other beams’ ramp', () => {
    const w = one('l', lance({ beams: 2, crossBoost: 1 }));
    placeAt(w, 'l', 300, 520);
    const a = spawn(w, 'tank', 290);
    const b = spawn(w, 'tank', 310);
    roundPhase(w);
    const fx = collect(w, 'towerFx');
    w.tick();
    expect(new Set(fx.map((e) => e.unitId))).toEqual(new Set([a, b]));
    run(w, 2 * TICK_RATE);
    const before = [hp(w, a), hp(w, b)];
    run(w, TICK_RATE / 2);
    // both at full ramp: 5 × (1 + 1 × 1) = 10 per hit
    expect(before[0]! - hp(w, a)).toBe(10);
    expect(before[1]! - hp(w, b)).toBe(10);
  });

  it('Lance example: Solar Lance (fill-ramp signal) gives instant full ramp × overdriveMul', () => {
    const w = p2Arena([exampleLaserLance]);
    placeAt(w, 'lance-example', 300, 520);
    for (let i = 0; i < 4; i++) exec(w, { type: 'upgradeTower', towerId: 1, path: 0 });
    const id = spawn(w, 'tank', 300);
    roundPhase(w);
    w.tick(); // lock
    expect(exec(w, { type: 'useAbility', towerId: 1, abilityId: 'solar' }).ok).toBe(true);
    const before = hp(w, id);
    run(w, 12); // one hit (interval 0.2 s)
    // maxScale 8 + 4 = 12, × overdriveMul 2 = 24 per hit at full ramp
    expect(before - hp(w, id)).toBe(24);
    const st = w.getTower(1)!.state.behaviors[0]!.state as { overdrive: number };
    expect(st.overdrive).toBeGreaterThan(9);
  });
});
