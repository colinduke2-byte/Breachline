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
  /** G6: exit-gate no-build polygons, split off `blocked` by `loadMap` (see `gateBlocked`). */
  gate?: Pt[][];
}
export interface Palette {
  outline: string;
  team: Record<string, string>;
}

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function loadMap(id: string): MapJson {
  const map = JSON.parse(
    readFileSync(resolve(root, `src/data/maps/${id}.json`), 'utf8'),
  ) as MapJson;
  const split = splitGate(id, map.size, map.lanes, map.blocked);
  map.blocked = split.rest;
  map.gate = split.gate;
  return map;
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
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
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

// ---------------------------------------------------------------------------------------------
// P5-57 finish helpers: soft ambient-occlusion, lane edge detailing, worn ruts and colour grade.
// All deterministic given the caller's seeded `rnd`.
// ---------------------------------------------------------------------------------------------

/** `<defs>` fragment: a soft blob gradient (`#ao`) and a blur filter (`#soft`). Add inside <defs>. */
export const FX_DEFS = `<radialGradient id="ao" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#0b1226" stop-opacity="0.42"/><stop offset="0.55" stop-color="#0b1226" stop-opacity="0.2"/><stop offset="1" stop-color="#0b1226" stop-opacity="0"/></radialGradient>
  <filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="9"/></filter>`;

/** Soft contact-shadow blob under a prop of radius r sitting at (x,y) (its base). */
export function ao(o: string[], x: number, y: number, r: number, k = 1): void {
  o.push(
    `<ellipse cx="${f(x + r * 0.15)}" cy="${f(y + r * 0.55)}" rx="${f(r * 1.7)}" ry="${f(r * 0.85)}" fill="url(#ao)" opacity="${k}"/>`,
  );
}

/** Blurred drop shadow for a blocked polygon, plus a tighter dark contact ring. */
export function softPolyShadow(o: string[], poly: readonly Pt[]): void {
  o.push(
    `<polygon points="${pts(scaled(poly, 1.06, 10, 16))}" fill="#0b1226" opacity="0.34" filter="url(#soft)"/>`,
  );
  o.push(
    `<polygon points="${pts(scaled(poly, 1.02, 3, 5))}" fill="#0b1226" opacity="0.22" stroke="#0b1226" stroke-width="10" stroke-linejoin="round" stroke-opacity="0.12"/>`,
  );
}

/** Per-vertex offset of a polyline by `d` px to the left of travel (mitre-averaged normals). */
export function offsetLine(line: readonly Pt[], d: number): Pt[] {
  return line.map((p, i) => {
    const a = line[Math.max(0, i - 1)]!;
    const b = line[Math.min(line.length - 1, i + 1)]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [p[0] - ((b[1] - a[1]) / len) * d, p[1] + ((b[0] - a[0]) / len) * d] as Pt;
  });
}

export interface EdgeStyle {
  /** Edge stone / curb colours. */
  stone: string;
  stoneLight: string;
  /** Shape: 'pebble' (rounded stones), 'curb' (alternating blocks) or 'bank' (snow/moss lumps). */
  kind: 'pebble' | 'curb' | 'bank';
  outline: string;
  /** Wheel-rut colour. */
  rut: string;
  /** Sparse accent (flowers, rust bolts, ice glints). */
  accent?: string;
}

/**
 * Detail along both edges of a ground lane (stones or curbs sitting on the border) and two faint
 * worn tracks inside the surface. Drawn after the lane so it sits on top of the border but never
 * inside the walkable centre, keeping the path readable.
 */
export function laneEdge(o: string[], lane: LaneJson, rnd: () => number, st: EdgeStyle): void {
  const hw = lane.halfWidth ?? 0;
  const edge = hw + 8; // centre of the border band
  // worn tracks
  for (const side of [-1, 1]) {
    const rut = offsetLine(lane.points, side * hw * 0.42);
    o.push(
      `<path d="${pathD(rut)}" fill="none" stroke="${st.rut}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="46 22 18 30" opacity="0.2"/>`,
    );
  }
  for (let i = 0; i + 1 < lane.points.length; i++) {
    const a = lane.points[i]!;
    const b = lane.points[i + 1]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ux = (b[0] - a[0]) / len;
    const uy = (b[1] - a[1]) / len;
    const ang = (Math.atan2(uy, ux) * 180) / Math.PI;
    for (const side of [-1, 1]) {
      let s = 18 + rnd() * 10;
      while (s < len - 18) {
        s += 20 + rnd() * 16;
        if (rnd() < 0.18) continue;
        const off = edge + (rnd() - 0.5) * 4;
        const x = a[0] + ux * s - uy * side * off;
        const y = a[1] + uy * s + ux * side * off;
        const r = 4 + rnd() * 3.5;
        if (st.kind === 'curb') {
          o.push(
            `<rect x="${f(-r * 1.5)}" y="${f(-r * 0.7)}" width="${f(r * 3)}" height="${f(r * 1.4)}" rx="1.5" transform="translate(${f(x)} ${f(y)}) rotate(${f(ang)})" fill="${rnd() < 0.5 ? st.stone : st.stoneLight}" stroke="${st.outline}" stroke-width="2"/>`,
          );
        } else if (st.kind === 'bank') {
          o.push(
            `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(r * 1.5)}" ry="${f(r * 1.1)}" fill="${st.stone}" stroke="${st.outline}" stroke-width="2" opacity="0.95"/>`,
          );
          o.push(
            `<ellipse cx="${f(x - r * 0.3)}" cy="${f(y - r * 0.35)}" rx="${f(r * 0.8)}" ry="${f(r * 0.45)}" fill="${st.stoneLight}"/>`,
          );
        } else {
          o.push(
            `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(r * 1.2)}" ry="${f(r)}" fill="${st.stone}" stroke="${st.outline}" stroke-width="2"/>`,
          );
          o.push(
            `<circle cx="${f(x - r * 0.35)}" cy="${f(y - r * 0.35)}" r="${f(r * 0.3)}" fill="${st.stoneLight}"/>`,
          );
        }
        if (st.accent && rnd() < 0.1)
          o.push(
            `<circle cx="${f(x + uy * side * 9)}" cy="${f(y - ux * side * 9)}" r="3" fill="${st.accent}"/>`,
          );
      }
    }
  }
}

/**
 * Subtle colour grade: a vertical tint (top, bottom colours) and a soft corner vignette. Kept light
 * (max ~0.2) so the path and build areas stay readable. Call last, before closing the svg.
 */
export function grade(o: string[], w: number, h: number, top: string, bottom: string): void {
  o.push(
    `<defs><linearGradient id="gradeV" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}" stop-opacity="0.16"/><stop offset="1" stop-color="${bottom}" stop-opacity="0.16"/></linearGradient><radialGradient id="vig" cx="50%" cy="50%" r="75%"><stop offset="0.6" stop-color="#0b1226" stop-opacity="0"/><stop offset="1" stop-color="#0b1226" stop-opacity="0.26"/></radialGradient></defs>`,
  );
  o.push(`<rect width="${w}" height="${h}" fill="url(#gradeV)"/>`);
  o.push(`<rect width="${w}" height="${h}" fill="url(#vig)"/>`);
}

// ---------------------------------------------------------------------------------------------
// G6 exit art: one clean exit-gate composition shared by every map (Colin's clipping report).
// Everything sits inside x <= W - EXIT_MARGIN so nothing tucks under the right HUD panel, and the
// core ring sits fully on the housing (no part of the pods is covered).
// ---------------------------------------------------------------------------------------------

export const EXIT_MARGIN = 24;
/** Left face of the housing (the path runs into it); the pods straddle this edge. */
export const exitGateLeft = (W: number): number => W - 190;
/** Centre of the core ring. */
export const exitCoreX = (W: number): number => W - 78;
export const EXIT_CORE_R = 46;

export interface ExitGateOpts {
  /** Lane exit y values (ground lanes), used for the dashed lane marks and housing extent. */
  exitsY: readonly number[];
  housingFill: string;
  ringFill: string;
  /** Half-height of the housing around the outermost exits (default 62). */
  halfH?: number;
  /** Draw the core ring (default true); maps with their own centrepiece pass false. */
  ring?: boolean;
}

/** Housing rectangle bounds (also the area towers must stay out of): x0..x1, y0..y1. */
export function exitGateBounds(
  W: number,
  exitsY: readonly number[],
  halfH = 62,
): { x0: number; x1: number; y0: number; y1: number } {
  return {
    x0: exitGateLeft(W) - 24,
    x1: W - EXIT_MARGIN,
    y0: Math.min(...exitsY) - halfH - 28,
    y1: Math.max(...exitsY) + halfH + 28,
  };
}

/** Keep-out predicate for decoration near the gate (adds a small clearance). */
export function exitKeepOut(
  W: number,
  exitsY: readonly number[],
  halfH = 62,
  extra = 0,
): (x: number, y: number, r: number) => boolean {
  const b = exitGateBounds(W, exitsY, halfH);
  return (x, y, r) =>
    x > b.x0 - 16 - r - extra && y > b.y0 - 16 - r - extra && y < b.y1 + 16 + r + extra;
}

export function drawExitGate(o: string[], pal: Palette, W: number, opts: ExitGateOpts): void {
  const OUT = pal.outline;
  const halfH = opts.halfH ?? 62;
  const L = exitGateLeft(W);
  const R = W - EXIT_MARGIN;
  const top = Math.min(...opts.exitsY) - halfH;
  const bot = Math.max(...opts.exitsY) + halfH;
  const mid = (top + bot) / 2;
  const cx = exitCoreX(W);
  o.push(
    `<rect x="${f(L)}" y="${f(top)}" width="${f(R - L)}" height="${f(bot - top)}" rx="14" fill="${opts.housingFill}" stroke="${OUT}" stroke-width="4"/>`,
  );
  for (const y of opts.exitsY)
    o.push(
      `<path d="M${f(L)} ${f(y)} H${f(R - 4)}" stroke="${pal.team.cyan}" stroke-width="3" stroke-dasharray="10 10" opacity="0.8"/>`,
    );
  if (opts.ring !== false) {
    o.push(
      `<circle cx="${f(cx)}" cy="${f(mid)}" r="${EXIT_CORE_R}" fill="${opts.ringFill}" stroke="${OUT}" stroke-width="5"/>`,
      `<circle cx="${f(cx)}" cy="${f(mid)}" r="${EXIT_CORE_R - 10}" fill="${pal.team.white}" stroke="${OUT}" stroke-width="4"/>`,
      `<circle cx="${f(cx)}" cy="${f(mid)}" r="16" fill="${pal.team.cyan}" stroke="${OUT}" stroke-width="4"/>`,
      `<circle cx="${f(cx - 4)}" cy="${f(mid - 4)}" r="4" fill="#fff"/>`,
    );
  }
  // pods flank the housing top and bottom at the left face, fully visible
  for (const py of [top + 4, bot - 4]) {
    o.push(
      `<rect x="${f(L - 22)}" y="${f(py - 22)}" width="44" height="44" rx="10" fill="${pal.team.white}" stroke="${OUT}" stroke-width="4"/>`,
      `<circle cx="${f(L)}" cy="${f(py)}" r="11" fill="${pal.team.cyan}" stroke="${OUT}" stroke-width="3"/>`,
      `<circle cx="${f(L - 3)}" cy="${f(py - 3)}" r="3" fill="#fff"/>`,
    );
  }
}

// ---------------------------------------------------------------------------------------------
// G6 exit gate no-build polygons. They are appended to each map's `blocked` array (so sim
// placement refuses towers on the gate) and recognised by their exact x extent, so the art
// generators can keep drawing the decorative blocked polygons only.
// ---------------------------------------------------------------------------------------------

/** Per-map housing half-height / extra clearance above (Dustfall's radar dish). */
export const GATE_LAYOUT: Record<string, { halfH?: number; topExtra?: number }> = {
  'dustfall-mine': { topExtra: 110 },
  'verdant-hollow': {},
  'rimeholm-colony': {},
  'cinder-rift': {},
  'orbit-nine': {},
  'tidewater-docks': {},
  'crystal-caverns': { halfH: 90 },
};

const GATE_CELL = 2;

/**
 * No-build rectangles over the exit gate. The gate area is rasterised in 2 px cells; every cell
 * that stays at least `halfWidth + 4` (plus half a cell diagonal) from every ground-lane segment
 * is blocked and merged into rectangles. So no polygon ever touches a lane (the corridor itself is
 * refused by the sim as `onPath`), and no gap between polygon and lane can hold a tower.
 */
export function gateBlocked(
  id: string,
  size: { w: number; h: number },
  lanes: readonly LaneJson[],
): Pt[][] {
  const opt = GATE_LAYOUT[id] ?? {};
  const ground = lanes.filter((l) => l.kind === 'ground');
  const exitsY = [...new Set(ground.map((l) => l.points[l.points.length - 1]![1]))];
  const hw = ground[0]?.halfWidth ?? 22;
  const b = exitGateBounds(size.w, exitsY, opt.halfH ?? 62);
  const x0 = b.x0;
  const x1 = b.x1;
  const yTop = b.y0 - (opt.topExtra ?? 0);
  const yBot = Math.min(size.h - 10, b.y1);
  const need = hw + 4 + GATE_CELL * Math.SQRT1_2;
  const nx = Math.round((x1 - x0) / GATE_CELL);
  const ny = Math.round((yBot - yTop) / GATE_CELL);
  const free = (cx: number, cy: number): boolean =>
    ground.every((l) => distToPolyline(cx, cy, l.points) >= need);
  // runs per row, then merge identical consecutive runs into rectangles
  const rects: { a: number; b: number; y0: number; y1: number }[] = [];
  let open: { a: number; b: number; y0: number; y1: number }[] = [];
  for (let r = 0; r <= ny; r++) {
    const runs: { a: number; b: number }[] = [];
    if (r < ny) {
      const cy = yTop + (r + 0.5) * GATE_CELL;
      let start = -1;
      for (let c = 0; c <= nx; c++) {
        const ok = c < nx && free(x0 + (c + 0.5) * GATE_CELL, cy);
        if (ok && start < 0) start = c;
        if (!ok && start >= 0) {
          runs.push({ a: x0 + start * GATE_CELL, b: x0 + c * GATE_CELL });
          start = -1;
        }
      }
    }
    const next: typeof open = [];
    for (const run of runs) {
      const hit = open.find((o) => o.a === run.a && o.b === run.b);
      if (hit) {
        hit.y1 = yTop + (r + 1) * GATE_CELL;
        next.push(hit);
        open = open.filter((o) => o !== hit);
      } else next.push({ ...run, y0: yTop + r * GATE_CELL, y1: yTop + (r + 1) * GATE_CELL });
    }
    rects.push(...open);
    open = next;
  }
  return rects
    .filter((q) => q.b - q.a >= 4 && q.y1 - q.y0 >= 4)
    .map((q) => [
      [q.a, q.y0],
      [q.b, q.y0],
      [q.b, q.y1],
      [q.a, q.y1],
    ]);
}

const samePoly = (p: readonly Pt[], q: readonly Pt[]): boolean =>
  p.length === q.length && p.every((v, i) => v[0] === q[i]![0] && v[1] === q[i]![1]);

/** Splits the generated gate polygons off `blocked` (exact match, so decorative ones stay). */
export function splitGate(
  id: string,
  size: { w: number; h: number },
  lanes: readonly LaneJson[],
  blocked: Pt[][],
): { rest: Pt[][]; gate: Pt[][] } {
  const expected = gateBlocked(id, size, lanes);
  const isGate = (p: Pt[]): boolean => expected.some((g) => samePoly(g, p));
  return { rest: blocked.filter((p) => !isGate(p)), gate: blocked.filter(isGate) };
}

/** Emits the gate keep-out polygons as invisible markup so the sync tests can see them. */
export function drawGateKeepOut(o: string[], gate: readonly (readonly Pt[])[] | undefined): void {
  for (const poly of gate ?? [])
    o.push(`<polygon points="${pts(poly)}" fill="none" stroke="none"/>`);
}
