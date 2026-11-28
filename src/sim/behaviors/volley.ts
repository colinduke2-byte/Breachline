/**
 * G2a F4.3: the volley timer shared by `projectile` and `chain` (Burst Fire). Data:
 * `VolleySchema` in src/data/schemas.ts (`volley: { shots, spacing }` on the behavior); reference
 * content: src/data/examples/volley-patterns.ts.
 *
 * Timeline of one interval with `volley { shots: 3, spacing: 0.1 }`:
 *   t = 0     the interval comes due (rule-6 timer): shot 1 fires at the target, then
 *             `armVolley` sets shotsLeft = 2, shotTimer = spacing (measured from the TICK shot 1
 *             fired on; a shot fires on the first tick its timer is <= 0, with a 1e-9 tolerance
 *             so 0.1 s at 60 ticks/s is exactly 6 ticks)
 *   t = 0.1   `volleyStep`: shot 2 (the behavior's `shoot` re-picks the target)
 *   t = 0.2   shot 3; shotsLeft = 0
 *   t = interval  the next interval, shot 1 again
 * Rate buffs scale `spacing` exactly like the interval (the step takes the same factor `f`).
 * No target for a later shot = the rest of the volley is dropped (nothing is banked, rule 6).
 * `validateAll` requires (shots − 1) × spacing < interval at every tier.
 *
 * Use in a behavior (state = `{ cooldown } & VolleyState`, init both fields to 0):
 *
 *     const f = rateFactor(self.buffs);
 *     if (f <= 0) return;
 *     if (state.shotsLeft > 0) volleyStep(def, state, self, ctx, f, shoot);   // later shots
 *     state.cooldown -= ctx.dt * f;
 *     ...                                                // the usual rule-6 timer
 *     while (state.cooldown <= 0) {
 *       fireOnce(...);
 *       armVolley(def, state);                           // no-op when def.volley is absent
 *       state.cooldown += def.interval;
 *     }
 *
 * `shoot` must be a module-level function (no closure per tick, rule 1). Allocation-free.
 */
import type { Volley } from '@data/schemas';
import type { BehaviorContext, TowerSelf } from './types';

/** The volley part of a behavior's state (plain JSON). */
export type VolleyState = {
  /** Shots of the current volley still to fire (0 = no volley in progress). */
  shotsLeft: number;
  /** Rate-scaled seconds until the next of those shots. */
  shotTimer: number;
};

type VolleyDef = { readonly volley?: Volley | undefined };

/** Tolerance for "the timer reached 0" (float sums of dt). Engine constant, not balance. */
const EPS = 1e-9;

/** Arm the rest of a volley right after its first shot (shot 2 comes `spacing` later). */
export function armVolley(def: VolleyDef, state: VolleyState): void {
  const v = def.volley;
  if (!v) return;
  state.shotsLeft = v.shots - 1;
  state.shotTimer = v.spacing;
}

/**
 * Advance a volley in progress by one tick at rate factor `f` and fire every shot that came due
 * (`shoot` returns false when there is no target: the volley ends).
 */
export function volleyStep<D extends VolleyDef>(
  def: D,
  state: VolleyState,
  self: TowerSelf,
  ctx: BehaviorContext,
  f: number,
  shoot: (def: D, self: TowerSelf, ctx: BehaviorContext) => boolean,
): void {
  const v = def.volley;
  if (!v) {
    state.shotsLeft = 0;
    state.shotTimer = 0;
    return;
  }
  state.shotTimer -= ctx.dt * f;
  while (state.shotsLeft > 0 && state.shotTimer <= EPS) {
    if (!shoot(def, self, ctx)) {
      state.shotsLeft = 0;
      break;
    }
    state.shotsLeft--;
    state.shotTimer += v.spacing;
  }
  if (state.shotsLeft === 0) state.shotTimer = 0;
}
