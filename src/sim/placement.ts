/**
 * Free placement validation (PLAN §1.4): a tower's circle footprint must lie inside the play area
 * and must not overlap ground lanes (distance > halfWidth + footprint), blocked polygons or other
 * towers. Pad zones only accept towers with `allowPadZones`. Pure; no allocation.
 */
import type { MapDef, Polygon } from '@data/schemas';
import type { PlacementIssue } from './commands';
import type { LanePath } from './lanes';

export interface PlacedFootprint {
  readonly x: number;
  readonly y: number;
  readonly footprint: number;
}

function segDistSq(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const ex = ax + dx * t - px;
  const ey = ay + dy * t - py;
  return ex * ex + ey * ey;
}

export function pointInPolygon(x: number, y: number, poly: Polygon): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i] as [number, number];
    const [xj, yj] = poly[j] as [number, number];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** True if the circle overlaps the polygon (center inside, or any edge closer than r). */
export function circleHitsPolygon(x: number, y: number, r: number, poly: Polygon): boolean {
  if (pointInPolygon(x, y, poly)) return true;
  const r2 = r * r;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i] as [number, number];
    const [xj, yj] = poly[j] as [number, number];
    if (segDistSq(x, y, xj, yj, xi, yi) < r2) return true;
  }
  return false;
}

/** Returns null if placement is valid, else the first issue found. */
export function checkPlacement(
  map: MapDef,
  lanes: readonly LanePath[],
  towers: readonly PlacedFootprint[],
  x: number,
  y: number,
  footprint: number,
  allowPadZones: boolean,
): PlacementIssue | null {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return 'outOfBounds';
  if (
    x - footprint < 0 ||
    y - footprint < 0 ||
    x + footprint > map.size.w ||
    y + footprint > map.size.h
  ) {
    return 'outOfBounds';
  }
  for (const lane of lanes) {
    if (lane.kind !== 'ground') continue;
    const min = lane.halfWidth + footprint;
    const min2 = min * min;
    for (let s = 0; s < lane.segments; s++) {
      const d2 = segDistSq(
        x,
        y,
        lane.xs[s] as number,
        lane.ys[s] as number,
        lane.xs[s + 1] as number,
        lane.ys[s + 1] as number,
      );
      if (d2 <= min2) return 'onPath';
    }
  }
  for (const poly of map.blocked) if (circleHitsPolygon(x, y, footprint, poly)) return 'blocked';
  if (!allowPadZones) {
    for (const poly of map.padZones) if (circleHitsPolygon(x, y, footprint, poly)) return 'padOnly';
  }
  for (const t of towers) {
    const dx = t.x - x;
    const dy = t.y - y;
    const min = t.footprint + footprint;
    if (dx * dx + dy * dy < min * min) return 'overlapsTower';
  }
  return null;
}
