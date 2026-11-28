/**
 * `drone` behavior (Drone Bay): `count` drones that patrol around the tower and shoot on their
 * own. Data: `DroneBehaviorSchema` (src/data/schemas.ts); reference content:
 * src/data/examples/drone-bay.ts. Render: `world.drones` (src/sim/drones.ts), filled from this
 * module's state by `writeDrones`.
 *
 * Per tick, for each drone k (in index order):
 *  1. Goal. Its SLOT is its point on the patrol path at the shared patrol clock, phase-shifted by
 *     k/count of a lap (orbit: a circle; figure8: a lemniscate of Gerono, x = R cos θ,
 *     y = R sin θ cos θ). In `hunt` mode, the goal is the behavior's TARGET instead while it has
 *     one: the tower's best unit (targeting mode, airPriority) within the TOWER's range of the
 *     tower, locked by id while `ctx.isTargetable` holds for it from the tower within that range
 *     (G2a F8: it is dropped at once when it regrows into an immune layer or loses camo
 *     coverage); all drones chase the same one.
 *  2. Move. A drone that has reached its slot (`docked`) follows the path exactly. Otherwise it
 *     steers: it turns toward the goal by at most turnRate × dt (trig-free per drone: one
 *     cos/sin pair per tick from sim/trig.ts, then a 2D rotation) and moves speed × dt. Within
 *     two turning radii of its slot it may turn freely, so it always docks instead of circling;
 *     it docks when it is within one tick of travel (its own plus the slot's) of the slot.
 *     A chasing drone never docks.
 *  3. Shoot (rule 6 timer per drone, rate buffs apply). Target within `range` (range buffs) of
 *     the DRONE: with `airPriority`, the best FLYING unit by the tower's mode if any, else the
 *     best unit (`ctx.findTarget`). Fires `projectile` from the drone toward it (homing locks on
 *     that unit). Reloads are staggered (drone k fires k/count of an interval after drone 0) so
 *     drones don't fire in lockstep: at placement, and again after every idle (G2a F8). An idle
 *     drone (nothing in range) clamps its reload to 0 (rule 6) and marks itself `idle`; when it
 *     next finds a target, drone 0 fires at once and drone k first waits its k/count offset.
 * The patrol clock runs in every phase (drones keep flying in the build phase); only shooting
 * needs a target, and no accrual happens here (rule 7 is about value, not motion).
 *
 * Signals: `strafe` (Strafing Run, needs `def.strafe`): every drone hits a line ahead of its
 * heading (`strikeLine`). State (plain JSON, arrays indexed by drone): see `DroneState`.
 */
import type { BehaviorDefOf } from '@data/schemas';
import { buffedRange, rateFactor } from '../buffs';
import { droneKey, type DroneStore } from '../drones';
import { MOD_FLYING } from '../masks';
import { PI, cosDeg, cosRad, sinDeg, sinRad } from '../trig';
import { strikeLine } from './strike';
import {
  NO_UNIT,
  type BehaviorContext,
  type BehaviorModule,
  type TowerSelf,
  type UnitRef,
} from './types';

type Def = BehaviorDefOf<'drone'>;

/** Signal for Strafing Run (`signalBehavior { behaviorId, signal: 'strafe' }`). */
export const SIGNAL_STRAFE = 'strafe';

export type DroneState = {
  /** Patrol clock in seconds, wrapped to [0, patrolPeriod). */
  clock: number;
  /** Hunt target unit id, -1 = none. */
  target: number;
  /** Per drone: position, previous-tick position, heading (normalized). */
  x: number[];
  y: number[];
  px: number[];
  py: number[];
  dx: number[];
  dy: number[];
  /** Per drone: reload in seconds (rule 6). */
  cd: number[];
  /** Per drone: 1 once it follows its patrol slot exactly. */
  docked: number[];
  /** Per drone: 1 after an idle reload (no target); the next target restarts the stagger. */
  idle: number[];
};

const TWO_PI = 2 * PI;

/** A new drone at the tower, heading up, its reload staggered by its index. */
function addDrone(def: Def, s: DroneState, self: TowerSelf, k: number, n: number): void {
  s.x.push(self.x);
  s.y.push(self.y);
  s.px.push(self.x);
  s.py.push(self.y);
  s.dx.push(0);
  s.dy.push(-1);
  s.cd.push((def.interval * k) / n);
  s.docked.push(0);
  s.idle.push(0);
}

/**
 * Best target within `range` of (x, y): with `airPriority`, the best FLYING unit by the tower's
 * mode first. Every flying unit is on the map's single air lane, so "first"/"last" compare the
 * distance travelled exactly; ties break by lowest unit id (store order), as in `findTarget`.
 */
