/**
 * G5-D1 safety net: `rules.liveUnitSoftCap`. At or above it, new spawns WAIT (round group
 * schedule held via `WorldState.spawnHold`, due trail spawns held); nothing is skipped, pops
 * still yield their children, and RBE / cash accounting stays exact. Range arena (x = distance).
 */
import { describe, expect, it } from 'vitest';
import { exampleP5Units } from '@data/examples';
import { rules } from '@data/rules';
import type { DamageSpec, GameContentInput, UnitDefInput } from '@data/schemas';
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

const SLOW: UnitDefInput = {
  id: 'slowpoke',
  name: 'Slowpoke',
  layerColor: '#446688',
  speed: 0.01,
  size: 10,
  visualKey: 'u-slowpoke',
};

/** Arena whose round 1 is 10 slow units 0.5 s apart, with soft cap `cap`. */
function capped(cap: number | undefined, edit?: (raw: GameContentInput) => void): World {
  return p2Arena([], (raw) => {
    raw.units!.push(copy(SLOW));
    raw.rules!.liveUnitSoftCap = cap;
    if (cap === undefined) delete raw.rules!.liveUnitSoftCap;
    const r1 = raw.roundSets![0]!.rounds.find((r) => r.round === 1)!;
    r1.groups = [{ unit: 'slowpoke', count: 10, spacing: 0.5 }];
    edit?.(raw);
  });
}

const live = (w: World): number => {
  let n = 0;
  for (let i = 0; i < w.units.count; i++) if (w.units.alive[i] === 1) n++;
  return n;
};

/** Pop every live unit (each is a 1-HP leaf). */
const popAll = (w: World): void => {
  for (let i = w.units.count - 1; i >= 0; i--)
    if (w.units.alive[i] === 1) internals(w).hit(i, KINETIC, 1, -1);
};

describe('G5-D1 live-unit soft cap', () => {
  it('standard rules ship a cap well above the balance matrix peak (a few hundred)', () => {
    expect(rules.liveUnitSoftCap).toBe(2500);
  });

  it('holds the round schedule at the cap, then resumes in order with the spacing kept', () => {
    const w = capped(5);
    const spawnTicks: number[] = [];
    w.events.on('unitSpawned', () => spawnTicks.push(w.state.tick));
    w.enqueue({ type: 'startRound' });
    run(w, 60 * 10);
    expect(live(w)).toBe(5);
    expect(spawnTicks).toHaveLength(5);
    expect(w.state.spawnHold).toBeGreaterThan(0);
    // free the cap: the rest arrive one by one, 0.5 s (30 ticks) apart, none skipped
    popAll(w);
    w.tick();
    while (w.state.phase === 'round' && w.state.tick < 60 * 60) {
      popAll(w);
      w.tick();
    }
    expect(w.state.phase).toBe('build');
    expect(spawnTicks).toHaveLength(10);
    const gaps = spawnTicks.slice(6).map((t, k) => t - spawnTicks[5 + k]!);
    expect(gaps).toEqual([30, 30, 30, 30]);
    // the next round starts with no hold (absent from the state again)
    w.enqueue({ type: 'startRound' });
    w.tick();
    expect(w.state.spawnHold).toBeUndefined();
  });

  it('pays the same cash and pops as an uncapped run (accounting stays exact)', () => {
    const play = (cap: number | undefined) => {
      const w = capped(cap);
      const pops = collect(w, 'layerPopped');
      w.enqueue({ type: 'startRound' });
      run(w, 60 * 4);
      while (w.state.phase === 'round' && w.state.tick < 60 * 60) {
        popAll(w);
        w.tick();
      }
      return { pops: pops.length, cash: w.state.cash, lives: w.state.lives };
    };
    expect(play(3)).toEqual(play(undefined));
  });

  it('is absent from snapshots that never hit it, and a held snapshot restores identically', () => {
    const free = capped(undefined);
    free.enqueue({ type: 'startRound' });
    run(free, 60 * 10);
    expect('spawnHold' in free.snapshot().state).toBe(false);

    const a = capped(4);
    a.enqueue({ type: 'startRound' });
    run(a, 60 * 4);
    const snap = JSON.parse(JSON.stringify(a.snapshot())) as ReturnType<World['snapshot']>;
    const b = capped(4);
    b.restore(snap);
    for (const w of [a, b]) {
      run(w, 60);
      popAll(w);
      run(w, 60 * 3);
    }
    expect(JSON.stringify(b.snapshot())).toBe(JSON.stringify(a.snapshot()));
  });

  it('holds due trail spawns while at the cap', () => {
    const w = capped(1, (raw) => raw.units!.push(...copy(exampleP5Units)));
    const hive = spawn(w, 'ex-hive', 600);
    expect(slot(w, hive)).toBeGreaterThanOrEqual(0);
    const trails = collect(w, 'unitSpawnTrail');
    roundPhase(w);
    run(w, 60 * 9); // two intervals due
    expect(trails).toHaveLength(0);
    expect(w.units.trailT[slot(w, hive)]).toBeCloseTo(4); // held at due, fires below the cap

    const free = capped(undefined, (raw) => raw.units!.push(...copy(exampleP5Units)));
    spawn(free, 'ex-hive', 600);
    const trails2 = collect(free, 'unitSpawnTrail');
    roundPhase(free);
    run(free, 60 * 9);
    expect(trails2.length).toBeGreaterThan(0);
  });
});
