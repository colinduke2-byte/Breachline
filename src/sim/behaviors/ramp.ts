/**
 * `rampBeam` behavior (Laser Lance): REFERENCE for a lock-on attack whose damage grows while it
 * holds the same unit. Data: `RampBeamBehaviorSchema` in src/data/schemas.ts (formula there);
 * reference content: src/data/examples/laser-lance.ts.
 *
 * Each tick, in this order:
 *  1. Locks. For every beam b: if its unit (by id) is gone, or no longer targetable (dead,
 *     out of range, camo without detection, now immune), the lock drops and `held[b]` resets to
 *     0. Every free beam then takes the best target by the tower's targeting mode that no other
 *     beam holds (`findTarget` with the other beams' ids as `exclude`); a free beam that finds
 *     nothing resets `held[b]` to 0 (so a Refractor carry-over only survives an immediate jump).
 *  2. Ramp (rule 7: round phase only). Every locked beam: `held[b] += dt`, capped at `rampTime`.
 *     The overdrive timer (Solar Lance) counts down here too.
 *  3. Damage (rule 6 timer, scaled by rate buffs; idles at 0 while no beam is locked). Each
 *     reload, every locked beam in beam order hits its unit with `ctx.damageUnit(..., scale)`:
 *       ramp(b) = held[b] / rampTime   max = maxScale × (overdrive > 0 ? overdriveMul : 1)
 *       scale   = (1 + (max − 1) × ramp(b)) × (1 + crossBoost × Σ_{j≠b, locked} ramp(j))
 *     then the `onHit` statuses. If the hit destroyed the unit (`!ctx.isAlive(ref)`), the beam
 *     unlocks and keeps `retainOnKill × held[b]` for its next target (Refractor; 0 = reset).
 *     Pops keep the unit id, so the lock and the ramp survive layer pops.
 *  4. Visuals: one `towerFx` 'ramp' per locked beam per tick (value = ramp 0..1).
 * The tower aims at beam 0's unit (else the first locked beam's).
 * Signals: `fill-ramp` (SIGNAL_FILL_RAMP), value = seconds: `held` = rampTime on every beam and
 * the overdrive timer = value.
 * State: `{ cooldown, ids: number[beams] (-1 = free), held: number[beams], overdrive }`. Changing
 * `beams` (upgrade) keeps beams 0..n-1 as they are.
 */
import type { BehaviorDefOf } from '@data/schemas';
import { buffedRange, rateFactor } from '../buffs';
import { applyToSpawned } from './spawned';
import { NO_UNIT, SIGNAL_FILL_RAMP, type BehaviorModule } from './types';

export type RampState = { cooldown: number; ids: number[]; held: number[]; overdrive: number };
type Def = BehaviorDefOf<'rampBeam'>;

const fresh = (n: number): RampState => ({
  cooldown: 0,
  ids: new Array<number>(n).fill(-1),
  held: new Array<number>(n).fill(0),
  overdrive: 0,
});

/** ramp(b) in [0, 1]. */
const rampOf = (def: Def, state: RampState, b: number): number => {
  const r = (state.held[b] as number) / def.rampTime;
  return r < 1 ? r : 1;
};

