/**
 * Behavior-side line strike (P2-02, G2a F5): Strafing Run, and any behavior that hits "everything
 * in a line ahead of X" from its own code (a signal, a drone).
 *
 * ONE line geometry in the whole sim: `strikeLine` is built on `ctx.queryLine`, the same query as
 * the `beam` behavior and the ability `line` area (world `lineQuery`). A unit is hit when its
 * HITBOX (centre distance to the segment <= halfWidth + unit size) touches the segment, and the
 * hits are taken in order ALONG THE LINE (nearest first; ties: store order), so a `pierce` cap
 * keeps the units nearest the start. Query-then-damage (types.ts damage pipeline): the list is
 * taken before any damage, so a strike never hits the children it spawns, and each unit is hit
 * once. Targeting rules are the tower's (domain, camo detection, immunity to `damage`); damage
 * goes through `ctx.damageUnit` (damage buffs apply, pops credited to the tower).
 *
 * Circles: there is no behavior-side circle helper. Ability strikes (Orbital Carrier, Tempest,
 * Bunker Buster) use the `strike` EFFECT, which the world runs over an `AreaSelector`
 * (src/sim/abilities.ts "Areas": hitbox, store order). A behavior that needs a circle uses
 * `ctx.queryRadius` + `ctx.damageUnit` directly (the `burst` behavior is the reference).
 *
 * Uses `ctx.scratch(1, ...)`, so a behavior may call it while it holds slot 0. Allocation-free.
 * Returns the number of layers popped.
 *
 *   // Strafing run: a line 300 px ahead of a drone heading (dx, dy), 40 px wide, 30 units max:
 *   strikeLine(ctx, self, x, y, x + dx * 300, y + dy * 300, 20, def.strafe.damage, 30);
 */
import type { DamageSpec } from '@data/schemas';
import type { BehaviorContext, TowerSelf } from './types';

/**
 * Hit up to `pierce` targetable units whose hitbox touches the segment (x0, y0)→(x1, y1) with
 * half-width `halfWidth`, nearest to (x0, y0) first. `pierce` <= 0 = unlimited. A zero-length
 * segment hits nothing.
 */
export function strikeLine(
  ctx: BehaviorContext,
  self: TowerSelf,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  halfWidth: number,
  damage: DamageSpec,
  pierce: number,
): number {
  const sx = x1 - x0;
  const sy = y1 - y0;
  const len = Math.sqrt(sx * sx + sy * sy);
  if (!(len > 0)) return 0;
  const buf = ctx.scratch(1, ctx.units.count);
  const n = ctx.queryLine(self, x0, y0, sx / len, sy / len, len, halfWidth * 2, damage, buf);
  const limit = pierce > 0 && pierce < n ? pierce : n;
  let popped = 0;
  for (let i = 0; i < limit; i++) popped += ctx.damageUnit(self, buf[i] as number, damage, 1);
  return popped;
}
