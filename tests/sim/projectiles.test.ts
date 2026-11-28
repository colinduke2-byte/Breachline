/**
 * Projectiles (P1-01 deliverable 4): motion, lifetime, pierce, the per-projectile hit list
 * (incl. extra children inheriting it, G0 F7), swept collision, homing, fan spread, splash,
 * onHit, domain/camo/immunity collision rules, snapshot mid-flight, and the pool.
 */
import { describe, expect, it } from 'vitest';
import type { BehaviorDefOf, ProjectileSpecInput, TowerDefInput } from '@data/schemas';
import { BehaviorRegistry } from '@sim/behaviors/registry';
import { NO_UNIT, type BehaviorModule, type BehaviorState } from '@sim/behaviors/types';
import { createDefaultRegistry } from '@sim/behaviors';
import { TICK_RATE } from '@sim/constants';
import { internals } from '@sim/testing';
import { arena, collect, gun, placeAt, slot, spawn } from './combat-helpers';
import { copy, run, P } from './helpers';

const LANE_Y = 450;

/**
 * Fires ONE projectile on its first update, from (self.x, LANE_Y + dy0) along (dirX, dirY) read
 * from the tower position: the tower's x is the muzzle x. `homing` = the first unit found.
 */
function shooter(dirX = 1, dirY = 0, y = LANE_Y): BehaviorModule<'projectile', BehaviorState> {
  return {
    kind: 'projectile',
    init: () => ({ shots: 0 }),
    update(def: BehaviorDefOf<'projectile'>, s, self, ctx) {
      if ((s.shots as number) > 0) return;
      s.shots = 1;
      const t = ctx.findTarget(self, self.x, self.y, 10000, 'first', null);
      const homing = t === NO_UNIT ? -1 : (ctx.units.id[t] as number);
      ctx.fireProjectile(self, def.id, def.projectile, self.x, y, dirX, dirY, homing);
    },
  };
}

/** Arena with one 'gun' tower whose projectile is `spec`, driven by `module`. */
function range(
  spec: Partial<ProjectileSpecInput>,
  module = shooter(),
  patch?: (t: TowerDefInput) => void,
) {
  const w = arena(
    (raw) =>
      raw.towers!.push(
        gun('gun', (t) => {
          Object.assign(t.base.behaviors!.map(P)[0]!.projectile, spec);
          patch?.(t);
        }),
      ),
    { behaviors: new BehaviorRegistry().register(module) },
  );
  return w;
}

const popsOf = (w: ReturnType<typeof arena>) => collect(w, 'layerPopped');

describe('motion and lifetime', () => {
  it('moves speed × dt per tick from the muzzle; prev = last tick; expires after lifetime', () => {
    const w = range({ speed: 600, lifetime: 0.4 });
    const fired = collect(w, 'projectileFired');
    placeAt(w, 'gun', 100, 380); // placed (step 1), fired (step 5), moved once (step 6)
    const p = w.projectiles;
    expect(fired).toEqual([
      expect.objectContaining({
        x: 100,
        y: LANE_Y,
        dirX: 1,
        dirY: 0,
        behaviorId: 'main',
        visualKey: 'proj-pulse',
      }),
    ]);
    expect([p.count, p.prevX[0], p.x[0], p.y[0]]).toEqual([1, 100, 110, LANE_Y]);
    expect(w.projectileVisualKeys[p.visual[0]!]).toBe('proj-pulse');
    w.tick();
    expect([p.prevX[0], p.x[0]]).toEqual([110, 120]);
    run(w, 0.4 * TICK_RATE - 3);
    expect(p.count).toBe(1); // 23 moves
    w.tick();
    expect(p.count).toBe(0); // the 24th move used up 0.4 s
  });
});

