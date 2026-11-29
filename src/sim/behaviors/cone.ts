/**
 * P5-00 `cone` behavior (Inferno Projector): REFERENCE for an aimed arc attack. Data:
 * `ConeBehaviorSchema` in src/data/schemas.ts; reference content: src/data/examples/inferno-cone.ts.
 *
 * Every `interval` seconds (scaled by rate buffs): pick the tower's target with its targeting
 * mode within `range` (the behavior's override, else the tower's, after range buffs; damage
 * filter = `def.damage` so it never aims at a unit the flame can't hurt), aim at it, then
 * `ctx.queryCone` collects every targetable unit in the arc (`angle` degrees wide, `length` px)
 * NEAREST FIRST, at most `ctx.buffedPierce(self, def.pierce)` (all when omitted). Each gets
 * `damage` (if any), then `status` (if any), then each of `statuses` (a burn: the damage-over-time
 * is the status), statuses also reaching the children the hit spawned (`applyToSpawned`). The
 * cone query takes no damage filter, so units immune to the hit still get the statuses (each
 * status checks its own rule; a burn skips units immune to its damage type).
 * Emits one `towerFx` 'cone' per shot. Signals: none. State: `{ cooldown }` (rule 6).
 */
import type { BehaviorDefOf } from '@data/schemas';
import { buffedRange, rateFactor } from '../buffs';
import { applyToSpawned } from './spawned';
import { NO_UNIT, type BehaviorContext, type BehaviorModule, type TowerSelf } from './types';

export type ConeState = { cooldown: number };
type Def = BehaviorDefOf<'cone'>;

/** One flame. Returns false when there was no target (the caller idles). */
function shoot(def: Def, self: TowerSelf, ctx: BehaviorContext, range: number): boolean {
  const t = ctx.findTarget(self, self.x, self.y, range, self.targeting, def.damage ?? null);
  if (t === NO_UNIT) return false;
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
  const buf = ctx.scratch(0, ctx.units.count);
  const n = ctx.queryCone(self, self.x, self.y, dx, dy, def.angle, def.length, null, buf);
  const cap = def.pierce === undefined ? n : ctx.buffedPierce(self, def.pierce);
  const hits = n < cap ? n : cap;
  for (let i = 0; i < hits; i++) {
    const ref = buf[i] as number;
    const from = ctx.units.count;
    if (def.damage) ctx.damageUnit(self, ref, def.damage, 1);
    if (def.status && ctx.isAlive(ref)) ctx.applyStatus(self, ref, def.status);
    for (let s = 0; s < def.statuses.length; s++) {
      if (ctx.isAlive(ref)) ctx.applyStatus(self, ref, def.statuses[s]!);
    }
    applyToSpawned(ctx, self, from, def.statuses, def.status ?? null);
  }
  const id = ctx.units.id[t] as number;
  const x1 = self.x + dx * def.length;
  const y1 = self.y + dy * def.length;
  ctx.fx(self, def.id, 'cone', self.x, self.y, x1, y1, def.angle, id);
  return true;
}

export const coneBehavior: BehaviorModule<'cone', ConeState> = {
  kind: 'cone',

  init: () => ({ cooldown: 0 }),

  update(def, state, self, ctx) {
    const f = rateFactor(self.buffs);
    if (f <= 0) return;
    state.cooldown -= ctx.dt * f;
    if (state.cooldown > 0) return;
    const range = buffedRange(def.range ?? self.loadout.range, self.buffs);
    while (state.cooldown <= 0) {
      if (!shoot(def, self, ctx, range)) {
        state.cooldown = 0; // idle: clamp, no banked shots
        return;
      }
      state.cooldown += def.interval;
    }
  },

  onDefChanged(_prev, next, state) {
    if (state.cooldown > next.interval) state.cooldown = next.interval;
    return state;
  },
};
