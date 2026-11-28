/**
 * G1 review fixes (docs/reviews/G1.md, docs/tasks/G1-fix-opus.md). Each block reproduces the
 * reviewer's probe case and asserts the fixed behaviour.
 *
 *   F2  splash skips the children its own direct hit spawned
 *   F3  a homing shot stops steering once it has hit its target (flies on with spare pierce)
 *   F4  the hit-list ring is sized from the content; dense stacks are hit once per unit
 *   F5  `unitLeaked` carries x/y/lane; `ctx.scratch` buffers (behavior rule 1)
 */
import { describe, expect, it } from 'vitest';
import type { BehaviorDefOf, ProjectileSpecInput, TowerDefInput } from '@data/schemas';
import { BehaviorRegistry } from '@sim/behaviors/registry';
import {
  NO_UNIT,
  SCRATCH_SLOTS,
  type BehaviorModule,
  type BehaviorState,
} from '@sim/behaviors/types';
import { HIT_LIST_MAX, HIT_LIST_MIN } from '@sim/constants';
import { hitListCapFor, type CompiledUnit } from '@sim/content';
import { ProjectileStore } from '@sim/projectiles';
import { internals } from '@sim/testing';
import { arena, collect, gun, placeAt, spawn } from './combat-helpers';
import { proj, run } from './helpers';

const LANE_Y = 450;

/** Fires ONE projectile on its first update from (self.x, LANE_Y) along (dirX, 0). */
function shooter(dirX = 1, mode: 'first' | 'last' = 'first') {
  const m: BehaviorModule<'projectile', BehaviorState> = {
    kind: 'projectile',
    init: () => ({ shots: 0 }),
    update(def: BehaviorDefOf<'projectile'>, s, self, ctx) {
      if ((s.shots as number) > 0) return;
      s.shots = 1;
      const t = ctx.findTarget(self, self.x, self.y, 10000, mode, null);
      const homing = t === NO_UNIT ? -1 : (ctx.units.id[t] as number);
      ctx.fireProjectile(self, def.id, def.projectile, self.x, LANE_Y, dirX, 0, homing);
    },
  };
  return m;
}

function range(
  spec: Partial<ProjectileSpecInput>,
  module: BehaviorModule<'projectile', BehaviorState> = shooter(),
  patch?: (t: TowerDefInput) => void,
) {
  return arena(
    (raw) =>
      raw.towers!.push(
        gun('gun', (t) => {
          Object.assign(proj(t.base.behaviors![0]).projectile, spec);
          patch?.(t);
        }),
      ),
    { behaviors: new BehaviorRegistry().register(module) },
  );
}

describe('F2: splash never hits the children its own direct hit spawned', () => {
  const blast = {
    pierce: 1,
    lifetime: 2,
    splash: { radius: 40, pierce: 8 },
  } satisfies Partial<ProjectileSpecInput>;

  it("Fable's case: one shot (pierce 1, splash 40/8) at a lone quad leaves all 4 sparks", () => {
    const w = range(blast);
    placeAt(w, 'gun', 400, 380);
    const quad = spawn(w, 'quad', 500);
    const pops = collect(w, 'layerPopped');
    run(w, 30);
    expect(pops.map((e) => e.unitId)).toEqual([quad]); // only the direct hit popped
    expect(w.units.count).toBe(4);
    for (let i = 0; i < 4; i++) expect(w.units.type[i]).toBe(w.content.unitIndex.get('spark'));
  });

  it('same result as the shot without splash (siblings are treated alike)', () => {
    const w = range({ pierce: 1, lifetime: 2 });
    placeAt(w, 'gun', 400, 380);
    spawn(w, 'quad', 500);
    run(w, 30);
    expect(w.units.count).toBe(4);
  });

  it('splash still hits units that were there before the shot landed, incl. their layers', () => {
    const w = range(blast);
    placeAt(w, 'gun', 400, 380);
    const quad = spawn(w, 'quad', 500);
    const a = spawn(w, 'spark', 515);
    const b = spawn(w, 'pair', 525); // splash pops it; its own children are the splash's
    const pops = collect(w, 'layerPopped');
    run(w, 30);
    expect(pops.map((e) => e.unitId)).toEqual([quad, a, b]);
    // 4 sparks of the quad + 2 of the pair survive; nothing popped twice
    expect(w.units.count).toBe(6);
  });

  it("a later direct hit may splash an earlier hit's children (the rule is per hit)", () => {
    // pierce 2, splash radius 30 (reach 40 to a spark): hit 1 = the quad at 500 (its sparks at
    // 494..503 are recorded in the hit list; the spark at 542 is out of its splash). Hit 2 = the
    // spark at 542, whose splash reaches the quad's spark at 503: for hit 2 it is a unit that
    // was already there, so it pops.
    const w = range({ ...blast, pierce: 2, splash: { radius: 30, pierce: 8 } });
    placeAt(w, 'gun', 400, 380);
    const quad = spawn(w, 'quad', 500);
    const behind = spawn(w, 'spark', 542);
    const pops = collect(w, 'layerPopped');
    run(w, 30);
    expect(pops.map((e) => e.unitId).slice(0, 2)).toEqual([quad, behind]);
    expect(pops.map((e) => [e.unitType, e.x])).toEqual([
      ['quad', 500],
      ['spark', 542],
      ['spark', 503],
    ]);
    expect(w.units.count).toBe(3);
  });
});

