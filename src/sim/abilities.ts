/**
 * Ability / effect runtime rules (P2-01). The world (src/sim/world.ts `runEffects`) executes the
 * effects; this module holds the pure parts and the written rules Sonnet content relies on.
 *
 * ── Using an ability (`useAbility` command, tick step 1) ─────────────────────────────────────
 *  - Rejected with `abilityOnCooldown` while its cooldown runs, `targetRequired` when a
 *    `targeting: 'point'` ability has no finite x/y, `notImplemented` for effects listed below
 *    as not yet supported. Otherwise the cooldown restarts at `cooldown`, the tower is marked
 *    used (no undo refund), the effects run IN ARRAY ORDER in the same tick, and `abilityUsed`
 *    is emitted (x/y = the point, else the tower).
 *  - Cooldowns count down only in the round phase (build-phase pause, tick step 3b). An ability
 *    may be USED in either phase.
 *
 * ── Effects ─────────────────────────────────────────────────────────────────────────────────
 *  grantCash / grantLives   immediate (`cashChanged` reason 'ability' / 'supportDrop').
 *  signalBehavior           `onSignal` of one behavior of the SOURCE tower (declared signals).
 *  buffTowers               the selector picks targets NOW (`selectTowers` below); each target
 *                           gets a TIMED buff for `duration` s (source = the tower id, -1 for a
 *                           support drop). Re-using it while it runs refreshes the remaining time
 *                           to max(left, duration) instead of adding a second copy. Timed buffs
 *                           count down only in the round phase; they end when the duration runs
 *                           out or the target is sold. `pathMods` (scope self only) switch the
 *                           tower to a precomputed loadout variant while the buff APPLIES (it
 *                           must win its stackKey) — src/sim/variants.ts.
 *  addBehavior              the source tower gains `behavior` for `duration` s (round time), as
 *                           a loadout variant: it is `init`ed when it starts and dropped when it
 *                           ends; re-use refreshes the time.
 *  strike                   instant damage (the source tower's damage buffs apply; pops are
 *                           credited to it) to the units picked by `area` (`selectArea` in the
 *                           world), at most `pierce` units (omit = all). Immune units are not
 *                           picked. Camo units are picked only when `requiresCamoDetection` is
 *                           false or the source tower sees camo. Domain: the source tower's
 *                           `targets` (support drops: both).
 *  applyStatus              `status` on every unit `area` picks (same picking rules, no damage
 *                           filter; each status checks its own immunity rule).
 *  trackHazard              P3-02: lays a track hazard at the point (src/sim/hazards.ts has the
 *                           rules; off the track → `invalidPlacement` / `offTrack`).
 *  Hero abilities (P3-02) are tower abilities of the hero instance: same rules, `towerId` = the
 *  hero's id. Support drops run the same effects with no source tower (`useSupportDrop`).
 * Areas: screen (every unit, store order); point / self (circle, store order); strongest (the N
 * units with the most RBE left in the source tower's range, ties by first, then lowest id;
 * `bossOnly`); line (from the source tower toward the point, or along its aim when the ability
 * is not point-targeted; ordered along the line). Support drops can't use self / strongest /
 * line (no source tower): those pick nothing.
 * Geometry (G2a F5, one rule sim-wide): a unit is inside an area when its HITBOX touches it
 * (radius + unit size for circles, half-width + unit size for lines). Circles pick in store
 * order, lines in order along the line, exactly like `ctx.queryRadius` / `ctx.queryLine`. The
 * `line` area and the behavior-side `strikeLine` (src/sim/behaviors/strike.ts, Strafing Run)
 * run the same world `lineQuery`.
 */
import type { EffectKind, TowerCategory, TowerSelector } from '@data/schemas';

/** Effect kinds the world executes. Others make the command reject `notImplemented`. */
export const SUPPORTED_EFFECTS: ReadonlySet<EffectKind> = new Set<EffectKind>([
  'grantCash',
  'grantLives',
  'signalBehavior',
  'buffTowers',
  'addBehavior',
  'strike',
  'applyStatus',
  'trackHazard', // P3-02
]);

/** The facts about one tower a selector needs. */
export interface SelectableTower {
  readonly id: number;
  readonly type: string;
  readonly x: number;
  readonly y: number;
  /** P3-02: null for heroes (they never match a `categories` filter). */
  readonly category: TowerCategory | null;
}

/**
 * True if `sel`, cast by `src` (null for research / support drops), picks `target`.
 * `srcRange` = the source's LOADOUT range (scope `range`). All present filters must match:
 *   self    target is the source
 *   range   distance center to center <= srcRange (source excluded unless includeSelf)
 *   radius  distance <= sel.radius (source excluded unless includeSelf)
 *   global  every tower (source excluded unless includeSelf)
 * then `towerIds` (target type) and `categories` (target category). Without a source only
 * `global` can match. P5-58: `point` never matches here (it has no anchor without the chosen
 * point); use `pickPointTower`. Allocation-free.
 */
export function selectTowers(
  sel: TowerSelector,
  src: SelectableTower | null,
  srcRange: number,
  target: SelectableTower,
): boolean {
  const isSelf = src !== null && src.id === target.id;
  if (sel.scope === 'self') {
    if (!isSelf) return false;
  } else {
    if (isSelf && !sel.includeSelf) return false;
    if (sel.scope === 'point') return false; // P5-58: see pickPointTower
    if (sel.scope !== 'global') {
      if (!src) return false;
      const r = sel.scope === 'range' ? srcRange : (sel.radius as number);
      const dx = target.x - src.x;
      const dy = target.y - src.y;
      if (dx * dx + dy * dy > r * r) return false;
    }
  }
  if (sel.towerIds && !sel.towerIds.includes(target.type)) return false;
  if (sel.categories && (target.category === null || !sel.categories.includes(target.category)))
    return false;
  return true;
}

/**
 * P5-58: the ONE tower a `point` selector picks: nearest to (px, py) among `towers` within
 * `sel.radius` of the point that pass `towerIds` / `categories` (the source `src` is skipped
 * unless `includeSelf`). Ties keep the earliest in `towers` (placement order). Null when none
 * qualifies or the point is not finite. Allocation-free.
 */
export function pickPointTower<T extends SelectableTower>(
  sel: TowerSelector,
  src: SelectableTower | null,
  towers: readonly T[],
  px: number,
  py: number,
): T | null {
  if (sel.scope !== 'point' || !(Number.isFinite(px) && Number.isFinite(py))) return null;
  const r = sel.radius as number;
  let best: T | null = null;
  let bestD = r * r;
  for (let i = 0; i < towers.length; i++) {
    const t = towers[i] as T;
    if (src !== null && src.id === t.id && !sel.includeSelf) continue;
    if (sel.towerIds && !sel.towerIds.includes(t.type)) continue;
    if (sel.categories && (t.category === null || !sel.categories.includes(t.category))) continue;
    const dx = t.x - px;
    const dy = t.y - py;
    const d = dx * dx + dy * dy;
    if (d < bestD || (best === null && d === bestD)) {
      best = t;
      bestD = d;
    }
  }
  return best;
}
