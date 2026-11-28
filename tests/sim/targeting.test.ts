/**
 * Targeting (P1-01 deliverable 3): First / Last / Strong / Close through the spatial grid,
 * `targets` (ground/air), camo detection (+ grantCamo buff), immunities (+ bypass), range to the
 * unit's edge, ties, and the aim vector.
 */
import { describe, expect, it } from 'vitest';
import { TARGETING_MODES, type BehaviorDefOf, type TowerDefInput } from '@data/schemas';
import { BehaviorRegistry } from '@sim/behaviors/registry';
import { NO_UNIT, type BehaviorModule, type BehaviorState } from '@sim/behaviors/types';
import { internals } from '@sim/testing';
import { arena, gun, placeAt, spawn } from './combat-helpers';
import { proj } from './helpers';

/** Records, every tick, the unit id picked by each targeting mode. */
const probe: BehaviorModule<'projectile', BehaviorState> = {
  kind: 'projectile',
  init: () => ({ first: -1, last: -1, strong: -1, close: -1 }),
  update(def: BehaviorDefOf<'projectile'>, s, self, ctx) {
    for (const m of TARGETING_MODES) {
      const t = ctx.findTarget(
        self,
        self.x,
        self.y,
        def.range ?? self.loadout.range,
        m,
        def.projectile.damage,
      );
      s[m] = t === NO_UNIT ? -1 : (ctx.units.id[t] as number);
    }
  },
};
const probeWorld = (mutate?: (t: TowerDefInput) => void) =>
  arena((raw) => raw.towers!.push(gun('probe', mutate)), {
    behaviors: new BehaviorRegistry().register(probe),
  });
const picks = (w: ReturnType<typeof arena>, id: number) => {
  w.tick();
  return { ...w.getTower(id)!.state.behaviors[0]!.state };
};

describe('targeting modes', () => {
  it('first = least distance left, last = most, strong = most RBE (tie → first), close = nearest', () => {
    const w = probeWorld();
    const t = placeAt(w, 'probe', 400, 380); // range 160: x 240..560 on the lane (+ size)
    const a = spawn(w, 'spark', 260); // far behind, rbe 1
    const b = spawn(w, 'striker', 300); // rbe 3
    const c = spawn(w, 'striker', 350); // rbe 3, further along → strong tie goes to c
    const d = spawn(w, 'spark', 410); // closest to the tower
    const e = spawn(w, 'drone', 540); // furthest along
    spawn(w, 'spark', 700); // out of range
    expect(picks(w, t)).toEqual({ first: e, last: a, strong: c, close: d });
    void b;
  });

  it('range is measured to the unit edge (range + size)', () => {
    const w = probeWorld();
    const t = placeAt(w, 'probe', 400, 380);
    // tower range 160, spark size 10 → reach 170; the lane is 70 below the tower
    const dx = Math.sqrt(170 * 170 - 70 * 70);
    const inside = spawn(w, 'spark', 400 + dx - 0.01);
    spawn(w, 'spark', 400 - dx - 0.5);
    expect(picks(w, t).first).toBe(inside);
    expect(picks(w, t).last).toBe(inside);
  });

  it('remaining ties break by lowest unit id', () => {
    const w = probeWorld();
    const t = placeAt(w, 'probe', 400, 380);
    const a = spawn(w, 'spark', 400);
    spawn(w, 'spark', 400);
    expect(picks(w, t)).toEqual({ first: a, last: a, strong: a, close: a });
  });

  it('ground-only towers ignore flying units; air-only towers ignore ground units', () => {
    const ground = probeWorld((tw) => (tw.base.targets = 'ground'));
    const g = placeAt(ground, 'probe', 400, 300); // between the lanes (y 150 / 450)
    const air = spawn(ground, 'spark', 400, ['flying']);
    expect(picks(ground, g).first).toBe(-1);
    const onGround = spawn(ground, 'spark', 400);
    expect(picks(ground, g).first).toBe(onGround);

    const airOnly = probeWorld((tw) => (tw.base.targets = 'air'));
    const a = placeAt(airOnly, 'probe', 400, 300);
    spawn(airOnly, 'spark', 400);
    expect(picks(airOnly, a).first).toBe(-1);
    const fly = spawn(airOnly, 'spark', 400, ['flying']);
    expect(picks(airOnly, a).first).toBe(fly);
    void air;
  });

  it('camo needs camoDetection or a grantCamo buff', () => {
    const w = probeWorld();
    const t = placeAt(w, 'probe', 400, 380);
    const u = spawn(w, 'spark', 400, ['camo']);
    expect(picks(w, t).first).toBe(-1);
    internals(w).buffs(t).grantCamo = true;
    expect(picks(w, t).first).toBe(u);

    const det = probeWorld((tw) => (tw.base.camoDetection = true));
    const d = placeAt(det, 'probe', 400, 380);
    const v = spawn(det, 'spark', 400, ['camo']);
    expect(picks(det, d).first).toBe(v);
  });

  it('a tower never picks a unit its damage cannot hurt, unless it bypasses the immunity', () => {
    const w = probeWorld();
    const t = placeAt(w, 'probe', 400, 380);
    spawn(w, 'plated', 450);
    const s = spawn(w, 'spark', 300);
    expect(picks(w, t).first).toBe(s);

    const ap = probeWorld((tw) => {
      proj(tw.base.behaviors![0]).projectile.damage.bypassImmunity = ['kinetic'];
    });
    const a = placeAt(ap, 'probe', 400, 380);
    const p = spawn(ap, 'plated', 450);
    spawn(ap, 'spark', 300);
    expect(picks(ap, a).first).toBe(p);
  });
});

describe('aim vector (render facing without trig)', () => {
  it('the projectile behavior aims at its target: normalized (dx, dy) stored on the tower', () => {
    const w = arena();
    const t = placeAt(w, 'pulse-turret', 400, 380);
    expect([w.getTower(t)!.state.aimX, w.getTower(t)!.state.aimY]).toEqual([0, -1]);
    spawn(w, 'striker', 470); // (470, 450): dx 70, dy 70
    w.tick();
    const { aimX, aimY } = w.getTower(t)!.state;
    expect(aimX).toBeCloseTo(Math.SQRT1_2, 12);
    expect(aimY).toBeCloseTo(Math.SQRT1_2, 12);
  });
});
