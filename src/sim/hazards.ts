/**
 * Track hazards (P3-02): the runtime of the `trackHazard` effect (Spike Strip support drop, or a
 * point-targeted tower/hero ability). The world (src/sim/world.ts) owns the list
 * (`WorldState.hazards`); this module holds the state shape and the pure geometry.
 *
 * Rules (also on `EffectSchema` 'trackHazard'):
 *  - Laying: the chosen point snaps to the closest point of the closest GROUND lane centre line
 *    (`snapToTrack`); it must be within that lane's `halfWidth`, else the command is rejected
 *    `invalidPlacement` with detail `offTrack` (`world.check` tells the UI before the click).
 *  - Hitting (tick step 7, while units move): a unit on that lane whose distance goes from
 *    below the hazard's distance to at or past it this tick takes one hit of the effect's
 *    `damage` through the damage pipeline (no tower buffs; pops credited to the source tower,
 *    -1 for a drop). Units that don't move (frozen, stunned, build phase) never cross. A child
 *    spawned behind the hazard by a pop crosses it again later.
 *  - Ending: each hit subtracts the layers it popped; at 0 pops left the hazard is removed
 *    ('spent'; the last hit may pop more than what was left). With a `duration`, it is removed
 *    after that much ROUND time ('expired'). `hazardPlaced` / `hazardRemoved` events.
 * Allocation-free per tick (no hazards: one length check).
 */
import type { LanePath } from './lanes';

/** One live hazard (plain JSON, part of `WorldState`). */
export interface HazardState {
  id: number;
  /** Index into `content.variants.hazards` (the `trackHazard` effect). */
  spec: number;
  /** Tower credited with its pops; -1 = a support drop. */
  towerId: number;
  /** Lane index into `content.lanes` (always a ground lane). */
  lane: number;
  /** Distance along the lane. */
  distance: number;
  /** Snapped position and the lane direction there (render: rotate the sprite to it). */
  x: number;
  y: number;
  dirX: number;
  dirY: number;
  /** Layers it can still pop. */
  popsLeft: number;
  /** Seconds of round time left, -1 = no time limit. */
  left: number;
}

/** Result of `snapToTrack`. */
export interface TrackSnap {
  lane: number;
  distance: number;
  x: number;
  y: number;
  dirX: number;
  dirY: number;
}

/**
 * Closest point on any ground lane's centre line to (px, py), if it lies within that lane's
 * `halfWidth`; null otherwise. Ties: the lower lane index, then the earlier segment. Command time
 * only (allocates the result).
 */
export function snapToTrack(
  lanes: readonly LanePath[],
  groundLanes: readonly number[],
  px: number,
  py: number,
): TrackSnap | null {
  let best: TrackSnap | null = null;
  let bestD2 = Number.POSITIVE_INFINITY;
  for (const li of groundLanes) {
    const lane = lanes[li] as LanePath;
    for (let s = 0; s < lane.segments; s++) {
      const x0 = lane.xs[s] as number;
      const y0 = lane.ys[s] as number;
      const dx = (lane.xs[s + 1] as number) - x0;
      const dy = (lane.ys[s + 1] as number) - y0;
      const len2 = dx * dx + dy * dy;
      if (len2 <= 0) continue;
      let t = ((px - x0) * dx + (py - y0) * dy) / len2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const cx = x0 + dx * t;
      const cy = y0 + dy * t;
      const ex = px - cx;
      const ey = py - cy;
      const d2 = ex * ex + ey * ey;
      if (d2 > lane.halfWidth * lane.halfWidth || d2 >= bestD2) continue;
      const len = Math.sqrt(len2);
      bestD2 = d2;
      best = {
        lane: li,
        distance: (lane.cum[s] as number) + len * t,
        x: cx,
        y: cy,
        dirX: dx / len,
        dirY: dy / len,
      };
    }
  }
  return best;
}