describe('F3: homing stops steering at its target once it has hit it', () => {
  it("Fable's case: homing pierce 3 hits its target, then flies on and hits the unit behind it", () => {
    // fires LEFT from x 700; the target (first = most advanced) is the shell at 600, the spark
    // at 500 is behind it along the shot
    const w = range({ homing: true, pierce: 3, speed: 300, lifetime: 3 }, shooter(-1));
    const shell = spawn(w, 'shell', 600);
    const behind = spawn(w, 'spark', 500);
    placeAt(w, 'gun', 700, 380);
    const p = internals(w).projectiles;
    expect(p.homing[0]).toBe(shell);
    const pops = collect(w, 'layerPopped');
    run(w, 2 * 60);
    expect(w.units.hp[w.units.indexOf(shell)]).toBe(2); // hit once, not parked on
    expect(pops.map((e) => e.unitId)).toEqual([behind]);
  });

  it('after the hit it keeps its direction and has homing cleared (no retarget)', () => {
    const w = range({ homing: true, pierce: 3, speed: 300, lifetime: 3 }, shooter(-1));
    spawn(w, 'shell', 600);
    placeAt(w, 'gun', 700, 380);
    const p = internals(w).projectiles;
    run(w, 25); // 100 px: hit at about tick 19
    expect(p.count).toBe(1);
    expect(p.homing[0]).toBe(-1);
    expect(p.pierce[0]).toBe(2);
    const [dx, dy, x] = [p.dirX[0]!, p.dirY[0]!, p.x[0]!];
    run(w, 10);
    expect([p.dirX[0], p.dirY[0]]).toEqual([dx, dy]);
    expect(p.x[0]).toBeLessThan(x - 40); // moving on, not parked at the shell (600, 450)
  });
});

