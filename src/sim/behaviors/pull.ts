/**
 * P5-00 `pull` behavior (Gravity Well): REFERENCE for an area effect that MOVES units. Data:
 * `PullBehaviorSchema` in src/data/schemas.ts; reference content: src/data/examples/gravity-well.ts.
 *
 * Every `interval` seconds (scaled by rate buffs), if at least one targetable unit is within
 * `range` (the behavior's override, else the tower's, after range buffs) of the tower, one pulse
 * walks those units in STORE ORDER, at most `ctx.buffedPierce(self, def.pierce)` of them (all when
 * `pierce` is omitted), and for each:
 *   1. `ctx.pullUnit(self, ref, distance, bossMul, regrabCooldown)`: moves it back along its lane
 *      (boss layers × `bossMul`, clamped at the lane start) and makes it immune to EVERY pull for
 *      `regrabCooldown` s of round time. Returns false for a unit still immune (or phased):
 *      that unit is skipped entirely and does not use up pierce;
 *   2. crush `damage` (if any) through `ctx.damageUnit`;
 *   3. `status` then each of `statuses` (skipped once the unit is destroyed), also reaching the
 *      children the crush spawned (`applyToSpawned`).
 * The query runs before any damage (types.ts rule), and the world invalidates its spatial grid
 * after every move, so later queries this tick see the new positions. Emits one `towerFx` 'pull'
 * per pulse (x0, y0 = tower, value = radius). Signals: none. State: `{ cooldown }` (rule 6).
 */
import type { BehaviorDefOf } from '@data/schemas';
import { buffedRange, rateFactor } from '../buffs';
import { applyToSpawned } from './spawned';
import type { BehaviorContext, BehaviorModule, TowerSelf } from './types';

export type PullState = { cooldown: number };
type Def = BehaviorDefOf<'pull'>;

/** One pulse. Returns false when nothing was in range (the caller idles). */
function pulse(def: Def, self: TowerSelf, ctx: BehaviorContext, range: number): boolean {
  const buf = ctx.scratch(0, ctx.units.count); // rule 1: world-owned scratch
  const n = ctx.queryRadius(self, self.x, self.y, range, null, buf);
  if (n === 0) return false;
  const cap = def.pierce === undefined ? n : ctx.buffedPierce(self, def.pierce);
  let grabbed = 0;
  for (let i = 0; i < n && grabbed < cap; i++) {
    const ref = buf[i] as number;
    if (!ctx.pullUnit(self, ref, def.distance, def.bossMul, def.regrabCooldown)) continue;
    grabbed++;
    const from = ctx.units.count; // the children the crush spawns start here
    if (def.damage) ctx.damageUnit(self, ref, def.damage, 1);
    if (def.status && ctx.isAlive(ref)) ctx.applyStatus(self, ref, def.status);
    for (let s = 0; s < def.statuses.length; s++) {
      if (ctx.isAlive(ref)) ctx.applyStatus(self, ref, def.statuses[s]!);
    }
    applyToSpawned(ctx, self, from, def.statuses, def.status ?? null);
  }
  ctx.fx(self, def.id, 'pull', self.x, self.y, self.x, self.y, range, -1);
  return true;
}

export const pullBehavior: BehaviorModule<'pull', PullState> = {
  kind: 'pull',

  init: () => ({ cooldown: 0 }),

  update(def, state, self, ctx) {
    const f = rateFactor(self.buffs);
    if (f <= 0) return;
    state.cooldown -= ctx.dt * f;
    if (state.cooldown > 0) return;
    const range = buffedRange(def.range ?? self.loadout.range, self.buffs);
    while (state.cooldown <= 0) {
      if (!pulse(def, self, ctx, range)) {
        state.cooldown = 0; // idle: clamp, no banked pulses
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