export const rampBeamBehavior: BehaviorModule<'rampBeam', RampState> = {
  kind: 'rampBeam',
  signals: [SIGNAL_FILL_RAMP],

  init: (def) => fresh(def.beams),

  update(def, state, self, ctx) {
    const n = def.beams;
    const ids = state.ids;
    const held = state.held;
    const u = ctx.units;
    const range = buffedRange(def.range ?? self.loadout.range, self.buffs);

    // 1. locks
    for (let b = 0; b < n; b++) {
      const id = ids[b] as number;
      if (id < 0) continue;
      const ref = ctx.resolveUnit(id);
      if (ref === NO_UNIT || !ctx.isTargetable(self, ref, self.x, self.y, range, def.damage)) {
        ids[b] = -1;
        held[b] = 0;
      }
    }
    const taken = ctx.scratch(0, n); // ids held by the other beams (rule 1)
    for (let b = 0; b < n; b++) {
      if ((ids[b] as number) >= 0) continue;
      let k = 0;
      for (let j = 0; j < n; j++) if ((ids[j] as number) >= 0) taken[k++] = ids[j] as number;
      const t = ctx.findTarget(self, self.x, self.y, range, self.targeting, def.damage, taken, k);
      if (t === NO_UNIT) held[b] = 0;
      else ids[b] = u.id[t] as number;
    }

    // 2. ramp (rule 7: accrues only in a round)
    if (ctx.inRound) {
      for (let b = 0; b < n; b++) {
        if ((ids[b] as number) < 0) continue;
        const h = (held[b] as number) + ctx.dt;
        held[b] = h < def.rampTime ? h : def.rampTime;
      }
      if (state.overdrive > 0) {
        const o = state.overdrive - ctx.dt;
        state.overdrive = o > 0 ? o : 0;
      }
    }

    // aim + visuals
    let aimed = false;
    for (let b = 0; b < n; b++) {
      const id = ids[b] as number;
      if (id < 0) continue;
      const ref = ctx.resolveUnit(id);
      const ux = u.x[ref] as number;
      const uy = u.y[ref] as number;
      if (!aimed) {
        const dx = ux - self.x;
        const dy = uy - self.y;
        const len = Math.sqrt(dx * dx + dy * dy);
        if (len > 0) ctx.aim(self, dx / len, dy / len);
        aimed = true;
      }
      ctx.fx(self, def.id, 'ramp', self.x, self.y, ux, uy, rampOf(def, state, b), id);
    }

    // 3. damage (rule 6)
    const f = rateFactor(self.buffs);
    if (f <= 0) return;
    state.cooldown -= ctx.dt * f;
    if (state.cooldown > 0) return;
    if (!aimed) {
      state.cooldown = 0; // idle: no beam locked
      return;
    }
    const max = def.maxScale * (state.overdrive > 0 ? def.overdriveMul : 1);
    while (state.cooldown <= 0) {
      let sum = 0;
      for (let b = 0; b < n; b++) if ((ids[b] as number) >= 0) sum += rampOf(def, state, b);
      for (let b = 0; b < n; b++) {
        const id = ids[b] as number;
        if (id < 0) continue;
        const ref = ctx.resolveUnit(id);
        if (ref === NO_UNIT) continue; // destroyed earlier in this volley (splash, overkill)
        const r = rampOf(def, state, b);
        const scale = (1 + (max - 1) * r) * (1 + def.crossBoost * (sum - r));
        const from = ctx.units.count; // G2a F2
        ctx.damageUnit(self, ref, def.damage, scale);
        for (let s = 0; s < def.onHit.length; s++) {
          if (ctx.isAlive(ref)) ctx.applyStatus(self, ref, def.onHit[s]!);
        }
        applyToSpawned(ctx, self, from, def.onHit, null);
        if (!ctx.isAlive(ref)) {
          ids[b] = -1;
          held[b] = (held[b] as number) * def.retainOnKill;
        }
      }
      state.cooldown += def.interval;
    }
  },

  onDefChanged(_prev, next, state) {
    if (state.cooldown > next.interval) state.cooldown = next.interval;
    const n = next.beams;
    if (state.ids.length !== n) {
      const f = fresh(n);
      for (let b = 0; b < n && b < state.ids.length; b++) {
        f.ids[b] = state.ids[b] as number;
        f.held[b] = state.held[b] as number;
      }
      state.ids = f.ids;
      state.held = f.held;
    }
    for (let b = 0; b < n; b++) {
      if ((state.held[b] as number) > next.rampTime) state.held[b] = next.rampTime;
    }
    return state;
  },

  onSignal(def, state, _self, _ctx, signal, value) {
    if (signal !== SIGNAL_FILL_RAMP) return;
    for (let b = 0; b < state.held.length; b++) state.held[b] = def.rampTime;
    if (value > state.overdrive) state.overdrive = value;
  },
};