describe('F4: hit-list ring sized from the content', () => {
  it('a pierce-100 slow shot through 80 shells stacked within 4 px hits each exactly once', () => {
    for (const n of [20, 40, 80]) {
      const w = range({ pierce: 100, speed: 60, lifetime: 4 });
      placeAt(w, 'gun', 460, 380);
      const ids: number[] = [];
      for (let k = 0; k < n; k++) ids.push(spawn(w, 'shell', 500 + (k % 5)));
      run(w, 3 * 60);
      for (const id of ids) expect(w.units.hp[w.units.indexOf(id)]).toBe(2);
      const p = internals(w).projectiles;
      expect(p.count).toBe(1);
      expect(p.pierce[0]).toBe(100 - n);
    }
  });

  it('the world ring size comes from the largest pierce × fan-out, within the bounds', () => {
    const w = range({ pierce: 100 });
    expect(w.content.hitListCap).toBe(HIT_LIST_MAX); // 100 × 4 (quad) clamped
    expect(internals(w).projectiles.hitCap).toBe(w.content.hitListCap);
  });

  it('hitListCapFor: pierce × max leaf count, clamped to [MIN, MAX]', () => {
    const spec = (pierce: number) => ({ pierce }) as never;
    const unit = (children: { type: number; count: number }[]) =>
      ({ children }) as unknown as CompiledUnit;
    const leaf = unit([]);
    const pair = unit([{ type: 0, count: 2 }]);
    const pairOfPairs = unit([{ type: 1, count: 2 }]); // 4 leaves
    expect(hitListCapFor([spec(3)], [leaf])).toBe(HIT_LIST_MIN);
    expect(hitListCapFor([spec(40)], [leaf])).toBe(40);
    expect(hitListCapFor([spec(10), spec(20)], [leaf, pair, pairOfPairs])).toBe(80);
    expect(hitListCapFor([spec(1000)], [leaf])).toBe(HIT_LIST_MAX);
    expect(hitListCapFor([], [])).toBe(HIT_LIST_MIN);
  });

  it('past the cap the ring forgets the oldest id (bounded fallback); compact keeps entries', () => {
    const s = new ProjectileStore(2, 4);
    s.add(1);
    const j = s.add(2);
    for (let k = 1; k <= 6; k++) s.addHit(j, 100 + k);
    expect([101, 102].map((id) => s.hasHit(j, id))).toEqual([false, false]);
    expect([103, 104, 105, 106].every((id) => s.hasHit(j, id))).toBe(true);
    s.kill(0);
    s.compact();
    expect(s.count).toBe(1);
    expect([103, 104, 105, 106].every((id) => s.hasHit(0, id))).toBe(true);
    const snap = JSON.parse(JSON.stringify(s.snapshot()));
    const r = new ProjectileStore(1, 4);
    r.restore(snap);
    expect([103, 104, 105, 106].every((id) => r.hasHit(0, id))).toBe(true);
    expect(() => new ProjectileStore(1, 2).restore(snap)).toThrow(/exceeds the cap/);
  });
});

describe('F5: unitLeaked has the lane exit and lane id', () => {
  it('ground and air leaks report their own lane exit', () => {
    const w = arena();
    const leaks = collect(w, 'unitLeaked');
    w.enqueue({ type: 'startRound' });
    w.tick();
    const g = spawn(w, 'spark', 1279);
    const a = spawn(w, 'spark', 1279, ['flying']);
    run(w, 10);
    const byId = (id: number) => leaks.find((e) => e.unitId === id);
    expect(byId(g)).toMatchObject({ lane: 'ground-0', x: 1280, y: 450, unitType: 'spark' });
    expect(byId(a)).toMatchObject({ lane: 'air', x: 1280, y: 150, unitType: 'spark' });
  });
});

describe('F5: ctx.scratch (behavior rule 1)', () => {
  it('returns world-owned buffers per slot that grow and are reused, and rejects bad slots', () => {
    const seen: Int32Array[] = [];
    let counted = -1;
    let threw = '';
    const probe: BehaviorModule<'projectile', BehaviorState> = {
      kind: 'projectile',
      init: () => ({}),
      update(_def, _s, self, ctx) {
        const a = ctx.scratch(0, ctx.units.count);
        const b = ctx.scratch(1, 10);
        const big = ctx.scratch(0, 5000);
        const again = ctx.scratch(0, 3);
        seen.push(a, b, big, again);
        counted = ctx.queryRadius(self, self.x, self.y, 10000, null, again);
        try {
          ctx.scratch(SCRATCH_SLOTS, 1);
        } catch (e) {
          threw = (e as Error).message;
        }
      },
    };
    const w = arena(undefined, { behaviors: new BehaviorRegistry().register(probe) });
    for (let k = 0; k < 3; k++) spawn(w, 'spark', 400 + k * 20);
    placeAt(w, 'pulse-turret', 400, 380);
    const [a, b, big, again] = seen;
    expect(a).not.toBe(b);
    expect(big!.length).toBeGreaterThanOrEqual(5000);
    expect(again).toBe(big); // reused, never shrunk
    expect(counted).toBe(3);
    expect(threw).toMatch(/outside/);
    w.tick();
    expect(seen[4]).toBe(big); // same buffer on the next tick: no per-tick allocation
    expect(seen[5]).toBe(b);
  });
});
