/**
 * `burst` behavior (Cryo Emitter freeze field, Shockwave-style pulses): REFERENCE for an instant
 * area effect around the tower. Data: `BurstBehaviorSchema` in src/data/schemas.ts; reference
 * content: src/data/examples/cryo-emitter.ts.
 *
 * Every `interval` seconds (scaled by rate buffs), if at least one targetable unit is within
 * `range` (the behavior's override, else the tower's, after range buffs) of the tower, one pulse
 * hits every such unit in STORE ORDER, at most `ctx.buffedPierce(self, def.pierce)` of them
 * (all when `pierce` is omitted): first `damage` (if any) through `ctx.damageUnit`, then the main
 * `status` (if any), then each of `statuses`, through `ctx.applyStatus` (statuses are skipped
 * once the damage destroyed the unit). G2a F2: the statuses also go to every child the pulse's
 * damage spawned (`applyToSpawned`), so a freeze pulse that pops a unit freezes its whole split
 * (children are not DAMAGED by the same pulse; they only receive its statuses).
 * The query takes NO damage filter, so units immune to the damage still get the statuses (each
 * status checks its own immunity rule: freeze skips cryo-immune units unless `bypassImmunity`).
 * The query runs BEFORE any damage, so the children a pulse spawns are not damaged by the same
 * pulse (rule in types.ts); they get its statuses only. Emits one `towerFx` 'burst' per pulse (value = radius).
 * Signals: none. State: `{ cooldown }`, same timer idiom as `projectile` (rule 6).
 */
import type { BehaviorDefOf } from '@data/schemas';
import { buffedRange, rateFactor } from '../buffs';
import { applyToSpawned } from './spawned';
import type { BehaviorContext, BehaviorModule, TowerSelf } from './types';

export type BurstState = { cooldown: number };
type Def = BehaviorDefOf<'burst'>;

/** One pulse. Returns false when nothing was in range (the caller idles). */
function pulse(def: Def, self: TowerSelf, ctx: BehaviorContext, range: number): boolean {
  const buf = ctx.scratch(0, ctx.units.count); // rule 1: world-owned scratch
  const n = ctx.queryRadius(self, self.x, self.y, range, null, buf);
  if (n === 0) return false;
  const cap = def.pierce === undefined ? n : ctx.buffedPierce(self, def.pierce);
  const hits = n < cap ? n : cap;
  for (let i = 0; i < hits; i++) {
    const ref = buf[i] as number;
    const from = ctx.units.count; // G2a F2: the children this hit spawns start here
    if (def.damage) ctx.damageUnit(self, ref, def.damage, 1);
    if (def.status && ctx.isAlive(ref)) ctx.applyStatus(self, ref, def.status);
    for (let s = 0; s < def.statuses.length; s++) {
      if (ctx.isAlive(ref)) ctx.applyStatus(self, ref, def.statuses[s]!);
    }
    applyToSpawned(ctx, self, from, def.statuses, def.status ?? null);
  }
  ctx.fx(self, def.id, 'burst', self.x, self.y, self.x, self.y, range, -1);
  return true;
}

export const burstBehavior: BehaviorModule<'burst', BurstState> = {
  kind: 'burst',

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