export function pickDroneTarget(
  def: Def,
  self: TowerSelf,
  ctx: BehaviorContext,
  x: number,
  y: number,
  range: number,
): UnitRef {
  const dmg = def.projectile.damage;
  if (def.airPriority && self.loadout.targets !== 'ground') {
    const u = ctx.units;
    const buf = ctx.scratch(0, u.count);
    const n = ctx.queryRadius(self, x, y, range, dmg, buf);
    const mode = self.targeting;
    let best = NO_UNIT;
    let bestA = 0;
    let bestB = 0;
    for (let i = 0; i < n; i++) {
      const r = buf[i] as number;
      if (((u.mods[r] as number) & MOD_FLYING) === 0) continue;
      const d = u.distance[r] as number;
      let a: number;
      let b = 0;
      if (mode === 'first') a = d;
      else if (mode === 'last') a = -d;
      else if (mode === 'strong') {
        a = ctx.rbeOf(r);
        b = d;
      } else {
        const ex = (u.x[r] as number) - x;
        const ey = (u.y[r] as number) - y;
        a = -(ex * ex + ey * ey);
      }
      // store order = ascending id, so strict ">" keeps the lowest id on ties
      if (best === NO_UNIT || a > bestA || (a === bestA && b > bestB)) {
        best = r;
        bestA = a;
        bestB = b;
      }
    }
    if (best !== NO_UNIT) return best;
  }
  return ctx.findTarget(self, x, y, range, self.targeting, dmg);
}

