/**
 * P4-03: regen runaway fix and the lives-regen cap.
 *
 * Regen rule (src/sim/modifiers.ts header): regen never undoes a split. A regen unit that pops
 * into 2+ children resets every resulting unit's ceiling (`origin`) to its own type, so a spawn
 * tree never holds more RBE than its round spawn. Before P4-03 a regen unit held in range and
 * popped about as fast as it regrew multiplied without bound (102k live units on Dustfall Hard).
 */
import { describe, expect, it } from 'vitest';
import { DamageSpecSchema } from '@data/schemas';
import { TICK_RATE } from '@sim/constants';
import { MOD_REGEN } from '@sim/masks';
import { internals } from '@sim/testing';
import type { World } from '@sim/world';
import { collect, slot, spawn } from './combat-helpers';
import { exec } from './helpers';
import { roundPhase } from './p2-01-helpers';
import { p3World, runRound } from './p3-02-helpers';
import { standardWorld } from './standard-harness';

const KINETIC = DamageSpecSchema.parse({ amount: 1, type: 'kinetic' });

/** Live RBE of every unit: what is left of the current layer + everything inside it. */
function liveRbe(w: World): number {
  let t = 0;
  for (let i = 0; i < w.units.count; i++) {
    if (!w.units.alive[i]) continue;
    t += w.content.units[w.units.type[i]!]!.childRbe + w.units.hp[i]!;
  }
  return t;
}

const fullRbe = (w: World, type: string): number => {
  const cu = w.content.units[w.content.unitIndex.get(type)!]!;
  return cu.childRbe + cu.def.hp;
};

/**
 * The adversary that caused the runaway: every unit stays put (a perfect freeze) and every
 * `popEvery` ticks each live unit loses exactly its current layer (no overkill, so the split
 * children survive and get a chance to regrow). Returns the peak live RBE and unit count.
 */
function holdAndPop(
  w: World,
  popEvery: number,
  seconds: number,
): { peakRbe: number; peakUnits: number; regrew: number } {
  const u = internals(w).units;
  const regrew = collect(w, 'unitRegrew');
  let peakRbe = liveRbe(w);
  let peakUnits = w.units.count;
  for (let t = 1; t <= seconds * TICK_RATE; t++) {
    for (let i = 0; i < u.count; i++) u.distance[i] = 400; // held
    if (t % popEvery === 0) {
      const n = u.count; // units spawned by these pops are hit next time
      for (let i = 0; i < n; i++) if (u.alive[i]) internals(w).hit(i, KINETIC, u.hp[i]!, -1);
    }
    w.tick();
    peakRbe = Math.max(peakRbe, liveRbe(w));
    peakUnits = Math.max(peakUnits, w.units.count);
  }
  return { peakRbe, peakUnits, regrew: regrew.length };
}