describe('pierce and hit tracking', () => {
  it('hits units in order along its path until pierce runs out', () => {
    const w = range({ pierce: 3, lifetime: 2 });
    placeAt(w, 'gun', 400, 380);
    const ids = [500, 520, 540, 560, 580].map((d) => spawn(w, 'spark', d));
    const pops = popsOf(w);
    run(w, 30);
    expect(pops.map((e) => e.unitId)).toEqual(ids.slice(0, 3));
    expect(w.units.count).toBe(2);
    expect(w.projectiles.count).toBe(0);
  });

  it('never hits the same unit twice, even while overlapping it for many ticks', () => {
    const w = range({ speed: 60, pierce: 5, lifetime: 2 });
    placeAt(w, 'gun', 470, 380);
    spawn(w, 'shell', 500);
    run(w, 100);
    expect(w.units.hp[0]).toBe(2);
  });

  it('F7: extra children inherit the hit list; the in-place child keeps the parent id', () => {
    const w = range({ pierce: 10, lifetime: 2 });
    placeAt(w, 'gun', 400, 380);
    const pair = spawn(w, 'pair', 500);
    const far = spawn(w, 'spark', 700);
    const pops = popsOf(w);
    run(w, 40);
    expect(pops.map((e) => e.unitId)).toEqual([pair, far]);
    expect(w.units.count).toBe(2); // both children of the pair survive
    expect(w.units.id[0]).toBe(pair);
  });

  it('without the inherited hit list the sibling ahead would be hit (control: a fresh unit there is)', () => {
    const w = range({ pierce: 10, lifetime: 2 });
    placeAt(w, 'gun', 400, 380);
    const a = spawn(w, 'spark', 500);
    const b = spawn(w, 'spark', 506);
    const pops = popsOf(w);
    run(w, 40);
    expect(pops.map((e) => e.unitId)).toEqual([a, b]);
  });
});

describe('collision', () => {
  it('is swept: a 100 px/tick shot cannot tunnel through a 10 px unit', () => {
    const w = range({ speed: 6000, lifetime: 0.5 });
    placeAt(w, 'gun', 400, 380);
    spawn(w, 'spark', 555); // the shot is at 500 then 600: neither end point is close enough
    run(w, 5);
    expect(w.units.count).toBe(0);
  });

  it('passes through units it cannot damage (immune) and hits the one behind', () => {
    const w = range({ pierce: 1, lifetime: 2 });
    placeAt(w, 'gun', 400, 380);
    spawn(w, 'plated', 500);
    const s = spawn(w, 'spark', 560);
    const pops = popsOf(w);
    run(w, 40);
    expect(pops.map((e) => e.unitId)).toEqual([s]);
  });

  it('hits camo units in its path even without camo detection (camo only blocks targeting)', () => {
    const w = range({ lifetime: 2 });
    placeAt(w, 'gun', 400, 380);
    spawn(w, 'spark', 500, ['camo']);
    run(w, 40);
    expect(w.units.count).toBe(0);
  });

  it("ground-only shots fly over flying units; 'both' shots hit them", () => {
    for (const targets of ['ground', 'both'] as const) {
      const w = range({ lifetime: 2 }, shooter(1, 0, 150), (t) => (t.base.targets = targets));
      placeAt(w, 'gun', 400, 300);
      spawn(w, 'spark', 500, ['flying']);
      run(w, 40);
      expect(w.units.count).toBe(targets === 'ground' ? 1 : 0);
    }
  });
});

describe('homing', () => {
  it('steers toward its unit every tick; a non-homing shot fired the same way misses', () => {
    for (const homing of [true, false]) {
      const w = range({ homing, speed: 300, lifetime: 3 }, shooter(0, -1));
      spawn(w, 'spark', 600);
      placeAt(w, 'gun', 400, 380); // fires straight up at once
      run(w, 3 * TICK_RATE);
      expect(w.units.count).toBe(homing ? 0 : 1);
    }
  });

  it('flies straight on when its unit is gone', () => {
    const w = range({ homing: true, speed: 300, lifetime: 3 }, shooter(0, -1));
    const u = spawn(w, 'spark', 600);
    placeAt(w, 'gun', 400, 380);
    run(w, 2);
    internals(w).hit(
      slot(w, u),
      w.getTower(1)!.loadout.behaviors.map(P)[0]!.projectile.damage,
      1,
      -1,
    );
    run(w, 5);
    const p = w.projectiles;
    expect(p.count).toBe(1);
    const dx = p.dirX[0]!;
    const dy = p.dirY[0]!;
    run(w, 5);
    expect([p.dirX[0], p.dirY[0]]).toEqual([dx, dy]);
  });
});

