/**
 * P2-02 deliverable 1: the `drone` behavior (patrol, steering, air priority, per-drone reloads,
 * count upgrades, hunt, strafe), the `world.drones` render view, and the strike helpers.
 * Arena: ground lane y = 450 (x = distance), air lane y = 150. Units don't move in the build
 * phase, so tests place them exactly.
 */
import { describe, expect, it } from 'vitest';
import { droneKey } from '@sim/drones';
import { NO_UNIT } from '@sim/behaviors/types';
import { internals } from '@sim/testing';
import { strikeLine } from '@sim/behaviors/strike';
import type { DroneState } from '@sim/behaviors/drone';
import { collect, placeAt, slot, spawn } from './combat-helpers';
import { exec, run } from './helpers';
import { arenaWith, droneDef, mainOf, until } from './p2-02-helpers';

const TX = 600;
const TY = 300;

/** A drone bay whose drone never shoots (huge interval) unless `shoot`. */
function bay(patch: Record<string, unknown> = {}, shoot = false) {
  return droneDef((t) => {
    Object.assign(mainOf(t), shoot ? {} : { interval: 1000 }, patch);
  });
}

const droneState = (w: ReturnType<typeof arenaWith>, towerId = 1) =>
  w.getTower(towerId)!.state.behaviors[0]!.state as unknown as DroneState;

describe('drone patrol', () => {
  it('launches from the tower, docks on its orbit slot and then follows the circle exactly', () => {
    const w = arenaWith([bay({ patrol: 'orbit', patrolRadius: 80, patrolPeriod: 4 })]);
    placeAt(w, 'drone-bay', TX, TY);
    const d = w.drones;
    expect(d.count).toBe(1);
    expect(d.x[0]).not.toBe(TX + 80); // still steering out
    const s = droneState(w);
    until(w, () => s.docked[0] === 1);
    for (let i = 0; i < 300; i++) {
      w.tick();
      const r = Math.sqrt((d.x[0]! - TX) ** 2 + (d.y[0]! - TY) ** 2);
      expect(r).toBeCloseTo(80, 9);
      // heading = direction of travel, normalized
      expect(Math.sqrt(d.dirX[0]! ** 2 + d.dirY[0]! ** 2)).toBeCloseTo(1, 9);
    }
    // one lap = patrolPeriod: the slot repeats every 240 ticks
    const x0 = d.x[0]!;
    const y0 = d.y[0]!;
    run(w, 240);
    expect(d.x[0]).toBeCloseTo(x0, 6);
    expect(d.y[0]).toBeCloseTo(y0, 6);
  });

  it('spaces count drones evenly around the orbit', () => {
    const w = arenaWith([bay({ patrol: 'orbit', count: 4, patrolRadius: 80, patrolPeriod: 4 })]);
    placeAt(w, 'drone-bay', TX, TY);
    const s = droneState(w);
    until(w, () => s.docked.every((v) => v === 1));
    const d = w.drones;
    // opposite drones (0 and 2, 1 and 3) are mirror images through the tower
    expect(d.x[0]! + d.x[2]!).toBeCloseTo(2 * TX, 6);
    expect(d.y[0]! + d.y[2]!).toBeCloseTo(2 * TY, 6);
    expect(d.x[1]! + d.x[3]!).toBeCloseTo(2 * TX, 6);
    // neighbours are 90° apart: distance R√2
    expect(Math.hypot(d.x[0]! - d.x[1]!, d.y[0]! - d.y[1]!)).toBeCloseTo(80 * Math.SQRT2, 6);
  });

  it('figure8 traces a lemniscate: x = R cos θ, y = R sin θ cos θ', () => {
    const w = arenaWith([bay({ patrol: 'figure8', patrolRadius: 90, patrolPeriod: 5 })]);
    placeAt(w, 'drone-bay', TX, TY);
    const s = droneState(w);
    until(w, () => s.docked[0] === 1);
    for (let i = 0; i < 300; i++) {
      w.tick();
      const th = 2 * Math.PI * (s.clock / 5);
      expect(w.drones.x[0]).toBeCloseTo(TX + 90 * Math.cos(th), 9);
      expect(w.drones.y[0]).toBeCloseTo(TY + 90 * Math.sin(th) * Math.cos(th), 9);
    }
  });

  it('steers with max speed and turn rate while not docked', () => {
    const w = arenaWith([
      bay({ patrol: 'orbit', speed: 120, turnRate: 90, patrolRadius: 200, patrolPeriod: 60 }),
    ]);
    placeAt(w, 'drone-bay', TX, TY);
    const s = droneState(w);
    let prevDx = s.dx[0]!;
    let prevDy = s.dy[0]!;
    const maxTurn = Math.cos(((90 / 60) * Math.PI) / 180) - 1e-9;
    for (let i = 0; i < 60 && s.docked[0] === 0; i++) {
      w.tick();
      const step = Math.hypot(s.x[0]! - s.px[0]!, s.y[0]! - s.py[0]!);
      expect(step).toBeLessThanOrEqual(120 / 60 + 1e-9);
      // outside two turning radii of its slot the heading changes by at most turnRate × dt
      const turnR = 120 / ((90 * Math.PI) / 180);
      const th = (2 * Math.PI * s.clock) / 60;
      const sx = TX + 200 * Math.cos(th);
      const sy = TY + 200 * Math.sin(th);
      if (Math.hypot(sx - s.px[0]!, sy - s.py[0]!) > 2 * turnR + 5) {
        expect(prevDx * s.dx[0]! + prevDy * s.dy[0]!).toBeGreaterThanOrEqual(maxTurn);
      }
      prevDx = s.dx[0]!;
      prevDy = s.dy[0]!;
    }
  });

  it('render view: stable keys, prev = last tick position, visual key index', () => {
    const w = arenaWith([bay({ count: 2 })]);
    const id = placeAt(w, 'drone-bay', TX, TY);
    const d = w.drones;
    expect([d.key[0], d.key[1]]).toEqual([droneKey(id, 0, 0), droneKey(id, 0, 1)]);
    expect(w.droneVisualKeys[d.visual[0]!]).toBe('drone-scout');
    const x = d.x[0]!;
    const y = d.y[0]!;
    w.tick();
    expect(d.prevX[0]).toBe(x);
    expect(d.prevY[0]).toBe(y);
    exec(w, { type: 'sellTower', towerId: id });
    expect(w.drones.count).toBe(0);
  });

  it('a count upgrade launches the new drone from the tower and keeps the old ones', () => {
    const w = arenaWith([bay()]);
    const id = placeAt(w, 'drone-bay', TX, TY);
    run(w, 200);
    const s = droneState(w);
    const x0 = s.x[0]!;
    exec(w, { type: 'upgradeTower', towerId: id, path: 0 }); // Twin Drones
    const s2 = droneState(w);
    expect(s2.x.length).toBe(2);
    expect(w.drones.count).toBe(2);
    // drone 0 kept flying (state carried); drone 1 started at the tower this tick
    expect(Math.abs(s2.x[0]! - x0)).toBeLessThan(10);
    expect(Math.hypot(s2.px[1]! - TX, s2.py[1]! - TY)).toBe(0);
  });

  it('patrols in the build phase without accruing anything', () => {
    const w = arenaWith([bay({}, true)]);
    placeAt(w, 'drone-bay', TX, TY);
    const fired = collect(w, 'projectileFired');
    run(w, 600);
    expect(fired).toHaveLength(0); // nothing to shoot
    expect(w.drones.x[0]).not.toBe(TX);
  });
});