describe('P4-03 regen: a spawn tree never exceeds its origin RBE', () => {
  // Prism → 2 Hybrid → (Void + Cryo) → 2 Swarmer each → Racer → Striker → Drone → Spark
  for (const type of ['prism', 'hybrid', 'void', 'swarmer']) {
    for (const popSec of [0.5, 0.9, 1.1, 2.5]) {
      it(`${type}: held 60 s, popped one layer every ${popSec} s`, () => {
        const w = standardWorld();
        roundPhase(w);
        spawn(w, type, 400, ['regen']);
        const origin = fullRbe(w, type);
        const r = holdAndPop(w, Math.round(popSec * TICK_RATE), 60);
        expect(r.peakRbe).toBeLessThanOrEqual(origin);
        expect(r.peakUnits).toBeLessThanOrEqual(origin);
      });
    }
  }

  it('regen still restores a unit’s own single-child layers (Swarmer → Spark → Swarmer)', () => {
    const w = standardWorld();
    roundPhase(w);
    const id = spawn(w, 'swarmer', 400, ['regen']);
    internals(w).hit(slot(w, id), KINETIC, 4, -1); // swarmer → racer → striker → drone → spark
    expect(w.content.units[w.units.type[slot(w, id)]!]!.def.id).toBe('spark');
    for (let t = 0; t < 4 * w.content.rules.regenInterval * TICK_RATE + 4; t++) {
      internals(w).units.distance[slot(w, id)] = 400;
      w.tick();
    }
    expect(w.content.units[w.units.type[slot(w, id)]!]!.def.id).toBe('swarmer');
  });

  it('a split ends regrowth above it: both halves keep regen but cap at their own type', () => {
    const w = standardWorld();
    roundPhase(w);
    const spawned = collect(w, 'unitSpawned');
    const id = spawn(w, 'void', 400, ['regen']);
    internals(w).hit(slot(w, id), KINETIC, 1, -1); // void → 2 swarmers
    w.tick();
    const extra = spawned.find((e) => e.parentId === id)!.unitId as number;
    const swarmer = w.content.unitIndex.get('swarmer')!;
    for (const uid of [id, extra]) {
      expect(w.units.type[slot(w, uid)]).toBe(swarmer);
      expect(w.units.origin[slot(w, uid)]).toBe(swarmer);
      expect(w.units.mods[slot(w, uid)]! & MOD_REGEN).toBe(MOD_REGEN);
    }
    for (let t = 0; t < 5 * TICK_RATE; t++) {
      internals(w).units.distance.fill(400, 0, w.units.count);
      w.tick();
    }
    expect(w.units.type[slot(w, id)]).toBe(swarmer); // never back to a void
    expect(w.units.type[slot(w, extra)]).toBe(swarmer);
  });

  it('non-regen units keep the round origin (unchanged behavior, golden-safe)', () => {
    const w = standardWorld();
    roundPhase(w);
    const id = spawn(w, 'void', 400);
    internals(w).hit(slot(w, id), KINETIC, 1, -1);
    expect(w.units.origin[slot(w, id)]).toBe(w.content.unitIndex.get('void'));
  });

  it('the fixed rule is deterministic across a snapshot/restore mid-hold', () => {
    const a = standardWorld();
    roundPhase(a);
    spawn(a, 'prism', 400, ['regen']);
    holdAndPop(a, 50, 10);
    const snap = JSON.stringify(a.snapshot());
    const b = standardWorld();
    b.restore(JSON.parse(snap));
    holdAndPop(a, 50, 10);
    holdAndPop(b, 50, 10);
    expect(JSON.stringify(b.snapshot())).toBe(JSON.stringify(a.snapshot()));
  });
});

describe('P4-03 lives: Core regen stops at the starting lives', () => {
  /** The example round leaks; infiniteLives drops only the losses, so lives move by regen alone. */
  const NO_LEAK = { infiniteLives: true } as const;

  it('rules.livesRegenCap is startLives in the shipped rules', () => {
    expect(p3World().content.rules.livesRegenCap).toBe('startLives');
  });

  it('at full lives livesPerRound adds nothing; below it, it refills up to the start', () => {
    const w = p3World({ research: ['logistics-2'], rules: NO_LEAK });
    const start = w.state.lives;
    const lives = collect(w, 'livesChanged');
    exec(w, { type: 'startRound' });
    runRound(w);
    expect(lives.filter((e) => e.reason === 'research')).toEqual([]);
    expect(w.state.lives).toBe(start);
    internals(w).state.lives = start - 1;
    exec(w, { type: 'startRound' });
    runRound(w);
    expect(lives.filter((e) => e.reason === 'research')).toMatchObject([{ delta: 1 }]);
    expect(w.state.lives).toBe(start);
  });

  it('the cap includes research startLives and a challenge livesOverride', () => {
    const w = p3World({ research: ['logistics-2', 'logistics-3'], rules: NO_LEAK });
    const start = w.state.lives; // difficulty + 10
    internals(w).state.lives = start - 3;
    exec(w, { type: 'startRound' });
    runRound(w);
    expect(w.state.lives).toBe(start - 2); // +1 (still below the start)
    const o = p3World({ research: ['logistics-2'], rules: { ...NO_LEAK, livesOverride: 5 } });
    exec(o, { type: 'startRound' });
    runRound(o);
    expect(o.state.lives).toBe(5);
  });

  it('Shield Patch may exceed the start; regen then adds nothing and takes nothing', () => {
    const w = p3World({
      research: ['logistics-2'],
      supportDropInventory: { 'shield-patch': 1 },
      rules: NO_LEAK,
    });
    const start = w.state.lives;
    expect(exec(w, { type: 'useSupportDrop', dropId: 'shield-patch' }).ok).toBe(true);
    expect(w.state.lives).toBe(start + 25); // explicit +lives: uncapped
    exec(w, { type: 'startRound' });
    runRound(w);
    expect(w.state.lives).toBe(start + 25);
  });

  it("livesRegenCap: 'none' (or absent) keeps the old unbounded regen", () => {
    const w = p3World({ research: ['logistics-2'], rules: NO_LEAK }, (c) => {
      c.rules = { ...c.rules!, livesRegenCap: 'none' };
    });
    const start = w.state.lives;
    exec(w, { type: 'startRound' });
    runRound(w);
    expect(w.state.lives).toBe(start + 1);
  });
});
