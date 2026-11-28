/**
 * G2a F2: statuses that follow a damaging hit also reach the children that hit spawned.
 *
 * A hit that pops a layer appends the extra children at the END of the unit store (the first
 * child replaces the unit in place, same id and slot; see the damage pipeline in ./types.ts).
 * So the units a hit spawned are exactly the slots in [countBefore, ctx.units.count) where
 * `countBefore = ctx.units.count` was read just before the hit. Inherited statuses (freeze, stun,
 * slow, vulnerable) already copy over from a parent that HAD them; this helper covers the other
 * order, "damage, then status" (Cryo pulse with Deep Freeze, Stun Charge, Ionize), so a pulse
 * that pops a unit freezes its whole split, not one child of it.
 *
 * Pattern (every attack behavior with statuses uses it; copy it for new kinds):
 *
 *     const from = ctx.units.count;                 // before the hit
 *     ctx.damageUnit(self, ref, def.damage, 1);
 *     for (const s of def.onHit) if (ctx.isAlive(ref)) ctx.applyStatus(self, ref, s);
 *     applyToSpawned(ctx, self, from, def.onHit, null);
 *
 * Each status still checks its own rules per child (appliesTo, boss freeze, cryo immunity).
 * Allocation-free.
 */
import type { StatusApplication } from '@data/schemas';
import type { BehaviorContext, TowerSelf } from './types';

/**
 * Apply `main` (if not null) then each of `statuses` to every live unit in slots
 * [from, ctx.units.count): the units spawned since `from` was read.
 */
export function applyToSpawned(
  ctx: BehaviorContext,
  self: TowerSelf,
  from: number,
  statuses: readonly StatusApplication[],
  main: StatusApplication | null,
): void {
  const to = ctx.units.count;
  if (to <= from || (main === null && statuses.length === 0)) return;
  for (let r = from; r < to; r++) {
    if (main !== null && ctx.isAlive(r)) ctx.applyStatus(self, r, main);
    for (let s = 0; s < statuses.length; s++) {
      if (ctx.isAlive(r)) ctx.applyStatus(self, r, statuses[s] as StatusApplication);
    }
  }
}
