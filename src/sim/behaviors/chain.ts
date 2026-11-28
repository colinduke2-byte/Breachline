/**
 * `chain` behavior (Arc Coil chain lightning): REFERENCE for a multi-hit instant attack that
 * walks from unit to unit. Data: `ChainBehaviorSchema` in src/data/schemas.ts; reference content:
 * src/data/examples/arc-coil.ts.
 *
 * Every `interval` seconds (scaled by rate buffs) pick the tower's target (targeting mode, range
 * after range buffs). If there is none, idle (rule 6). Otherwise one chain:
 *   hit 0 = the target; hit k+1 = the CLOSEST unit within `jumpRadius` of hit k's position
 *   (ties: lowest unit id) that this chain has not hit and did not spawn
 *   at most `ctx.buffedPierce(self, 1 + jumps)` hits; hit k deals `damage` × falloff^k, then the
 *   `onHit` statuses (if the unit survived).
 * Deterministic: "not hit" = the unit id is in the chain's hit list (scratch slot 1; a popped
 * unit keeps its id, so the chain never comes back to it); "did not spawn" = its id is below
 * `ctx.nextUnitId` read before the first hit (so the extra children of a pop are never chained,
 * the same hit-list inheritance projectiles have). Damage filters the jumps: an immune unit is
 * never a jump target. Emits one `towerFx` 'chain' per segment (tower → hit 0 → hit 1 → ...).
 * Hitscan (G2a F4.4): `jumps: 0` is an instant hit on exactly the picked unit at any range (the
 * Rail Sniper base attack; src/data/examples/rail-hitscan.ts). Pierce buffs still add jumps.
 * G2a F4.3 `volley { shots, spacing }` (Burst Fire): `shots` chains per interval, `spacing` s
 * apart, each re-picking the target (./volley.ts).
 * Signals: none. State: `{ cooldown, shotsLeft, shotTimer }` (rule 6 + the volley timer).
 */
import type { BehaviorDefOf } from '@data/schemas';
import { buffedRange, rateFactor } from '../buffs';
import { applyToSpawned } from './spawned';
import { NO_UNIT, type BehaviorContext, type BehaviorModule, type TowerSelf } from './types';
import { armVolley, volleyStep, type VolleyState } from './volley';

export type ChainState = { cooldown: number } & VolleyState;
type Def = BehaviorDefOf<'chain'>;

/** One chain starting at unit `first`. */
function zap(def: Def, self: TowerSelf, ctx: BehaviorContext, first: number): void {
  const total = ctx.buffedPierce(self, 1 + def.jumps);
  const hit = ctx.scratch(1, total); // unit ids hit by THIS chain (rule 1: world-owned)
  const idBelow = ctx.nextUnitId; // ids >= this are children the chain spawned
  const u = ctx.units;
  let ref = first;
  let px = self.x;
  let py = self.y;
  let scale = 1;
  for (let k = 0; k < total; k++) {
    const id = u.id[ref] as number;
    const ux = u.x[ref] as number;
    const uy = u.y[ref] as number;
    hit[k] = id;
    ctx.fx(self, def.id, 'chain', px, py, ux, uy, k, id);
    const from = ctx.units.count; // G2a F2
    ctx.damageUnit(self, ref, def.damage, scale);
    for (let s = 0; s < def.onHit.length; s++) {
      if (ctx.isAlive(ref)) ctx.applyStatus(self, ref, def.onHit[s]!);
    }
    applyToSpawned(ctx, self, from, def.onHit, null);
    if (k + 1 === total) return;
    px = ux;
    py = uy;
    ref = ctx.findTarget(self, px, py, def.jumpRadius, 'close', def.damage, hit, k + 1, idBelow);
    if (ref === NO_UNIT) return;
    scale *= def.falloff;
  }
}

/** Pick the tower's target and run one chain from it. False when nothing is in range. */
function shoot(def: Def, self: TowerSelf, ctx: BehaviorContext): boolean {
  const range = buffedRange(def.range ?? self.loadout.range, self.buffs);
  const t = ctx.findTarget(self, self.x, self.y, range, self.targeting, def.damage);
  if (t === NO_UNIT) return false;
  const dx = (ctx.units.x[t] as number) - self.x;
  const dy = (ctx.units.y[t] as number) - self.y;
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len > 0) ctx.aim(self, dx / len, dy / len);
  zap(def, self, ctx, t);
  return true;
}

export const chainBehavior: BehaviorModule<'chain', ChainState> = {
  kind: 'chain',

  init: () => ({ cooldown: 0, shotsLeft: 0, shotTimer: 0 }),

  update(def, state, self, ctx) {
    const f = rateFactor(self.buffs);
    if (f <= 0) return;
    if (state.shotsLeft > 0) volleyStep(def, state, self, ctx, f, shoot); // G2a F4.3
    state.cooldown -= ctx.dt * f;
    if (state.cooldown > 0) return;
    while (state.cooldown <= 0) {
      if (!shoot(def, self, ctx)) {
        state.cooldown = 0; // idle: clamp, no banked chains
        return;
      }
      armVolley(def, state);
      state.cooldown += def.interval;
    }
  },

  onDefChanged(_prev, next, state) {
    if (state.cooldown > next.interval) state.cooldown = next.interval;
    if (!next.volley) state.shotsLeft = 0;
    return state;
  },
};