describe('volleys (projectile behavior)', () => {
  const dirs = (count: number, spreadDeg: number) => {
    const w = arena((raw) =>
      raw.towers!.push(
        gun('fan', (t) => {
          Object.assign(t.base.behaviors![0]!, { count, spreadDeg });
        }),
      ),
    );
    placeAt(w, 'fan', 400, 380);
    spawn(w, 'striker', 400); // straight below: aim (0, 1)
    const fired = collect(w, 'projectileFired');
    w.tick();
    return fired.map((e) => [e.dirX as number, e.dirY as number]);
  };

  it('count 3 over 30° fans -15°, 0, +15° around the aim', () => {
    const d = dirs(3, 30);
    const c = Math.cos((15 * Math.PI) / 180);
    const s = Math.sin((15 * Math.PI) / 180);
    const expected = [
      [s, c],
      [0, 1],
      [-s, c],
    ];
    d.forEach(([x, y], i) => {
      expect(x).toBeCloseTo(expected[i]![0]!, 12);
      expect(y).toBeCloseTo(expected[i]![1]!, 12);
    });
  });

  it('spreadDeg 360 fires a full ring, the first shot at the target', () => {
    const d = dirs(4, 360);
    const expected = [
      [0, 1],
      [-1, 0],
      [0, -1],
      [1, 0],
    ];
    d.forEach(([x, y], i) => {
      expect(x).toBeCloseTo(expected[i]![0]!, 12);
      expect(y).toBeCloseTo(expected[i]![1]!, 12);
    });
  });
});

describe('splash and onHit', () => {
  it('splash hits up to splash.pierce OTHER units in store order, skipping immune ones', () => {
    const w = range({
      pierce: 1,
      lifetime: 2,
      splash: { radius: 40, pierce: 2, damage: { amount: 1, type: 'blast' } },
    });
    placeAt(w, 'gun', 400, 380);
    const direct = spawn(w, 'spark', 500);
    spawn(w, 'void', 510); // blast-immune: skipped by the splash
    const a = spawn(w, 'spark', 520);
    const b = spawn(w, 'spark', 530);
    spawn(w, 'spark', 535); // in radius, but splash pierce is 2
    spawn(w, 'spark', 600); // out of radius
    const pops = popsOf(w);
    run(w, 30);
    expect(pops.map((e) => e.unitId)).toEqual([direct, a, b]);
    expect(w.units.count).toBe(3);
  });

  it('onHit statuses are accepted and do not throw (status engine is Phase 2)', () => {
    const w = arena();
    const t = placeAt(w, 'flak-example', 400, 380);
    internals(w).state.cash = 1e6;
    w.enqueue({ type: 'upgradeTower', towerId: t, path: 0 });
    w.enqueue({ type: 'upgradeTower', towerId: t, path: 0 });
    for (let i = 0; i < 6; i++) spawn(w, 'striker', 380 + i * 12);
    expect(() => run(w, 200)).not.toThrow();
    expect(w.getTower(t)!.state.pops).toBeGreaterThan(0);
  });
});

describe('contract checks', () => {
  it('fireProjectile with a spec that is not from the content throws', () => {
    const bad: BehaviorModule<'projectile', BehaviorState> = {
      kind: 'projectile',
      init: () => ({}),
      update(def, _s, self, ctx) {
        ctx.fireProjectile(self, def.id, copy(def.projectile), self.x, self.y, 1, 0, -1);
      },
    };
    const w = arena(undefined, { behaviors: new BehaviorRegistry().register(bad) });
    w.enqueue({ type: 'placeTower', towerType: 'pulse-turret', x: 400, y: 380 });
    expect(() => w.tick()).toThrow(/not from the content/);
  });

  it('snapshot mid-flight → JSON → restore → continue equals an uninterrupted run', () => {
    const setup = () => {
      const w = arena(undefined, { behaviors: createDefaultRegistry() }, 9);
      placeAt(w, 'pulse-turret', 400, 380);
      internals(w).state.cash = 1e6;
      w.enqueue({ type: 'upgradeTower', towerId: 1, path: 1 });
      w.enqueue({ type: 'upgradeTower', towerId: 1, path: 1 });
      w.enqueue({ type: 'startRound' });
      return w;
    };
    // run until a projectile that already hit something is in flight
    const half = setup();
    const p = internals(half).projectiles;
    let t = 0;
    while (
      t < 5000 &&
      !Array.from({ length: p.count }, (_, i) => p.hitCount[i]!).some((n) => n > 0)
    ) {
      half.tick();
      t++;
    }
    expect(t).toBeLessThan(5000);
    const snap = JSON.parse(JSON.stringify(half.snapshot()));
    const full = setup();
    run(full, t + 300);
    const resumed = arena(undefined, { behaviors: createDefaultRegistry() }, 9);
    resumed.restore(snap);
    run(resumed, 300);
    expect(resumed.snapshot()).toEqual(full.snapshot());
    expect(resumed.state.towers[0]!.pops).toBeGreaterThan(1);
  });
});
