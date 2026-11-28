/**
 * Shared helpers for the map background generators (`tools/gen-*-bg.ts`). No side effects on import.
 * Geometry always comes from `src/data/maps/<id>.json` so the art can never drift from the sim.
 * Run generators with `node tools/gen-<map>-bg.ts` (Node >= 22.18 strips types).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export type Pt = readonly [number, number];
export interface LaneJson {
  id: string;
  kind: string;
  halfWidth?: number;
  points: Pt[];
}
export interface MapJson {
  id: string;
  size: { w: number; h: number };
  lanes: LaneJson[];
  blocked: Pt[][];
  padZones?: Pt[][];
}
export interface Palette {
  outline: string;
  team: Record<string, string>;
}

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function loadMap(id: string): MapJson {
  return JSON.parse(readFileSync(resolve(root, `src/data/maps/${id}.json`), 'utf8')) as MapJson;
}
export function loadPalette(): Palette {
  return JSON.parse(readFileSync(resolve(root, 'assets/palette.json'), 'utf8')) as Palette;
}

/** Deterministic PRNG (mulberry32). Never use Math.random in generators. */
export function makeRnd(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const f = (n: number): string => String(Math.round(n * 10) / 10);
export const pts = (p: readonly Pt[]): string => p.map(([x, y]) => `${f(x)},${f(y)}`).join(' ');
export const pathD = (p: readonly Pt[]): string =>
  `M${p.map(([x, y]) => `${f(x)} ${f(y)}`).join(' L')}`;

export function distToSeg(px: number, py: number, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy));
}
export function distToPolyline(px: number, py: number, line: readonly Pt[]): number {
  let d = Infinity;
  for (let i = 0; i + 1 < line.length; i++)
    d = Math.min(d, distToSeg(px, py, line[i]!, line[i + 1]!));
  return d;
}
export function inPoly(px: number, py: number, poly: readonly Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!;
    const [xj, yj] = poly[j]!;
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = true;
  }
  return inside;
}
export function distToPoly(px: number, py: number, poly: readonly Pt[]): number {
  if (inPoly(px, py, poly)) return 0;
  let d = Infinity;
  for (let i = 0; i < poly.length; i++)
    d = Math.min(d, distToSeg(px, py, poly[i]!, poly[(i + 1) % poly.length]!));
  return d;
}
export function centroid(p: readonly Pt[]): Pt {
  let x = 0;
  let y = 0;
  for (const q of p) {
    x += q[0];
    y += q[1];
  }
  return [x / p.length, y / p.length];
}
export function scaled(p: readonly Pt[], k: number, dx = 0, dy = 0): Pt[] {
  const [cx, cy] = centroid(p);
  return p.map(([x, y]) => [cx + (x - cx) * k + dx, cy + (y - cy) * k + dy] as Pt);
}
export function bbox(p: readonly Pt[]) {
  const xs = p.map((q) => q[0]);
  const ys = p.map((q) => q[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
}

export const groundLanes = (map: MapJson): LaneJson[] =>
  map.lanes.filter((l) => l.kind === 'ground');

/**
 * Returns a predicate: true when a decoration of radius r at (x,y) would touch a ground lane,
 * a blocked polygon, or an extra keep-out region (spawn / core art).
 */
export function makeClear(
  map: MapJson,
  extraKeepOut: (x: number, y: number, r: number) => boolean = () => false,
): (x: number, y: number, r: number) => boolean {
  const lanes = groundLanes(map);
  return (x, y, r) => {
    for (const l of lanes) {
      const border = 2 * (l.halfWidth ?? 0) + 16;
      if (distToPolyline(x, y, l.points) < border / 2 + r + 6) return false;
    }
    if (extraKeepOut(x, y, r)) return false;
    if ((map.padZones ?? []).some((p) => inPoly(x, y, p) || distToPoly(x, y, p) <= r + 6))
      return false;
    return map.blocked.every((p) => distToPoly(x, y, p) > r + 6);
  };
}

/** Draws a Drone Bay landing pad: base plate, inner deck, corner lights and an H mark. */
export function drawPad(
  o: string[],
  poly: readonly Pt[],
  c: { base: string; deck: string; mark: string; light: string; outline: string },
): void {
  const b = bbox(poly);
  const [cx, cy] = centroid(poly);
  o.push(`<polygon points="${pts(scaled(poly, 1, 8, 10))}" fill="#000" opacity="0.18"/>`);
  o.push(
    `<polygon points="${pts(poly)}" fill="${c.base}" stroke="${c.outline}" stroke-width="5" stroke-linejoin="round"/>`,
  );
  o.push(
    `<polygon points="${pts(scaled(poly, 0.84))}" fill="${c.deck}" stroke="${c.outline}" stroke-width="3" stroke-linejoin="round"/>`,
  );
  const h = Math.min(b.x1 - b.x0, b.y1 - b.y0) * 0.22;
  o.push(
    `<path d="M${f(cx - h)} ${f(cy - h)} V${f(cy + h)} M${f(cx + h)} ${f(cy - h)} V${f(cy + h)} M${f(cx - h)} ${f(cy)} H${f(cx + h)}" fill="none" stroke="${c.mark}" stroke-width="7" stroke-linecap="round"/>`,
  );
  for (const [px, py] of scaled(poly, 0.92))
    o.push(
      `<circle cx="${f(px)}" cy="${f(py)}" r="6" fill="${c.light}" stroke="${c.outline}" stroke-width="2.5"/>`,
    );
}

export interface LaneColors {
  border: string;
  surface: string;
  light: string;
  detail: string;
}

/** Draws one ground lane: shadow, border, surface, light strip, centre dashes, chevrons. */
export function drawLane(o: string[], lane: LaneJson, c: LaneColors): void {
  const hw = lane.halfWidth ?? 0;
  const borderW = 2 * hw + 16;
  const surfaceW = 2 * hw + 4; // always wider than the sim lane
  const d = pathD(lane.points);
  const stroke = (w: number, col: string, extra = ''): string =>
    `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="butt" ${extra}/>`;
  o.push(stroke(borderW + 8, '#000', 'opacity="0.14" transform="translate(0 5)"'));
  o.push(stroke(borderW, c.border));
  o.push(stroke(surfaceW, c.surface));
  o.push(stroke(surfaceW - 20, c.light, 'opacity="0.6"'));
  o.push(stroke(3, c.border, 'stroke-dasharray="14 18" opacity="0.45"'));
  for (let i = 0; i + 1 < lane.points.length; i++) {
    const a = lane.points[i]!;
    const b = lane.points[i + 1]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ang = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
    for (let s = 110; s < len - 60; s += 150) {
      const x = a[0] + ((b[0] - a[0]) * s) / len;
      const y = a[1] + ((b[1] - a[1]) * s) / len;
      o.push(
        `<path d="M-7 -9 L5 0 L-7 9" transform="translate(${f(x)} ${f(y)}) rotate(${f(ang)})" fill="none" stroke="${c.detail}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" opacity="0.5"/>`,
      );
    }
  }
}

export function svgOpen(map: MapJson): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${map.size.w} ${map.size.h}" width="${map.size.w}" height="${map.size.h}">`;
}

export function writeSvg(o: string[], file: string): void {
  o.push('</svg>');
  writeFileSync(resolve(root, file), o.join('\n') + '\n');
  console.log(`wrote ${file}`);
}
