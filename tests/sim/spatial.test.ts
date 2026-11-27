/**
 * Spatial grid (P1-01 deliverable 2), arithmetic trig, and the unit store's id-order invariant
 * that makes `indexOf` a binary search.
 */
import { describe, expect, it } from 'vitest';
import { BehaviorRegistry } from '@sim/behaviors/registry';
import type { BehaviorModule, BehaviorState } from '@sim/behaviors/types';
import { Rng } from '@sim/rng';
import { SpatialGrid, sortIndices } from '@sim/spatial';
import { internals } from '@sim/testing';
import { cosDeg, cosRad, sinDeg, sinRad } from '@sim/trig';
import { UnitStore } from '@sim/units';
import { arena, gun, placeAt, slot, spawn } from './combat-helpers';
import { run } from './helpers';

describe('SpatialGrid', () => {
  it('every point inside a query box is in one of the covered cells (incl. clamped off-grid points)', () => {
    const rng = new Rng(3);
    const n = 600;
    const xs = new Float64Array(n);
    const ys = new Float64Array(n);
    const alive = new Uint8Array(n).fill(1);
    for (let i = 0; i < n; i++) {
      xs[i] = rng.range(-100, 1380);
      ys[i] = rng.range(-100, 1000);
    }
    alive[7] = 0;
    const g = new SpatialGrid(1280, 900, 64, 16); // tiny capacity: must grow
    g.rebuild(xs, ys, alive, n);
    expect(g.builtCount).toBe(n);
    for (let q = 0; q < 200; q++) {
      const x0 = rng.range(-150, 1300);
      const y0 = rng.range(-150, 950);
      const x1 = x0 + rng.range(0, 400);
      const y1 = y0 + rng.range(0, 400);
      const got = new Set<number>();
      for (let r = g.row(y0); r <= g.row(y1); r++)
        for (let c = g.col(x0); c <= g.col(x1); c++) {
          const cell = r * g.cols + c;
          let prev = -1;
          for (let k = g.start[cell]!; k < g.start[cell + 1]!; k++) {
            expect(g.items[k]!).toBeGreaterThan(prev); // ascending within a cell
            prev = g.items[k]!;
            got.add(prev);
          }
        }
      for (let i = 0; i < n; i++) {
        const inBox = xs[i]! >= x0 && xs[i]! <= x1 && ys[i]! >= y0 && ys[i]! <= y1;
        if (inBox && alive[i]) expect(got.has(i)).toBe(true);
      }
      expect(got.has(7)).toBe(false); // dead slots are left out
    }
  });

  it('sortIndices sorts small and large ranges in place', () => {
    const rng = new Rng(5);
    for (const n of [0, 1, 2, 10, 16, 17, 100, 1000]) {
      const a = new Int32Array(n + 3).fill(-7);
      for (let i = 0; i < n; i++) a[i] = rng.int(0, 500);
      const want = Array.from(a.subarray(0, n)).sort((x, y) => x - y);
      sortIndices(a, n);
      expect(Array.from(a.subarray(0, n))).toEqual(want);
      expect(Array.from(a.subarray(n))).toEqual([-7, -7, -7]); // untouched past n
    }
  });
});

