/**
 * `beam` behavior (Rail Conversion, Overload-style piercing lines): REFERENCE for an instant line
 * attack. Data: `BeamBehaviorSchema` in src/data/schemas.ts; reference content:
 * src/data/examples/rail-beam.ts.
 *
 * Every `interval` seconds (scaled by rate buffs) pick the tower's target within `range` (the
 * behavior's override, else the tower's, after range buffs); idle if none (rule 6). Then aim at
 * it and fire a line from the tower along that direction, `length` px long and `width` px wide:
 * `ctx.queryLine` returns the units it touches ordered along the line (nearest first), and the
 * first `ctx.buffedPierce(self, def.pierce)` of them take `damage`, then the `onHit` statuses.
 * The line is queried BEFORE damage, so children a hit spawns are not hit by the same line.
 * Immune units are not in the query (they don't use up pierce). Instant: no projectile.
 * Emits one `towerFx` 'beam' per shot (tower → line end, value = width).
 * Signals: none. State: `{ cooldown }` (rule 6).
 */
import type { BehaviorDefOf } from '@data/schemas';
import { buffedRange, rateFactor } from '../buffs';
import { applyToSpawned } from './spawned';
import { NO_UNIT, type BehaviorContext, type BehaviorModule, type TowerSelf } from './types';

export type BeamState = { cooldown: number };
type Def = BehaviorDefOf<'beam'>;

/** One line shot from the tower along (dx, dy), normalized. */
export function fireLine(def: Def, self: TowerSelf, ctx: BehaviorContext, dx: number, dy: number) {
  const buf = ctx.scratch(0, ctx.units.count); // rule 1
  const n = ctx.queryLine(self, self.x, self.y, dx, dy, def.length, def.width, def.damage, buf);
  const cap = ctx.buffedPierce(self, def.pierce);
  const hits = n < cap ? n : cap;
  for (let i = 0; i < hits; i++) {
    const ref = buf[i] as number;
    const from = ctx.units.count; // G2a F2
    ctx.damageUnit(self, ref, def.damage, 1);
    for (let s = 0; s < def.onHit.length; s++) {
      if (ctx.isAlive(ref)) ctx.applyStatus(self, ref, def.onHit[s]!);
    }
    applyToSpawned(ctx, self, from, def.onHit, null);
  }
  const ex = self.x + dx * def.length;
  const ey = self.y + dy * def.length;
  ctx.fx(self, def.id, 'beam', self.x, self.y, ex, ey, def.width, -1);
}

export const beamBehavior: BehaviorModule<'beam', BeamState> = {
  kind: 'beam',

  init: () => ({ cooldown: 0 }),

  update(def, state, self, ctx) {
    const f = rateFactor(self.buffs);
    if (f <= 0) return;
    state.cooldown -= ctx.dt * f;
    if (state.cooldown > 0) return;
    const range = buffedRange(def.range ?? self.loadout.range, self.buffs);
    const t = ctx.findTarget(self, self.x, self.y, range, self.targeting, def.damage);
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
      fireLine(def, self, ctx, dx, dy);
      state.cooldown += def.interval;
    }
  },

  onDefChanged(_prev, next, state) {
    if (state.cooldown > next.interval) state.cooldown = next.interval;
    return state;
  },
};
