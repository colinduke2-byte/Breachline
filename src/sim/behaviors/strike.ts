/**
 * Deterministic area strikes for behaviors (P2-02): Orbital Carrier, Strafing Run, airstrikes.
 * Both helpers are QUERY-THEN-DAMAGE (types.ts damage pipeline): the unit list is taken before
 * any damage, so a strike never hits the children it spawns, and each unit is hit once.
 *
 * Selection is deterministic: the units are taken in STORE ORDER (spawn order, so the oldest,
 * usually leading, units first), at most `pierce` of them (0 or less = unlimited). Targeting
 * rules are the tower's (`ctx.queryRadius`: domain, camo detection, and immunity to `damage`),
 * damage goes through `ctx.damageUnit` (the tower's damage buffs apply, pops are credited to it).
 *
 * They use `ctx.scratch(1, ...)`, so a behavior may call them while it holds slot 0.
 * Allocation-free. Return the number of layers popped.
 *
 *   // Orbital strike on a point (radius includes each unit's hitbox, like every query):
 *   strikeCircle(ctx, self, px, py, 90, def.strike.damage, 0);
 *   // Strafing run: a line 300 px ahead of a drone heading (dx, dy):
 *   strikeLine(ctx, self, x, y, x + dx * 300, y + dy * 300, 20, def.strafe.damage, 30);
 */
import type { DamageSpec } from '@data/schemas';
import type { BehaviorContext, TowerSelf } from './types';

/** Hit up to `pierce` targetable units within `radius` (+ unit size) of (x, y). */
export function strikeCircle(
  ctx: BehaviorContext,
  self: TowerSelf,
  x: number,
  y: number,
  radius: number,
  damage: DamageSpec,
  pierce: number,
): number {
  const buf = ctx.scratch(1, ctx.units.count);
  const n = ctx.queryRadius(self, x, y, radius, damage, buf);
  const limit = pierce > 0 && pierce < n ? pierce : n;
  let popped = 0;
  for (let i = 0; i < limit; i++) popped += ctx.damageUnit(self, buf[i] as number, damage, 1);
  return popped;
}

/**
 * Hit up to `pierce` targetable units whose CENTRE is within `halfWidth` of the segment
 * (x0, y0)→(x1, y1) (a capsule; unit size is not added, unlike `strikeCircle`).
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
  const len2 = sx * sx + sy * sy;
  const buf = ctx.scratch(1, ctx.units.count);
  const n = ctx.queryRadius(
    self,
    (x0 + x1) / 2,
    (y0 + y1) / 2,
    Math.sqrt(len2) / 2 + halfWidth,
    damage,
    buf,
  );
  // compact the capsule hits to the front of the buffer, keeping store order
  const u = ctx.units;
  const hw2 = halfWidth * halfWidth;
  let m = 0;
  for (let i = 0; i < n; i++) {
    const r = buf[i] as number;
    const ux = (u.x[r] as number) - x0;
    const uy = (u.y[r] as number) - y0;
    let t = len2 > 0 ? (ux * sx + uy * sy) / len2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = ux - sx * t;
    const ey = uy - sy * t;
    if (ex * ex + ey * ey <= hw2) buf[m++] = r;
  }
  const limit = pierce > 0 && pierce < m ? pierce : m;
  let popped = 0;
  for (let i = 0; i < limit; i++) popped += ctx.damageUnit(self, buf[i] as number, damage, 1);
  return popped;
}
