/**
 * G2a F4: the four primitives, through their reference examples (src/data/examples/
 * missile-battery.ts, rail-hitscan.ts, volley-patterns.ts):
 *   F4.1 `splash.onHit` (Shockwave)       F4.2 `onImpact` / `onExpire` sub-munitions
 *   F4.3 `volley` on projectile + chain   F4.4 hitscan = `chain` jumps 0; Fragmentation
 */
import { describe, expect, it } from 'vitest';
import {
  exampleContentG2a,
  exampleMissileBattery,
  exampleRailHitscan,
  exampleVolleyPatterns,
} from '@data/examples';
import type { GameContentInput, TowerDefInput } from '@data/schemas';
import { validateAll } from '@data/validate';
import { TICK_RATE } from '@sim/constants';
import { STATUS_STUN } from '@sim/status';
import { internals } from '@sim/testing';
import type { World } from '@sim/world';
import { collect, placeAt, slot, spawn } from './combat-helpers';
import { copy, exec, run } from './helpers';
import { p2Arena, roundPhase } from './p2-01-helpers';

/** Arena with one example tower placed at (x, y), upgraded to `tiers`. Units don't move. */
function withTower(
  def: TowerDefInput,
  tiers: [number, number],
  x = 300,
  y = 520,
  mutate?: (c: GameContentInput) => void,
): { w: World; id: number } {
  const w = p2Arena([copy(def)], (raw) => {
    for (const u of raw.units!) u.speed = 0.0001; // effectively static units
    mutate?.(raw);
  });
  const id = placeAt(w, def.id, x, y);
  for (let p = 0 as 0 | 1; p <= 1; p++) {
    for (let t = 0; t < tiers[p]!; t++) {
      const r = exec(w, { type: 'upgradeTower', towerId: id, path: p });
      if (!r.ok) throw new Error(`upgrade ${def.id} path ${p}: ${r.reason}`);
    }
    if (p === 1) break;
  }
  return { w, id };
}

const ticksUntil = (w: World, pred: () => boolean, max = 600): number => {
  for (let i = 0; i < max; i++) {
    if (pred()) return i;
    w.tick();
  }
  throw new Error('never');
};

describe('G2a examples validate and compile at every tier', () => {
  it('validateAll accepts the G2a example bundle', () => {
    const r = validateAll(exampleContentG2a, { partial: true });
    expect(r.ok ? [] : r.errors).toEqual([]);
  });

  it('every legal tier combination of each example builds a world and runs', () => {
    for (const def of [exampleMissileBattery, exampleRailHitscan, exampleVolleyPatterns]) {
      for (const [a, b] of [
        [4, 2],
        [2, 4],
        [0, 0],
      ] as [number, number][]) {
        const { w } = withTower(def, [a, b]);
        spawn(w, 'spark', 300);
        roundPhase(w);
        run(w, 120);
      }
    }
  });

  it('a volley that does not end before the next interval is rejected by validateAll', () => {
    const bad = copy(exampleVolleyPatterns);
    (bad.base.behaviors![0] as { volley: object }).volley = { shots: 11, spacing: 0.1 };
    const c: GameContentInput = { ...copy(exampleContentG2a), towers: [bad] };
    const r = validateAll(c, { partial: true });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join('\n')).toMatch(/volley: \(shots - 1\) × spacing must be/);
  });
});

describe('F4.1 splash.onHit (Missile B4 Shockwave)', () => {
  it('every unit the blast catches is stunned; without B4 none is', () => {
    for (const tiers of [
      [0, 0],
      [0, 4],
    ] as [number, number][]) {
      const { w } = withTower(exampleMissileBattery, tiers);
      const ids = [290, 300, 310, 320].map((d) => spawn(w, 'tank', d));
      roundPhase(w);
      const pops = collect(w, 'projectileFired');
      ticksUntil(w, () => ids.some((u) => w.units.hp[slot(w, u)]! < 1000));
      void pops;
      const stunned = ids.map((u) => (w.statusMask[slot(w, u)]! & STATUS_STUN) !== 0);
      expect(stunned).toEqual(
        tiers[1] === 4 ? [true, true, true, true] : [false, false, false, false],
      );
    }
  });
});

