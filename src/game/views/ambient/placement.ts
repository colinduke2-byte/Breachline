/**
 * Pure placement helpers for the ambient layers (P7-51): geometry tests and the dust-devil route.
 * No Phaser, no allocation in per-frame code (everything here runs once at construction).
 */
import type { AmbientMapGeometry, Polygon } from './types';

export function mulberry(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function distToSeg(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function pointInPoly(x: number, y: number, poly: Polygon): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i] as readonly [number, number];
    const b = poly[j] as readonly [number, number];
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0])
      inside = !inside;
  }
  return inside;
}

export function polyBounds(poly: Polygon): { x0: number; y0: number; x1: number; y1: number } {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of poly) {
    if (p[0] < x0) x0 = p[0];
    if (p[0] > x1) x1 = p[0];
    if (p[1] < y0) y0 = p[1];
    if (p[1] > y1) y1 = p[1];
  }
  return { x0, y0, x1, y1 };
}

export function polyCenter(poly: Polygon): [number, number] {
  let sx = 0;
  let sy = 0;
  for (const p of poly) {
    sx += p[0];
    sy += p[1];
  }
  return [sx / poly.length, sy / poly.length];
}

/** A random point inside `poly` (falls back to its centre after 40 misses). */
export function randomInPoly(poly: Polygon, rnd: () => number): [number, number] {
  const b = polyBounds(poly);
  for (let i = 0; i < 40; i++) {
    const x = b.x0 + (b.x1 - b.x0) * rnd();
    const y = b.y0 + (b.y1 - b.y0) * rnd();
    if (pointInPoly(x, y, poly)) return [x, y];
  }
  return polyCenter(poly);
}

export function nearLane(map: AmbientMapGeometry, x: number, y: number, pad: number): boolean {
  for (const l of map.lanes) {
    const r = (l.halfWidth ?? 24) + pad;
    for (let i = 0; i + 1 < l.points.length; i++) {
      const a = l.points[i] as readonly [number, number];
      const b = l.points[i + 1] as readonly [number, number];
      if (distToSeg(x, y, a[0], a[1], b[0], b[1]) < r) return true;
    }
  }
  return false;
}

function inBlocked(map: AmbientMapGeometry, x: number, y: number): boolean {
  for (const p of map.blocked ?? []) if (pointInPoly(x, y, p)) return true;
  return false;
}

function clearSpot(map: AmbientMapGeometry, x: number, y: number, pad: number): boolean {
  return !nearLane(map, x, y, pad) && !inBlocked(map, x, y);
}

function clearSegment(
  map: AmbientMapGeometry,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  pad: number,
): boolean {
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    if (!clearSpot(map, ax + (bx - ax) * t, ay + (by - ay) * t, pad)) return false;
  }
  return true;
}

/**
 * Waypoints of a dust devil's wander, as a flat [x0, y0, x1, y1, ...] list that is walked there and
 * back (ping-pong). Every leg keeps `pad` px clear of every lane and blocker, so the devil travels
 * off the path. If the map is too crowded to find a leg it settles for fewer points (min 2).
 */
export function devilRoute(
  map: AmbientMapGeometry,
  rnd: () => number,
  legs = 4,
  pad = 70,
): number[] {
  const m = 90;
  const pick = (): [number, number] | null => {
    for (let i = 0; i < 80; i++) {
      const x = m + rnd() * (map.size.w - 2 * m);
      const y = m + rnd() * (map.size.h - 2 * m);
      if (clearSpot(map, x, y, pad)) return [x, y];
    }
    return null;
  };
  const first = pick() ?? [map.size.w / 2, map.size.h / 2];
  const out: number[] = [first[0], first[1]];
  for (let k = 0; k < legs; k++) {
    const ax = out[out.length - 2] as number;
    const ay = out[out.length - 1] as number;
    let added = false;
    for (let tries = 0; tries < 30 && !added; tries++) {
      const p = pick();
      if (
        p &&
        Math.hypot(p[0] - ax, p[1] - ay) > 160 &&
        clearSegment(map, ax, ay, p[0], p[1], pad)
      ) {
        out.push(p[0], p[1]);
        added = true;
      }
    }
    if (!added) break;
  }
  if (out.length < 4) out.push(first[0] + 60, first[1]);
  return out;
}