describe('drone attack', () => {
  it('fires its own projectile from the DRONE position, within range of the drone', () => {
    const w = arenaWith([bay({ range: 60, patrol: 'orbit', patrolRadius: 100 }, true)]);
    placeAt(w, 'drone-bay', TX, TY);
    const fired = collect(w, 'projectileFired');
    // a unit 150 px below the tower: out of reach from the tower's side of the orbit
    spawn(w, 'dummy', TX);
    run(w, 900);
    expect(fired.length).toBeGreaterThan(0);
    for (const f of fired) {
      expect(f.behaviorId).toBe('main');
      expect(f.visualKey).toBe('proj-drone-dart');
      const dist = Math.hypot((f.x as number) - TX, (f.y as number) - 450);
      expect(dist).toBeLessThanOrEqual(60 + 10 + 1e-6); // range + unit size, from the drone
      expect(Math.hypot((f.x as number) - TX, (f.y as number) - TY)).toBeCloseTo(100, 6);
    }
  });

  it('per-drone reloads follow the rule-6 timer: exact rate, staggered, no banked burst', () => {
    const w = arenaWith([bay({ count: 2, interval: 0.5, range: 2000 }, true)]);
    placeAt(w, 'drone-bay', TX, TY);
    run(w, 600); // idle: nothing to shoot, the timers clamp at 0
    const fired = collect(w, 'projectileFired');
    spawn(w, 'dummy', 200);
    run(w, 60 * 10);
    // 2 drones × 2 shots/s × 10 s; the idle period banked nothing
    expect(fired.length).toBeGreaterThanOrEqual(39);
    expect(fired.length).toBeLessThanOrEqual(41);
    for (const cd of droneState(w).cd) expect(cd).toBeGreaterThan(0);
  });

  it('airPriority prefers a flying target over a closer, further-along ground one', () => {
    const w = arenaWith([bay({ range: 2000, airPriority: true }, true)]);
    placeAt(w, 'drone-bay', TX, TY);
    const ground = spawn(w, 'dummy', 1200);
    const air = spawn(w, 'striker', 100, ['flying']);
    const fired = collect(w, 'projectileFired');
    run(w, 2);
    expect(fired.length).toBeGreaterThan(0);
    const f = fired[0]!;
    // aimed at the flyer (air lane y = 150), not at the ground unit
    const ax = w.units.x[slot(w, air)]! - (f.x as number);
    const ay = w.units.y[slot(w, air)]! - (f.y as number);
    const l = Math.hypot(ax, ay);
    expect(f.dirX).toBeCloseTo(ax / l, 6);
    expect(f.dirY).toBeCloseTo(ay / l, 6);
    expect(slot(w, ground)).toBeGreaterThanOrEqual(0);
  });

  it('without airPriority it uses the tower mode over all domains (first = furthest along)', () => {
    const w = arenaWith([bay({ range: 2000, airPriority: false }, true)]);
    placeAt(w, 'drone-bay', TX, TY);
    const ground = spawn(w, 'dummy', 1200);
    spawn(w, 'striker', 100, ['flying']);
    const fired = collect(w, 'projectileFired');
    run(w, 2);
    const f = fired[0]!;
    const ax = w.units.x[slot(w, ground)]! - (f.x as number);
    const ay = w.units.y[slot(w, ground)]! - (f.y as number);
    const l = Math.hypot(ax, ay);
    expect(f.dirX).toBeCloseTo(ax / l, 6);
  });

  it('air priority honours the mode among flyers (strong) and ties break by lowest id', () => {
    const w = arenaWith([bay({ range: 2000, airPriority: true }, true)]);
    const id = placeAt(w, 'drone-bay', TX, TY);
    exec(w, { type: 'setTargeting', towerId: id, mode: 'strong' });
    spawn(w, 'spark', 900, ['flying']);
    const strong = spawn(w, 'striker', 300, ['flying']);
    spawn(w, 'striker', 300, ['flying']); // same RBE and distance, higher id
    const fired = collect(w, 'projectileFired');
    run(w, 2);
    const f = fired[0]!;
    const ax = w.units.x[slot(w, strong)]! - (f.x as number);
    const ay = w.units.y[slot(w, strong)]! - (f.y as number);
    expect(f.dirX).toBeCloseTo(ax / Math.hypot(ax, ay), 6);
  });

  it('a ground-only bay ignores air priority and never targets flyers', () => {
    const w = arenaWith([
      droneDef((t) => {
        t.base.targets = 'ground';
        Object.assign(mainOf(t), { range: 2000, airPriority: true });
      }),
    ]);
    placeAt(w, 'drone-bay', TX, TY);
    spawn(w, 'striker', 300, ['flying']);
    const fired = collect(w, 'projectileFired');
    run(w, 120);
    expect(fired).toHaveLength(0);
  });

  it('hunt: drones chase the tower target inside the tower range, then return and re-dock', () => {
    const w = arenaWith([
      bay({ patrol: 'hunt', speed: 300, turnRate: 360, patrolRadius: 60, range: 40 }),
    ]);
    placeAt(w, 'drone-bay', TX, TY);
    const s = droneState(w);
    until(w, () => s.docked[0] === 1);
    const id = spawn(w, 'dummy', TX + 150); // within the tower range (220), 166 px away
    run(w, 120);
    expect(s.target).toBe(id);
    expect(s.docked[0]).toBe(0);
    const k = slot(w, id);
    // a chasing drone circles its target within about two turning radii (speed / turn rate)
    const turnR = 300 / ((360 * Math.PI) / 180);
    for (let i = 0; i < 120; i++) {
      w.tick();
      expect(Math.hypot(s.x[0]! - w.units.x[k]!, s.y[0]! - w.units.y[k]!)).toBeLessThan(
        2 * turnR + 1,
      );
    }
    // remove the target: the drone flies home and docks again
    internals(w).units.kill(k);
    w.tick();
    expect(s.target).toBe(-1);
    until(w, () => s.docked[0] === 1, 600);
    expect(Math.hypot(s.x[0]! - TX, s.y[0]! - TY)).toBeCloseTo(60, 6);
  });

  it('is deterministic through snapshot → restore mid-flight', () => {
    const mk = () => {
      const w = arenaWith([bay({ patrol: 'hunt', count: 3 }, true)]);
      placeAt(w, 'drone-bay', TX, TY);
      spawn(w, 'dummy', 500);
      spawn(w, 'striker', 700, ['flying']);
      return w;
    };
    const a = mk();
    run(a, 137);
    const snap = JSON.parse(JSON.stringify(a.snapshot()));
    const b = mk();
    b.restore(snap);
    expect(b.drones.count).toBe(3);
    for (let i = 0; i < 3; i++) expect(b.drones.x[i]).toBe(a.drones.x[i]);
    run(a, 200);
    run(b, 200);
    expect(JSON.stringify(b.snapshot())).toBe(JSON.stringify(a.snapshot()));
  });
});