export const droneBehavior: BehaviorModule<'drone', DroneState> = {
  kind: 'drone',
  signals: [SIGNAL_STRAFE],

  init(def, self) {
    const s: DroneState = {
      clock: 0,
      target: -1,
      x: [],
      y: [],
      px: [],
      py: [],
      dx: [],
      dy: [],
      cd: [],
      docked: [],
      idle: [],
    };
    for (let k = 0; k < def.count; k++) addDrone(def, s, self, k, def.count);
    return s;
  },

  update(def, s, self, ctx) {
    const n = s.x.length;
    const dt = ctx.dt;
    s.clock += dt;
    if (s.clock >= def.patrolPeriod) s.clock -= def.patrolPeriod;

    // hunt target: shared by all drones, locked by id while inside the tower's range
    let tgt = NO_UNIT;
    if (def.patrol === 'hunt') {
      const leash = buffedRange(self.loadout.range, self.buffs);
      tgt = s.target >= 0 ? ctx.resolveUnit(s.target) : NO_UNIT;
      // F8: keep the lock only while the tower could still pick this unit (domain, camo,
      // immunity to the drone shot, in leash range measured to its edge)
      if (
        tgt !== NO_UNIT &&
        !ctx.isTargetable(self, tgt, self.x, self.y, leash, def.projectile.damage)
      )
        tgt = NO_UNIT;
      if (tgt === NO_UNIT) tgt = pickDroneTarget(def, self, ctx, self.x, self.y, leash);
      s.target = tgt === NO_UNIT ? -1 : (ctx.units.id[tgt] as number);
    }

    const step = def.speed * dt;
    const cosT = cosDeg(def.turnRate * dt);
    const sinT = sinDeg(def.turnRate * dt);
    const turnRadius = def.speed / ((def.turnRate * PI) / 180);
    const freeTurn2 = 4 * turnRadius * turnRadius;
    const slotStep = ((TWO_PI * def.patrolRadius) / def.patrolPeriod) * 1.5 * dt;
    const dock = step + slotStep;
    const range = buffedRange(def.range, self.buffs);
    const f = rateFactor(self.buffs);

    for (let k = 0; k < n; k++) {
      let x = s.x[k] as number;
      let y = s.y[k] as number;
      s.px[k] = x;
      s.py[k] = y;
      let hx = s.dx[k] as number;
      let hy = s.dy[k] as number;
      // slot point on the patrol path
      const th = TWO_PI * (s.clock / def.patrolPeriod + k / n);
      const tc = cosRad(th);
      const ts = sinRad(th);
      const slotX = self.x + def.patrolRadius * tc;
      const slotY = self.y + def.patrolRadius * (def.patrol === 'figure8' ? ts * tc : ts);
      const chasing = tgt !== NO_UNIT;
      if (chasing) s.docked[k] = 0;

      if (!chasing && s.docked[k] === 1) {
        // follow the path exactly; heading = direction of travel
        const mx = slotX - x;
        const my = slotY - y;
        const ml = Math.sqrt(mx * mx + my * my);
        if (ml > 0) {
          hx = mx / ml;
          hy = my / ml;
        }
        x = slotX;
        y = slotY;
      } else {
        const gx = chasing ? (ctx.units.x[tgt] as number) : slotX;
        const gy = chasing ? (ctx.units.y[tgt] as number) : slotY;
        const ex = gx - x;
        const ey = gy - y;
        const d2 = ex * ex + ey * ey;
        if (!chasing && d2 <= dock * dock) {
          x = slotX;
          y = slotY;
          s.docked[k] = 1;
        } else if (d2 > 0) {
          const d = Math.sqrt(d2);
          const ux = ex / d;
          const uy = ey / d;
          if (hx * ux + hy * uy >= cosT || (!chasing && d2 <= freeTurn2)) {
            hx = ux;
            hy = uy;
          } else {
            // rotate the heading by ±turn step toward the goal
            const sn = hx * uy - hy * ux >= 0 ? sinT : -sinT;
            const nx = hx * cosT - hy * sn;
            const ny = hx * sn + hy * cosT;
            const nl = Math.sqrt(nx * nx + ny * ny);
            hx = nx / nl;
            hy = ny / nl;
          }
          const mv = chasing || step < d ? step : d;
          x += hx * mv;
          y += hy * mv;
        }
      }
      s.x[k] = x;
      s.y[k] = y;
      s.dx[k] = hx;
      s.dy[k] = hy;

      // shoot (rule 6)
      if (f <= 0) continue;
      let cd = (s.cd[k] as number) - dt * f;
      if (cd > 0) {
        s.cd[k] = cd;
        continue;
      }
      const t = pickDroneTarget(def, self, ctx, x, y, range);
      if (t === NO_UNIT) {
        s.cd[k] = 0;
        s.idle[k] = 1;
        continue;
      }
      if (s.idle[k] === 1) {
        // F8: restart the stagger after an idle (drone 0 fires now, drone k waits k/n)
        s.idle[k] = 0;
        const offset = (def.interval * k) / n;
        if (offset > 0) {
          s.cd[k] = offset;
          continue;
        }
      }
      let ax = (ctx.units.x[t] as number) - x;
      let ay = (ctx.units.y[t] as number) - y;
      const al = Math.sqrt(ax * ax + ay * ay);
      if (al > 0) {
        ax /= al;
        ay /= al;
      } else {
        ax = hx;
        ay = hy;
      }
      const homing = def.projectile.homing ? (ctx.units.id[t] as number) : -1;
      while (cd <= 0) {
        ctx.fireProjectile(self, def.id, def.projectile, x, y, ax, ay, homing);
        cd += def.interval;
      }
      s.cd[k] = cd;
    }
  },

  /** Upgrades that add drones launch them from the tower; reloads are capped at the interval. */
  onDefChanged(_prev, next, s, self) {
    for (let k = s.x.length; k < next.count; k++) addDrone(next, s, self, k, next.count);
    if (s.x.length > next.count) {
      for (const a of [s.x, s.y, s.px, s.py, s.dx, s.dy, s.cd, s.docked, s.idle])
        a.length = next.count;
    }
    for (let k = 0; k < s.cd.length; k++) {
      if ((s.cd[k] as number) > next.interval) s.cd[k] = next.interval;
    }
    if (next.patrol !== 'hunt') s.target = -1;
    return s;
  },

  onSignal(def, s, self, ctx, signal) {
    if (signal !== SIGNAL_STRAFE || !def.strafe) return;
    const st = def.strafe;
    for (let k = 0; k < s.x.length; k++) {
      const x = s.x[k] as number;
      const y = s.y[k] as number;
      const ex = x + (s.dx[k] as number) * st.length;
      const ey = y + (s.dy[k] as number) * st.length;
      strikeLine(ctx, self, x, y, ex, ey, st.halfWidth, st.damage, st.pierce);
    }
  },
};

/**
 * Append the drones of one `drone` behavior to the render view (called by the world after tick
 * step 5; see src/sim/drones.ts). `slotIndex` = the behavior's index in the tower's loadout.
 */
export function writeDrones(
  s: DroneState,
  towerId: number,
  slotIndex: number,
  visual: number,
  out: DroneStore,
): void {
  for (let k = 0; k < s.x.length; k++) {
    out.push(
      droneKey(towerId, slotIndex, k),
      towerId,
      s.x[k] as number,
      s.y[k] as number,
      s.px[k] as number,
      s.py[k] as number,
      s.dx[k] as number,
      s.dy[k] as number,
      visual,
    );
  }
}