describe('queries through the grid match brute force', () => {
  /** Each tick: queryRadius + findTarget('close') at a seeded random point. */
  const sampler: BehaviorModule<'projectile', BehaviorState> = {
    kind: 'projectile',
    init: () => ({ got: [], close: -1, x: 0, y: 0, r: 0 }),
    update(def, s, self, ctx) {
      const x = ctx.rng.range(0, 1280);
      const y = ctx.rng.range(300, 600);
      const r = ctx.rng.range(10, 300);
      const out = new Int32Array(4096);
      const n = ctx.queryRadius(self, x, y, r, def.projectile.damage, out);
      s.got = Array.from(out.subarray(0, n), (i) => ctx.units.id[i] as number);
      const c = ctx.findTarget(self, x, y, r, 'close', def.projectile.damage);
      s.close = c < 0 ? -1 : (ctx.units.id[c] as number);
      s.x = x;
      s.y = y;
      s.r = r;
    },
  };

  it('queryRadius returns exactly the units in range, in store order, across many cells', () => {
    const w = arena((raw) => raw.towers!.push(gun('probe')), {
      behaviors: new BehaviorRegistry().register(sampler),
    });
    const rng = new Rng(11);
    for (let i = 0; i < 400; i++)
      spawn(w, i % 3 ? 'spark' : 'plated', rng.range(0, 1280), i % 5 ? [] : ['camo']);
    placeAt(w, 'probe', 640, 300);
    const u = w.units;
    for (let k = 0; k < 50; k++) {
      w.tick();
      const st = w.getTower(1)!.state.behaviors[0]!.state as {
        got: number[];
        close: number;
        x: number;
        y: number;
        r: number;
      };
      const want: number[] = [];
      let best = -1;
      let bestD = Infinity;
      for (let i = 0; i < u.count; i++) {
        const def = w.content.units[u.type[i]!]!;
        if (def.def.immunities.includes('kinetic') || u.mods[i]! & 1) continue; // immune or camo
        const dx = u.x[i]! - st.x;
        const dy = u.y[i]! - st.y;
        const reach = st.r + def.def.size;
        if (dx * dx + dy * dy > reach * reach) continue;
        want.push(u.id[i]!);
        if (dx * dx + dy * dy < bestD) {
          bestD = dx * dx + dy * dy;
          best = u.id[i]!;
        }
      }
      expect(st.got).toEqual(want);
      expect(st.close).toBe(best);
    }
  });

  it('units appended after the grid was built (extra children) are visible in the same tick', () => {
    // tower 1 pops a pair (appending a child); tower 2, later in the same tick, must see it
    const seen: number[] = [];
    let first = true;
    const m: BehaviorModule<'projectile', BehaviorState> = {
      kind: 'projectile',
      init: () => ({}),
      update(def, _s, self, ctx) {
        if (self.id === 1 && first) {
          first = false;
          ctx.damageUnit(
            self,
            ctx.findTarget(self, self.x, self.y, 500, 'first', null),
            def.projectile.damage,
            1,
          );
        } else if (self.id === 2 && !first && seen.length === 0) {
          const out = new Int32Array(8);
          const n = ctx.queryRadius(self, self.x, self.y, 500, null, out);
          for (let i = 0; i < n; i++) seen.push(ctx.units.id[out[i]!]!);
        }
      },
    };
    const w = arena(undefined, { behaviors: new BehaviorRegistry().register(m) });
    const pair = spawn(w, 'pair', 400);
    w.enqueue({ type: 'placeTower', towerType: 'pulse-turret', x: 400, y: 380 });
    w.enqueue({ type: 'placeTower', towerType: 'pulse-turret', x: 500, y: 380 });
    w.tick();
    expect(seen).toEqual([pair, pair + 1]);
  });
});

describe('unit store id order', () => {
  it('stays sorted by id through spawns, pops and compaction; indexOf is a binary search', () => {
    const w = arena();
    placeAt(w, 'pulse-turret', 300, 380);
    placeAt(w, 'pulse-turret', 700, 520);
    w.enqueue({ type: 'startRound' });
    for (let i = 0; i < 40; i++) spawn(w, i % 2 ? 'quad' : 'striker', i * 30);
    for (let t = 0; t < 1500; t++) {
      w.tick();
      const u = w.units;
      for (let i = 1; i < u.count; i++) expect(u.id[i]!).toBeGreaterThan(u.id[i - 1]!);
      if (u.count > 0) expect(u.indexOf(u.id[u.count - 1]!)).toBe(u.count - 1);
    }
  });

  it('indexOf: -1 for missing and dead ids', () => {
    const s = new UnitStore(4);
    for (let i = 0; i < 9; i++) s.add(10 + 2 * i, 0, 0, 0, 0, 1, 1, 0);
    expect([s.indexOf(10), s.indexOf(26), s.indexOf(11), s.indexOf(99)]).toEqual([0, 8, -1, -1]);
    s.kill(3);
    expect(s.indexOf(16)).toBe(-1);
  });

  it('prevX/prevY: last tick position; spawn position for a unit spawned this tick', () => {
    const w = arena();
    w.enqueue({ type: 'startRound' });
    w.tick();
    const u = w.units;
    const step = w.content.units[0]!.speedPx / 60;
    // spawned at x = 0 in step 3a, moved in step 7 of the same tick
    expect(u.prevX[0]).toBe(0);
    expect(u.x[0]).toBeCloseTo(step, 12);
    const x = u.x[0]!;
    run(w, 1);
    expect(u.prevX[0]).toBe(x);
    // restore sets prev = current
    const snap = w.snapshot();
    const r = arena();
    r.restore(snap);
    expect(r.units.prevX[0]).toBe(r.units.x[0]);
    void slot;
    void internals;
  });
});

describe('arithmetic trig', () => {
  it('matches Math.sin/cos to 1e-12 over a wide range', () => {
    for (let d = -1080; d <= 1080; d += 0.37) {
      const r = (d * Math.PI) / 180;
      expect(Math.abs(sinDeg(d) - Math.sin(r))).toBeLessThan(1e-12);
      expect(Math.abs(cosDeg(d) - Math.cos(r))).toBeLessThan(1e-12);
    }
    for (let r = -10; r <= 10; r += 0.01) {
      expect(Math.abs(sinRad(r) - Math.sin(r))).toBeLessThan(1e-12);
      expect(Math.abs(cosRad(r) - Math.cos(r))).toBeLessThan(1e-12);
    }
  });
});
