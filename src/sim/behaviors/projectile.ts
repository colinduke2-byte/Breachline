/**
 * `projectile` behavior (Pulse Turret, Rail Sniper, Drone Bay guns, ...): the REFERENCE module.
 * Copy its structure for every attack kind (Wave 2.0): the timer idiom (rule 6), range buff,
 * target pick, aim, fire. Data: `ProjectileBehaviorSchema` in src/data/schemas.ts; reference
 * content: src/data/examples/pulse-turret.ts and projectile-patterns.ts.
 *
 * Every `interval` seconds (scaled by rate buffs) pick a target with the tower's targeting mode
 * within `range` (the behavior's override, else the tower's, after range buffs) and fire `count`
 * projectiles at it, fanned evenly over `spreadDeg` centred on the target direction:
 *   count 1                → straight at the target
 *   spreadDeg < 360        → from -spread/2 to +spread/2 in (count - 1) equal steps
 *   spreadDeg = 360        → a full ring, 360/count apart, the first one at the target
 * Damage and pierce buffs are NOT applied here: `ctx.fireProjectile` samples them (rule 2).
 * Homing projectiles (`projectile.homing`) steer toward the picked target.
 * Signals: none. State: `{ cooldown }` (seconds until the next volley; never negative between
 * ticks, never banked while idle).
 */
import type { BehaviorDefOf } from '@data/schemas';
import { buffedRange, rateFactor } from '../buffs';
import { cosDeg, sinDeg } from '../trig';
import { NO_UNIT, type BehaviorContext, type BehaviorModule, type TowerSelf } from './types';

export type ProjectileState = { cooldown: number };
type Def = BehaviorDefOf<'projectile'>;

/** Fire one volley from the tower toward the unit direction (dx, dy), normalized. */
function volley(
  def: Def,
  self: TowerSelf,
  ctx: BehaviorContext,
  dx: number,
  dy: number,
  target: number,
): void {
  const n = def.count;
  const homing = def.projectile.homing ? (ctx.units.id[target] as number) : -1;
  if (n === 1 || def.spreadDeg === 0) {
    for (let k = 0; k < n; k++) {
      ctx.fireProjectile(self, def.id, def.projectile, self.x, self.y, dx, dy, homing);
    }
    return;
  }
  const full = def.spreadDeg >= 360;
  const step = full ? 360 / n : def.spreadDeg / (n - 1);
  const first = full ? 0 : -def.spreadDeg / 2;
  for (let k = 0; k < n; k++) {
    const a = first + step * k;
    const c = cosDeg(a);
    const s = sinDeg(a);
    ctx.fireProjectile(
      self,
      def.id,
      def.projectile,
      self.x,
      self.y,
      dx * c - dy * s,
      dx * s + dy * c,
      homing,
    );
  }
}

export const projectileBehavior: BehaviorModule<'projectile', ProjectileState> = {
  kind: 'projectile',

  init: () => ({ cooldown: 0 }),

  update(def, state, self, ctx) {
    const f = rateFactor(self.buffs);
    if (f <= 0) return;
    state.cooldown -= ctx.dt * f;
    if (state.cooldown > 0) return;
    const range = buffedRange(def.range ?? self.loadout.range, self.buffs);
    const t = ctx.findTarget(self, self.x, self.y, range, self.targeting, def.projectile.damage);
    if (t === NO_UNIT) {
      state.cooldown = 0;
      return;
    }
    let dx = (ctx.units.x[t] as number) - self.x;
    let dy = (ctx.units.y[t] as number) - self.y;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len > 0) {
      dx /= len;
      dy /= len;
    } else {
      dx = 0;
      dy = -1;
    }
    ctx.aim(self, dx, dy);
    while (state.cooldown <= 0) {
      volley(def, self, ctx, dx, dy, t);
      state.cooldown += def.interval;
    }
  },

  /** Keep the reload, but never longer than the new interval (an upgrade can't delay a shot). */
  onDefChanged(_prev, next, state) {
    if (state.cooldown > next.interval) state.cooldown = next.interval;
    return state;
  },
};