describe('F4.2 sub-munitions', () => {
  it('Cluster Payload (A2): each direct hit releases a ring of bomblets that skip the unit hit', () => {
    const { w, id } = withTower(exampleMissileBattery, [2, 0]);
    const tank = spawn(w, 'tank', 300);
    roundPhase(w);
    const bomblet = w.projectileVisualKeys.indexOf('proj-bomblet');
    expect(bomblet).toBeGreaterThanOrEqual(0);
    const count = () => {
      let n = 0;
      for (let i = 0; i < w.projectiles.count; i++) if (w.projectiles.visual[i] === bomblet) n++;
      return n;
    };
    ticksUntil(w, () => count() > 0);
    expect(count()).toBe(6);
    for (let i = 0; i < w.projectiles.count; i++) {
      if (w.projectiles.visual[i] === bomblet) expect(w.projectiles.tower[i]).toBe(id);
    }
    run(w, 30); // the bomblets expire
    expect(count()).toBe(0);
    // the tank took the missile's 1 damage per hit, never a bomblet's (they copy the hit list)
    const hits = 1000 - w.units.hp[slot(w, tank)]!;
    const fired = w.getTower(id)!.state.pops; // tank never popped
    expect(fired).toBe(0);
    expect(Number.isInteger(hits)).toBe(true);
    expect(hits).toBeLessThanOrEqual(2); // 1 per missile that landed in these ticks
  });

  it('bomblets damage the units around the impact (credited to the tower)', () => {
    const { w, id } = withTower(exampleMissileBattery, [2, 0], 300, 520, (raw) => {
      // two bomblets, straight left and right along the lane (the missile flies up at the tank)
      const a2 = raw.towers!.find((t) => t.id === 'missile-example')!.paths[0]!.tiers[1]!;
      const sub = (a2.patch!.set as Record<string, Record<string, unknown>>)[
        'behaviors.main.projectile.onImpact'
      ]!;
      sub.count = 2;
      sub.spreadDeg = 180;
    });
    exec(w, { type: 'setTargeting', towerId: id, mode: 'strong' }); // aim at the tank
    spawn(w, 'tank', 300);
    // outside the missile splash (40 + size 10), inside a bomblet's flight (260 × 0.25 + 14)
    const sparks = [242, 358].map((d) => spawn(w, 'spark', d));
    roundPhase(w);
    run(w, 90);
    expect(sparks.map((u) => slot(w, u))).toEqual([-1, -1]);
    expect(w.getTower(id)!.state.pops).toBe(2);
  });

  it('onExpire (airburst): the shell bursts where its lifetime runs out, without a hit', () => {
    // flak range 220, shell flies 400 × 0.45 = 180 px: the unit 200 px away is never reached
    const { w } = withTower(exampleVolleyPatterns, [0, 0], 300, 650);
    spawn(w, 'tank', 300);
    roundPhase(w);
    const frag = w.projectileVisualKeys.indexOf('proj-flak-fragment');
    const count = () => {
      let n = 0;
      for (let i = 0; i < w.projectiles.count; i++) if (w.projectiles.visual[i] === frag) n++;
      return n;
    };
    const t = ticksUntil(w, () => count() > 0);
    expect(count()).toBe(8);
    expect(t).toBe(Math.round(0.45 * TICK_RATE));
  });
});

describe('F4.3 volley (Burst Fire)', () => {
  it('projectile volley: 2 shots per interval, spacing apart (rate-exact)', () => {
    const { w } = withTower(exampleVolleyPatterns, [0, 0]);
    spawn(w, 'dummy', 300);
    roundPhase(w);
    const fired: number[] = [];
    w.events.on('projectileFired', (e) => {
      if (e.behaviorId === 'main') fired.push(w.state.tick);
    });
    run(w, 2 * TICK_RATE + 1);
    const t0 = fired[0]!;
    // the rule-6 timer: the first interval after an idle is one tick short (cooldown starts at
    // -dt), then exactly 60 ticks; each volley shot follows its shot 1 by exactly 6 ticks
    expect(fired.slice(0, 5).map((t) => t - t0)).toEqual([0, 6, 59, 65, 119]);
  });

  it('chain volley (Rail B2 Burst Fire): 3 hitscan shots per interval', () => {
    const { w } = withTower(exampleRailHitscan, [0, 2]);
    spawn(w, 'dummy', 300);
    roundPhase(w);
    const zaps: number[] = [];
    w.events.on('towerFx', (e) => {
      if (e.fx === 'chain') zaps.push(w.state.tick);
    });
    const interval = 1.6 * 0.7;
    run(w, Math.ceil(interval * TICK_RATE) + 1);
    const t0 = zaps[0]!;
    // 0.12 s spacing = 7.2 ticks: shots at 0, 8 (7.2 → the tick after), 15 (14.4)
    expect(zaps.slice(0, 3).map((t) => t - t0)).toEqual([0, 8, 15]);
    expect(zaps.length).toBe(4); // the next interval's shot 1
  });

  it('a volley re-picks its target and drops the rest when nothing is left', () => {
    const { w } = withTower(exampleRailHitscan, [0, 2]);
    const a = spawn(w, 'spark', 300);
    const b = spawn(w, 'spark', 320);
    roundPhase(w);
    const zaps = collect(w, 'towerFx');
    run(w, 30);
    expect([slot(w, a), slot(w, b)]).toEqual([-1, -1]); // shot 1 → first, shot 2 → second
    expect(zaps.length).toBe(2); // shot 3 found nothing: dropped, not banked
    const st = w.towerList()[0]!.state.behaviors[0]!.state as { shotsLeft: number };
    expect(st.shotsLeft).toBe(0);
  });
});

describe('F4.4 hitscan + Fragmentation', () => {
  it('hitscan (chain jumps 0) hits exactly the Strong pick behind a closer unit', () => {
    const { w, id } = withTower(exampleRailHitscan, [0, 0], 300, 520);
    exec(w, { type: 'setTargeting', towerId: id, mode: 'strong' });
    const front = spawn(w, 'spark', 600); // further along the lane = "first"
    const tank = spawn(w, 'tank', 310);
    roundPhase(w);
    w.tick();
    expect(w.units.hp[slot(w, tank)]).toBe(999);
    expect(slot(w, front)).toBeGreaterThanOrEqual(0);
  });

  it('Fragmentation (Missile B2 = bypassImmunity blast on the main damage) hurts Void', () => {
    for (const tiers of [
      [0, 0],
      [0, 2],
    ] as [number, number][]) {
      const { w } = withTower(exampleMissileBattery, tiers);
      const v = spawn(w, 'void', 300);
      roundPhase(w);
      run(w, 120);
      expect(
        slot(w, v) === -1 || w.units.type[slot(w, v)] !== w.content.unitIndex.get('void'),
      ).toBe(tiers[1] === 2);
    }
    void internals;
  });
});