describe('strafe signal and strike helpers', () => {
  it('Strafing Run (B3 ability → strafe signal) hits a line ahead of each drone', () => {
    const w = arenaWith([bay()]);
    const id = placeAt(w, 'drone-bay', TX, 450 - 120); // 120 px above the ground lane
    for (let i = 0; i < 3; i++) exec(w, { type: 'upgradeTower', towerId: id, path: 1 });
    const s = droneState(w);
    // point drone 0 straight down at the lane, sitting above x = 600
    s.x[0] = 600;
    s.y[0] = 300;
    s.dx[0] = 0;
    s.dy[0] = 1;
    s.docked[0] = 0;
    const hit = spawn(w, 'striker', 600); // on the line (y 300 → 560)
    const miss = spawn(w, 'striker', 660); // 60 px off the line (halfWidth 18)
    const pops = collect(w, 'layerPopped');
    // ability effects run in command application, before the drones move this tick
    const r = exec(w, { type: 'useAbility', towerId: id, abilityId: 'strafe' });
    expect(r.ok).toBe(true);
    expect(pops.filter((p) => p.unitId === hit).length).toBe(3); // 3 damage: all 3 layers
    expect(pops.filter((p) => p.unitId === miss)).toHaveLength(0);
  });

  // G2a F5: strikeLine runs ctx.queryLine (the beam / ability-line geometry): unit HITBOX,
  // ordered along the line, pierce caps keep the units nearest the start
  it('strikeLine: hitbox test, ordered along the line; 0 pierce = unlimited', () => {
    const w = arenaWith([bay()]);
    const id = placeAt(w, 'drone-bay', TX, TY);
    const ids = [100, 200, 300, 400].map((d) => spawn(w, 'spark', d));
    const tower = w.getTower(id)!;
    const ctx = (w as unknown as { ctx: Parameters<typeof strikeLine>[0] }).ctx;
    const dmg = {
      amount: 1,
      type: 'kinetic' as const,
      bypassImmunity: [],
      vsBoss: 1,
      vsFlying: 1,
      ignoreFortified: false,
    };
    expect(strikeLine(ctx, tower, 150, 440, 350, 440, 12, dmg, 0)).toBe(2); // 200 and 300
    expect(ids.map((u) => slot(w, u) >= 0)).toEqual([true, false, false, true]);
    expect(ctx.resolveUnit(ids[1]!)).toBe(NO_UNIT);
  });

  it('strikeLine: a pierce cap keeps the units nearest the start, not store order', () => {
    const w = arenaWith([bay()]);
    const id = placeAt(w, 'drone-bay', TX, TY);
    const ids = [200, 300].map((d) => spawn(w, 'spark', d));
    const tower = w.getTower(id)!;
    const ctx = (w as unknown as { ctx: Parameters<typeof strikeLine>[0] }).ctx;
    const dmg = {
      amount: 1,
      type: 'kinetic' as const,
      bypassImmunity: [],
      vsBoss: 1,
      vsFlying: 1,
      ignoreFortified: false,
    };
    // from x 350 toward x 150: the spark at 300 is nearer the start (store order would pick 200)
    expect(strikeLine(ctx, tower, 350, 450, 150, 450, 12, dmg, 1)).toBe(1);
    expect(ids.map((u) => slot(w, u) >= 0)).toEqual([true, false]);
  });

  it('strikeLine: unit size counts (centre outside halfWidth, hitbox inside)', () => {
    const w = arenaWith([bay()]);
    const id = placeAt(w, 'drone-bay', TX, TY);
    const u = spawn(w, 'spark', 300); // centre (300, 450), size 10
    const tower = w.getTower(id)!;
    const ctx = (w as unknown as { ctx: Parameters<typeof strikeLine>[0] }).ctx;
    const dmg = {
      amount: 1,
      type: 'kinetic' as const,
      bypassImmunity: [],
      vsBoss: 1,
      vsFlying: 1,
      ignoreFortified: false,
    };
    // line at y 432: 18 px from the centre, halfWidth 12 + size 10 = 22 reaches it
    expect(strikeLine(ctx, tower, 200, 432, 400, 432, 12, dmg, 0)).toBe(1);
    expect(slot(w, u)).toBe(-1);
  });
});
