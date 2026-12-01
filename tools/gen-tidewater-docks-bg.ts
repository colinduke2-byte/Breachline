/**
 * Generates assets/svg/maps/bg-tidewater-docks.svg (1280x900) from src/data/maps/tidewater-docks.json.
 * Run: `node tools/gen-tidewater-docks-bg.ts`. Deterministic (seeded PRNG).
 * A sunny alien harbour. The single boardwalk zig-zags around the piers. blocked[0..4] are water
 * (two slips, two bay halves, the north-east harbour), blocked[5] is a cargo crane base and
 * blocked[6..] are container stacks. The pad zones are floating pontoons (Drone Bay only).
 * Wave 7 (P7-45): STYLE-v2 repaint. Layered sand and wet-sand tide lines, raised paving aprons,
 * concrete quay walls with recessed water, moored boats, 3D container stacks and gantry crane,
 * clustered cargo props, glowing cargo hatch and lit harbour-core apron. Geometry is unchanged.
 */
import {
  ao,
  bbox,
  centroid,
  distToPolyline,
  distToSeg,
  drawExitGate,
  drawGateKeepOut,
  drawLane,
  exitKeepOut,
  f,
  FX_DEFS,
  grade,
  groundLanes,
  laneEdge,
  loadMap,
  loadPalette,
  makeRnd,
  pts,
  scaled,
  softPolyShadow,
  svgOpen,
  writeSvg,
} from './gen-common-bg.ts';
import type { Pt } from './gen-common-bg.ts';

const map = loadMap('tidewater-docks');
const pal = loadPalette();
const OUT = pal.outline;
const { w: W, h: H } = map.size;
const WATER_COUNT = 5;
const CRANE_IDX = 5;
const C = {
  ground: '#dcc48f',
  groundLight: '#ecd9a6',
  groundDark: '#c5a974',
  wet: '#b49668',
  wetDark: '#9a7f58',
  path: '#a8774a',
  pathLight: '#c79763',
  pathBorder: '#4a3020',
  plank: '#7c5434',
  water: '#2fa6d6',
  waterMid: '#59c3ea',
  waterLight: '#a6e6fb',
  waterDeep: '#1b7fb0',
  waterShade: '#14577e',
  foam: '#f4fdff',
  pier: '#8a6038',
  hull: '#6c7a8c',
  crane: '#ff9a3c',
  craneDark: '#c4651a',
  craneShade: '#8c4a2c',
  steel: '#8895a8',
  steelLight: '#b4bfd0',
  concrete: '#c9c3b2',
  concreteLight: '#e0dbca',
  concreteSide: '#8c8a8f',
  slab: '#b9b095',
  slabSide: '#7d7667',
  grass: '#3f9d8a',
  grassLight: '#79cdb0',
  containers: ['#e0524f', '#3f8fd8', '#f2b632', '#4fb98a'],
  containerShade: ['#9d3a4f', '#2c5f9e', '#b07d27', '#33806f'],
  containerLight: ['#f08a84', '#7fb8ee', '#fbd873', '#8ad6b4'],
  lamp: '#fff3b0',
};
const lanes = groundLanes(map);
const lane = lanes[0]!;
const spawn = lane.points[0]!;
const exit = lane.points[lane.points.length - 1]!;
const rnd = makeRnd(20261130);

/** Correct even-odd point-in-polygon (the common helper sets true instead of toggling). */
function inPolyOK(px: number, py: number, poly: readonly Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!;
    const [xj, yj] = poly[j]!;
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// ---- water shapes: blocked polygons plus the open channels around the two pontoons ----------------
interface Shape {
  poly: Pt[];
  rx?: number; // rounded rectangle channel when set
}
const rectPoly = (x0: number, y0: number, x1: number, y1: number): Pt[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
const water: Shape[] = map.blocked.slice(0, WATER_COUNT).map((poly) => ({ poly }));
for (const poly of map.padZones ?? []) {
  const b = bbox(poly);
  const [cx, cy] = centroid(poly);
  const rx = (b.x1 - b.x0) / 2 + 22;
  const ry = (b.y1 - b.y0) / 2 + 22;
  water.push({ poly: rectPoly(cx - rx, cy - ry, cx + rx, cy + ry), rx: 22 });
}
const inWater = (x: number, y: number, r: number): boolean =>
  water.some(
    (s) =>
      inPolyOK(x, y, s.poly) ||
      [[r, 0], [-r, 0], [0, r], [0, -r]].some(([dx, dy]) => inPolyOK(x + dx!, y + dy!, s.poly)),
  );
/** Distance from a point to a polygon (0 inside), using the correct point-in-polygon. */
function distPoly(px: number, py: number, poly: readonly Pt[]): number {
  if (inPolyOK(px, py, poly)) return 0;
  let d = Infinity;
  for (let i = 0; i < poly.length; i++)
    d = Math.min(d, distToSeg(px, py, poly[i]!, poly[(i + 1) % poly.length]!));
  return d;
}
const keepOut = exitKeepOut(W, [exit[1]]);
/** True when a decoration of radius r at (x,y) clears the boardwalk, blockers, pads, water and gate. */
const clearBase = (x: number, y: number, r: number): boolean => {
  const border = 2 * (lane.halfWidth ?? 0) + 16;
  if (distToPolyline(x, y, lane.points) < border / 2 + r + 6) return false;
  if (x < 100 && Math.abs(y - spawn[1]) < 110) return false;
  if (keepOut(x, y, 0) || (x > W - 235 && y > 515 && y < 765)) return false;
  if (inWater(x, y, r + 14)) return false;
  if ((map.padZones ?? []).some((p) => distPoly(x, y, p) <= r + 6)) return false;
  return map.blocked.every((p) => distPoly(x, y, p) > r + 6);
};
// raised paving aprons (low plateaus): under the crane, the east stack, the west stack, the gate
const aprons = [
  { x0: 160, y0: 276, x1: 330, y1: 404 },
  { x0: 1092, y0: 258, x1: 1228, y1: 372 },
  { x0: 648, y0: 332, x1: 792, y1: 462 },
  { x0: 166, y0: 448, x1: 324, y1: 566 }, // west cargo plaza
  { x0: 654, y0: 150, x1: 800, y1: 252 }, // north cargo plaza
];
const inApron = (x: number, y: number, r: number): boolean =>
  aprons.some((a) => x > a.x0 - r && x < a.x1 + r && y > a.y0 - r && y < a.y1 + r);
const clear = (x: number, y: number, r: number): boolean => clearBase(x, y, r) && !inApron(x, y, r);

const o: string[] = [svgOpen(map)];
o.push(`<defs>
  ${FX_DEFS}
  <filter id="soft2" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="5"/></filter>
  <radialGradient id="sun" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#fff6c8" stop-opacity="0.55"/><stop offset="1" stop-color="#fff6c8" stop-opacity="0"/></radialGradient>
  <radialGradient id="hatchGlow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ffb347" stop-opacity="0.7"/><stop offset="0.5" stop-color="#ff8a3d" stop-opacity="0.28"/><stop offset="1" stop-color="#ff8a3d" stop-opacity="0"/></radialGradient>
  <radialGradient id="coreGlow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#8fe9ff" stop-opacity="0.55"/><stop offset="1" stop-color="#8fe9ff" stop-opacity="0"/></radialGradient>
  <linearGradient id="hatchIn" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ff9a3c"/><stop offset="0.45" stop-color="#7a2f2a"/><stop offset="1" stop-color="#1a1220"/></linearGradient>
  ${water
    .map((s, i) => `<clipPath id="wc${i}">${shapeEl(s, 0, '')}</clipPath>`)
    .join('\n  ')}
</defs>`);

/** SVG element for a water shape grown by `g` px (stroke trick keeps round joins). */
function shapeEl(s: Shape, g: number, attrs: string): string {
  const str = g > 0 ? ` stroke-width="${f(g * 2)}" stroke-linejoin="round"` : '';
  if (s.rx !== undefined) {
    const b = bbox(s.poly);
    return `<rect x="${f(b.x0)}" y="${f(b.y0)}" width="${f(b.x1 - b.x0)}" height="${f(b.y1 - b.y0)}" rx="${s.rx}" ${attrs}${str}/>`;
  }
  return `<polygon points="${pts(s.poly)}" ${attrs}${str}/>`;
}
const blobD = (cx: number, cy: number, rx: number, ry: number): string => {
  const n = 9;
  const p: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = 0.78 + rnd() * 0.4;
    p.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
  }
  const m = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  let d = `M${f(m(p[n - 1]!, p[0]!)[0])} ${f(m(p[n - 1]!, p[0]!)[1])}`;
  for (let i = 0; i < n; i++) {
    const q = m(p[i]!, p[(i + 1) % n]!);
    d += ` Q${f(p[i]![0])} ${f(p[i]![1])} ${f(q[0])} ${f(q[1])}`;
  }
  return d + 'Z';
};

// ---- ground: sand, big soft patches in 3 tones ----------------------------------------------------
o.push(`<rect width="${W}" height="${H}" fill="${C.ground}"/>`);
o.push('<g filter="url(#soft2)">');
for (let i = 0; i < 34; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  const rx = 70 + rnd() * 120;
  const ry = 40 + rnd() * 70;
  const col = i % 3 === 0 ? C.groundDark : i % 3 === 1 ? C.groundLight : C.wet;
  o.push(`<path d="${blobD(x, y, rx, ry)}" fill="${col}" opacity="${f(0.5 + rnd() * 0.3)}"/>`);
}
o.push('</g>');
// wet sand tide line hugging every water body
o.push('<g filter="url(#soft2)">');
for (const s of water) {
  o.push(shapeEl(s, 34, `fill="${C.wet}" stroke="${C.wet}" opacity="0.5"`));
  o.push(shapeEl(s, 18, `fill="${C.wetDark}" stroke="${C.wetDark}" opacity="0.4"`));
}
o.push('</g>');
// ripples in the sand
for (let i = 0; i < 40; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  if (!clear(x, y, 30)) continue;
  o.push(
    `<path d="M${f(x - 28)} ${f(y)} q14 -7 28 0 t28 0" fill="none" stroke="${C.groundDark}" stroke-width="3" stroke-linecap="round" opacity="0.5"/>`,
  );
}
// pebbles and shells
for (let i = 0; i < 90; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  if (!clear(x, y, 6)) continue;
  const shell = rnd() > 0.55;
  o.push(
    `<circle cx="${f(x)}" cy="${f(y)}" r="${f(3 + rnd() * 2.5)}" fill="${shell ? C.foam : C.groundDark}" stroke="${OUT}" stroke-width="2" opacity="0.9"/>`,
  );
}

// ---- raised paving aprons: shadowed side, lit top, seams, hazard edge ------------------------------
function apron(a: { x0: number; y0: number; x1: number; y1: number }): void {
  const w = a.x1 - a.x0;
  const h = a.y1 - a.y0;
  o.push(
    `<rect x="${a.x0 + 8}" y="${a.y0 + 14}" width="${w}" height="${h}" rx="12" fill="#0b1226" opacity="0.3" filter="url(#soft2)"/>`,
  );
  o.push(
    `<rect x="${a.x0 + 4}" y="${a.y0 + 8}" width="${w}" height="${h}" rx="12" fill="${C.slabSide}" stroke="${OUT}" stroke-width="3"/>`,
  );
  o.push(
    `<rect x="${a.x0}" y="${a.y0}" width="${w}" height="${h}" rx="12" fill="${C.slab}" stroke="${OUT}" stroke-width="3"/>`,
  );
  o.push(
    `<path d="M${a.x0 + 10} ${a.y0 + 4} H${a.x1 - 10} M${a.x0 + 4} ${a.y0 + 10} V${a.y1 - 10}" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity="0.55"/>`,
  );
  let seams = '';
  for (let x = a.x0 + 34; x < a.x1 - 10; x += 34) seams += `M${x} ${a.y0 + 6} V${a.y1 - 6} `;
  for (let y = a.y0 + 34; y < a.y1 - 10; y += 34) seams += `M${a.x0 + 6} ${y} H${a.x1 - 6} `;
  o.push(`<path d="${seams}" stroke="${C.slabSide}" stroke-width="2" opacity="0.5"/>`);
  o.push(
    `<rect x="${a.x0 + 8}" y="${a.y0 + 8}" width="${w - 16}" height="${h - 16}" rx="8" fill="none" stroke="#f2c53a" stroke-width="3" stroke-dasharray="14 10" opacity="0.7"/>`,
  );
}
for (const a of aprons) apron(a);
// harbour-core apron: a long lit plate under the exit gate (drawn on the same plateau language)
{
  const a = { x0: 1040, y0: 520, x1: 1262, y1: 760 };
  apron(a);
}

// ---- water: quay walls, recessed water, depth, glints, pilings -------------------------------------
for (const s of water) softPolyShadow(o, s.poly);
// wall side faces (shadow), then wall tops (lit), merged across overlapping shapes
for (const s of water) {
  o.push(`<g transform="translate(5 8)">${shapeEl(s, 7, `fill="${C.concreteSide}" stroke="${OUT}"`)}</g>`);
}
for (const s of water) o.push(shapeEl(s, 10, `fill="${OUT}" stroke="${OUT}"`));
for (const s of water) o.push(shapeEl(s, 7, `fill="${C.concrete}" stroke="${C.concrete}"`));
for (const s of water) {
  o.push(
    `<g transform="translate(-1.5 -1.5)">${shapeEl(s, 6, `fill="none" stroke="${C.concreteLight}" opacity="0.9"`)}</g>`,
  );
  o.push(`<g transform="translate(2 3)">${shapeEl(s, 1.5, `fill="none" stroke="${C.concreteSide}" opacity="0.8"`)}</g>`);
}
water.forEach((s, i) => {
  o.push(shapeEl(s, 0, `fill="${C.water}"`));
  o.push(`<g clip-path="url(#wc${i})">`);
  // shallows near the walls, a deep centre, the wall's shadow on the top-left inside edge
  o.push(shapeEl(s, 22, `fill="none" stroke="${C.waterMid}" opacity="0.6"`));
  o.push(shapeEl(s, 6, `fill="none" stroke="${C.waterLight}" opacity="0.5"`));
  o.push(
    `<g transform="translate(6 9)">${shapeEl(s, 12, `fill="none" stroke="${C.waterShade}" opacity="0.55"`)}</g>`,
  );
  const b = bbox(s.poly);
  const [cx, cy] = centroid(s.poly);
  if (s.rx === undefined) {
    o.push(
      `<ellipse cx="${f(cx + 6)}" cy="${f(cy + 10)}" rx="${f((b.x1 - b.x0) * 0.26)}" ry="${f((b.y1 - b.y0) * 0.26)}" fill="${C.waterDeep}" opacity="0.38"/>`,
    );
  }
  // ripples and sun glints
  const n = Math.max(4, Math.round(((b.x1 - b.x0) * (b.y1 - b.y0)) / 9000));
  for (let k = 0; k < n; k++) {
    const px = b.x0 + (b.x1 - b.x0) * (0.12 + ((k * 0.37 + i * 0.21) % 0.76));
    const py = b.y0 + (b.y1 - b.y0) * (0.12 + ((k * 0.29 + i * 0.13) % 0.76));
    o.push(
      `<path d="M${f(px - 18)} ${f(py)} q9 -7 18 0 t18 0" fill="none" stroke="${C.waterLight}" stroke-width="3" stroke-linecap="round" opacity="0.85"/>`,
    );
    if (k % 2 === 0)
      o.push(
        `<path d="M${f(px + 6)} ${f(py + 12)} l5 -5 l5 5 l-5 5z" fill="${C.foam}" opacity="0.9"/>`,
      );
  }
  o.push('</g>');
});
// pilings along the wall tops
for (const s of water.slice(0, WATER_COUNT)) {
  const p = s.poly;
  for (let k = 0; k < p.length; k++) {
    const a = p[k]!;
    const b2 = p[(k + 1) % p.length]!;
    const len = Math.hypot(b2[0] - a[0], b2[1] - a[1]);
    const cnt = Math.max(1, Math.round(len / 56));
    for (let q = 0; q <= cnt; q++) {
      const t = q / cnt;
      const x = a[0] + (b2[0] - a[0]) * t;
      const y = a[1] + (b2[1] - a[1]) * t;
      if (x > W - 12 || y > H - 12 || y < 14 || x < 12) continue;
      o.push(
        `<circle cx="${f(x + 2)}" cy="${f(y + 3)}" r="6.5" fill="#0b1226" opacity="0.3"/><circle cx="${f(x)}" cy="${f(y)}" r="6" fill="${C.pier}" stroke="${OUT}" stroke-width="2.5"/><circle cx="${f(x - 1.5)}" cy="${f(y - 1.5)}" r="2.2" fill="${C.pathLight}"/>`,
      );
    }
  }
}

// ---- boats and buoys moored in the water (decor only, inside water polygons) ------------------------
function skiff(x: number, y: number, len: number, wid: number, vertical: boolean, hullCol: string, shadeCol: string, cabinCol: string): void {
  const hl = len / 2;
  const hw = wid / 2;
  const hull = `M${hl} 0 Q${hl * 0.5} ${-hw} ${-hl} ${-hw * 0.85} L${-hl} ${hw * 0.85} Q${hl * 0.5} ${hw} ${hl} 0Z`;
  const tr = vertical ? `translate(${f(x)} ${f(y)}) rotate(-90)` : `translate(${f(x)} ${f(y)})`;
  o.push(`<g transform="translate(${f(x + 5)} ${f(y + 8)})${vertical ? ' rotate(-90)' : ''}" opacity="0.32"><path d="${hull}" fill="#0b1226" filter="url(#soft2)"/></g>`);
  o.push(`<g transform="${tr}">`);
  o.push(`<path d="${hull}" fill="${hullCol}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`);
  o.push(`<path d="M${hl * 0.9} 0 Q${hl * 0.5} ${hw * 0.9} ${-hl + 2} ${hw * 0.78} L${-hl + 2} ${hw * 0.1} Q${hl * 0.4} ${hw * 0.1} ${hl * 0.9} 0Z" fill="${shadeCol}" opacity="0.7"/>`);
  o.push(`<path d="M${hl * 0.7} 0 Q${hl * 0.4} ${-hw * 0.6} ${-hl + 6} ${-hw * 0.55} L${-hl + 6} ${hw * 0.55} Q${hl * 0.4} ${hw * 0.6} ${hl * 0.7} 0Z" fill="#d9c08a" stroke="${OUT}" stroke-width="2"/>`);
  o.push(`<rect x="${f(-hl * 0.55)}" y="${f(-hw * 0.42)}" width="${f(hl * 0.7)}" height="${f(hw * 0.84)}" rx="3" fill="${cabinCol}" stroke="${OUT}" stroke-width="3"/>`);
  o.push(`<rect x="${f(-hl * 0.5)}" y="${f(-hw * 0.34)}" width="${f(hl * 0.6)}" height="${f(hw * 0.16)}" rx="2" fill="#fff" opacity="0.5"/>`);
  o.push(`<g id="glow"><circle cx="${f(hl * 0.55)}" cy="0" r="4.5" fill="#ffd54a" stroke="${OUT}" stroke-width="2"/><circle cx="${f(hl * 0.55 - 1)}" cy="-1" r="1.5" fill="#fff"/></g>`);
  o.push('</g>');
}
function buoy(x: number, y: number): void {
  o.push(`<ellipse cx="${f(x + 3)}" cy="${f(y + 6)}" rx="9" ry="5" fill="#0b1226" opacity="0.28"/>`);
  o.push(`<circle cx="${f(x)}" cy="${f(y)}" r="9" fill="#fff" stroke="${OUT}" stroke-width="3"/>`);
  o.push(`<path d="M${f(x - 8)} ${f(y - 3)} H${f(x + 8)} M${f(x - 8)} ${f(y + 3)} H${f(x + 8)}" stroke="#e0524f" stroke-width="3.5"/>`);
  o.push(`<circle cx="${f(x - 3)}" cy="${f(y - 4)}" r="2.5" fill="#fff" opacity="0.9"/>`);
  o.push(`<g id="glow"><circle cx="${f(x)}" cy="${f(y - 11)}" r="3.5" fill="#ff6a5a" stroke="${OUT}" stroke-width="2"/></g>`);
}
skiff(478, 244, 78, 30, true, '#e0524f', '#9d3a4f', '#f4f4f0');
skiff(476, 540, 130, 44, true, '#3f8fd8', '#2c5f9e', '#f2b632');
skiff(500, 852, 120, 40, false, '#4fb98a', '#33806f', '#f4f4f0');
skiff(842, 836, 62, 26, false, '#f2b632', '#b07d27', '#e0524f');
skiff(1010, 846, 250, 72, false, '#6c7a8c', '#4a5668', '#e0524f');
skiff(1122, 112, 112, 38, false, '#e0524f', '#9d3a4f', '#f4f4f0');
for (const [x, y] of [[440, 215], [520, 280], [525, 620], [425, 420], [655, 835], [740, 850], [980, 800], [1200, 100], [1230, 160], [1000, 120]] as const)
  if (inWater(x, y, 10)) buoy(x, y);

// ---- the boardwalk ---------------------------------------------------------------------------------
{
  const d = lane.points.map(([x, y], i) => `${i ? 'L' : 'M'}${f(x)} ${f(y)}`).join(' ');
  const hw = lane.halfWidth ?? 22;
  o.push(
    `<path d="${d}" fill="none" stroke="#0b1226" stroke-width="${2 * hw + 26}" stroke-linejoin="round" opacity="0.25" transform="translate(5 9)" filter="url(#soft2)"/>`,
  );
}
drawLane(o, lane, {
  border: C.pathBorder,
  surface: C.path,
  light: C.pathLight,
  detail: C.pathBorder,
});
laneEdge(o, lane, rnd, {
  kind: 'curb',
  stone: C.pier,
  stoneLight: C.pathLight,
  outline: OUT,
  rut: C.plank,
  accent: C.crane,
});
// plank seams across the boardwalk, with alternating tint
for (let i = 0; i + 1 < lane.points.length; i++) {
  const a = lane.points[i]!;
  const b = lane.points[i + 1]!;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const ux = (b[0] - a[0]) / len;
  const uy = (b[1] - a[1]) / len;
  const hw = (lane.halfWidth ?? 22) - 2;
  let n = 0;
  for (let s = 14; s < len - 8; s += 22, n++) {
    const x = a[0] + ux * s;
    const y = a[1] + uy * s;
    o.push(
      `<path d="M${f(x - uy * hw)} ${f(y + ux * hw)} L${f(x + uy * hw)} ${f(y - ux * hw)}" stroke="${C.pathBorder}" stroke-width="2" opacity="0.32"/>`,
    );
    if (n % 3 === 1)
      o.push(
        `<path d="M${f(x - uy * hw * 0.8 + ux * 5)} ${f(y + ux * hw * 0.8 + uy * 5)} L${f(x + uy * hw * 0.8 + ux * 5)} ${f(y - ux * hw * 0.8 + uy * 5)}" stroke="#e0b57e" stroke-width="5" opacity="0.28"/>`,
      );
  }
}

// ---- props, clustered ------------------------------------------------------------------------------
function crate(x: number, y: number, s = 1): void {
  const w = 22 * s;
  ao(o, x, y + w / 2, 10 * s, 0.9);
  o.push(`<rect x="${f(x - w / 2 + 3)}" y="${f(y - w / 2 + 4)}" width="${f(w)}" height="${f(w)}" rx="3" fill="#6a4a30" stroke="${OUT}" stroke-width="3"/>`);
  o.push(`<rect x="${f(x - w / 2)}" y="${f(y - w / 2)}" width="${f(w)}" height="${f(w)}" rx="3" fill="#c28a52" stroke="${OUT}" stroke-width="3"/>`);
  o.push(`<path d="M${f(x - w / 2 + 3)} ${f(y - w / 2 + 3)} L${f(x + w / 2 - 3)} ${f(y + w / 2 - 3)} M${f(x + w / 2 - 3)} ${f(y - w / 2 + 3)} L${f(x - w / 2 + 3)} ${f(y + w / 2 - 3)}" stroke="#7c5434" stroke-width="3"/>`);
  o.push(`<path d="M${f(x - w / 2 + 3)} ${f(y - w / 2 + 2)} H${f(x + w / 2 - 3)}" stroke="#f0cf9a" stroke-width="3" stroke-linecap="round"/>`);
}
function barrel(x: number, y: number, col: string): void {
  ao(o, x, y + 6, 9, 0.9);
  o.push(`<ellipse cx="${f(x + 3)}" cy="${f(y + 4)}" rx="10" ry="12" fill="#0b1226" opacity="0.25"/>`);
  o.push(`<ellipse cx="${f(x)}" cy="${f(y)}" rx="10" ry="12" fill="${col}" stroke="${OUT}" stroke-width="3"/>`);
  o.push(`<ellipse cx="${f(x)}" cy="${f(y)}" rx="7" ry="9" fill="none" stroke="${OUT}" stroke-width="2" opacity="0.5"/>`);
  o.push(`<ellipse cx="${f(x - 3)}" cy="${f(y - 4)}" rx="3" ry="4" fill="#fff" opacity="0.45"/>`);
}
function bollard(x: number, y: number): void {
  ao(o, x, y + 4, 8, 0.9);
  o.push(`<circle cx="${f(x + 2)}" cy="${f(y + 3)}" r="8" fill="#0b1226" opacity="0.28"/>`);
  o.push(`<circle cx="${f(x)}" cy="${f(y)}" r="8" fill="#5c6a7c" stroke="${OUT}" stroke-width="3"/>`);
  o.push(`<circle cx="${f(x)}" cy="${f(y)}" r="4" fill="${C.steelLight}" stroke="${OUT}" stroke-width="2"/>`);
}
function rope(x: number, y: number): void {
  ao(o, x, y + 4, 10, 0.8);
  o.push(`<circle cx="${f(x)}" cy="${f(y)}" r="10" fill="none" stroke="${OUT}" stroke-width="9"/><circle cx="${f(x)}" cy="${f(y)}" r="10" fill="none" stroke="#e0c48a" stroke-width="5"/><circle cx="${f(x)}" cy="${f(y)}" r="10" fill="none" stroke="#fff" stroke-width="2" stroke-dasharray="6 10" opacity="0.6"/>`);
}
function tuft(x: number, y: number): void {
  o.push(`<ellipse cx="${f(x)}" cy="${f(y + 4)}" rx="12" ry="4" fill="#0b1226" opacity="0.14"/>`);
  for (const [dx, dy, c] of [[-7, -10, C.grass], [0, -15, C.grassLight], [7, -10, C.grass], [-3, -7, C.grassLight]] as const)
    o.push(`<path d="M${f(x + dx * 0.4)} ${f(y + 3)} Q${f(x + dx * 0.4)} ${f(y + dy * 0.5)} ${f(x + dx)} ${f(y + dy)}" fill="none" stroke="${OUT}" stroke-width="6" stroke-linecap="round"/><path d="M${f(x + dx * 0.4)} ${f(y + 3)} Q${f(x + dx * 0.4)} ${f(y + dy * 0.5)} ${f(x + dx)} ${f(y + dy)}" fill="none" stroke="${c}" stroke-width="3" stroke-linecap="round"/>`);
}
function net(x: number, y: number): void {
  const w = 34 + rnd() * 14;
  o.push(`<ellipse cx="${f(x + 3)}" cy="${f(y + 4)}" rx="${f(w / 2)}" ry="${f(w / 3)}" fill="#0b1226" opacity="0.2"/>`);
  o.push(`<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(w / 2)}" ry="${f(w / 3)}" fill="#7fb7a0" stroke="${OUT}" stroke-width="3"/>`);
  o.push(`<path d="M${f(x - w / 3)} ${f(y - 5)} L${f(x + w / 4)} ${f(y + 7)} M${f(x - w / 6)} ${f(y - 8)} L${f(x + w / 3)} ${f(y + 3)} M${f(x - w / 3)} ${f(y + 4)} L${f(x + w / 6)} ${f(y - 8)}" stroke="${OUT}" stroke-width="2" opacity="0.6"/>`);
  o.push(`<circle cx="${f(x - w / 3)}" cy="${f(y + 2)}" r="3.5" fill="#e0524f" stroke="${OUT}" stroke-width="2"/><circle cx="${f(x + w / 4)}" cy="${f(y - 3)}" r="3.5" fill="#f2b632" stroke="${OUT}" stroke-width="2"/>`);
}
function pallet(x: number, y: number): void {
  ao(o, x, y + 6, 14, 0.9);
  o.push(`<rect x="${f(x - 13)}" y="${f(y - 10)}" width="30" height="24" rx="3" fill="#6a4a30" stroke="${OUT}" stroke-width="3"/>`);
  o.push(`<rect x="${f(x - 16)}" y="${f(y - 13)}" width="30" height="24" rx="3" fill="#d6a56a" stroke="${OUT}" stroke-width="3"/>`);
  o.push(`<path d="M${f(x - 16)} ${f(y - 5)} H${f(x + 14)} M${f(x - 16)} ${f(y + 3)} H${f(x + 14)}" stroke="#8a5e34" stroke-width="2.5"/>`);
  o.push(`<rect x="${f(x - 10)}" y="${f(y - 20)}" width="18" height="12" rx="2" fill="#f4f4f0" stroke="${OUT}" stroke-width="3"/>`);
}
function cone(x: number, y: number): void {
  ao(o, x, y + 4, 7, 0.8);
  o.push(`<path d="M${f(x - 8)} ${f(y + 6)} L${f(x - 2)} ${f(y - 9)} H${f(x + 2)} L${f(x + 8)} ${f(y + 6)}Z" fill="#ff8a3d" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`);
  o.push(`<path d="M${f(x - 4.5)} ${f(y - 1)} H${f(x + 4.5)}" stroke="#fff" stroke-width="3"/>`);
}
function dinghy(x: number, y: number, col: string): void {
  o.push(`<ellipse cx="${f(x + 4)}" cy="${f(y + 8)}" rx="36" ry="13" fill="#0b1226" opacity="0.28" filter="url(#soft2)"/>`);
  const hull = `M${f(x + 38)} ${f(y)} Q${f(x + 18)} ${f(y - 18)} ${f(x - 36)} ${f(y - 15)} L${f(x - 36)} ${f(y + 15)} Q${f(x + 18)} ${f(y + 18)} ${f(x + 38)} ${f(y)}Z`;
  o.push(`<path d="${hull}" fill="${col}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`);
  o.push(`<path d="M${f(x + 32)} ${f(y + 1)} Q${f(x + 16)} ${f(y + 14)} ${f(x - 34)} ${f(y + 12)} L${f(x - 34)} ${f(y + 2)} Q${f(x + 14)} ${f(y + 3)} ${f(x + 32)} ${f(y + 1)}Z" fill="#000" opacity="0.2"/>`);
  o.push(`<path d="M${f(x + 28)} ${f(y)} Q${f(x + 14)} ${f(y - 11)} ${f(x - 30)} ${f(y - 10)} L${f(x - 30)} ${f(y + 10)} Q${f(x + 14)} ${f(y + 11)} ${f(x + 28)} ${f(y)}Z" fill="#d9c08a" stroke="${OUT}" stroke-width="2.5"/>`);
  o.push(`<path d="M${f(x - 12)} ${f(y - 10)} V${f(y + 10)} M${f(x + 6)} ${f(y - 10)} V${f(y + 10)}" stroke="#8a5e34" stroke-width="3.5"/>`);
}
function forklift(x: number, y: number): void {
  ao(o, x, y + 10, 18, 1);
  o.push(`<rect x="${f(x - 14)}" y="${f(y - 11)}" width="30" height="24" rx="4" fill="#0b1226" opacity="0.28"/>`);
  o.push(`<rect x="${f(x - 17)}" y="${f(y - 14)}" width="30" height="24" rx="4" fill="#f2b632" stroke="${OUT}" stroke-width="3"/>`);
  o.push(`<rect x="${f(x - 17)}" y="${f(y + 3)}" width="30" height="7" rx="3" fill="#b07d27" opacity="0.7"/>`);
  o.push(`<rect x="${f(x - 9)}" y="${f(y - 9)}" width="14" height="14" rx="3" fill="#5ea8ff" stroke="${OUT}" stroke-width="2.5"/>`);
  o.push(`<path d="M${f(x + 13)} ${f(y - 10)} H${f(x + 31)} M${f(x + 13)} ${f(y + 5)} H${f(x + 31)}" stroke="${OUT}" stroke-width="6" stroke-linecap="round"/><path d="M${f(x + 13)} ${f(y - 10)} H${f(x + 31)} M${f(x + 13)} ${f(y + 5)} H${f(x + 31)}" stroke="${C.steelLight}" stroke-width="3" stroke-linecap="round"/>`);
}
const kinds = ['crate', 'barrel', 'rope', 'bollard', 'tuft', 'pallet', 'cone', 'tuft', 'crate', 'barrel'] as const;
let propCount = 0;
function cluster(cx: number, cy: number, r: number, n: number, only?: readonly string[]): void {
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2;
    const d = Math.sqrt(rnd()) * r;
    const x = cx + Math.cos(a) * d;
    const y = cy + Math.sin(a) * d * 0.85;
    const k = (only ? only[Math.floor(rnd() * only.length)] : kinds[Math.floor(rnd() * kinds.length)])!;
    const rad = k === 'pallet' ? 20 : k === 'net' ? 24 : 14;
    if (!clear(x, y, rad)) continue;
    propCount++;
    if (k === 'crate') crate(x, y, 0.9 + rnd() * 0.4);
    else if (k === 'barrel') barrel(x, y, C.containers[Math.floor(rnd() * 4)]!);
    else if (k === 'rope') rope(x, y);
    else if (k === 'bollard') bollard(x, y);
    else if (k === 'tuft') tuft(x, y);
    else if (k === 'net') net(x, y);
    else if (k === 'pallet') pallet(x, y);
    else cone(x, y);
  }
}
// hero set pieces
for (const [x, y, c] of [[250, 520, '#e0524f'], [210, 770, '#3f8fd8'], [1180, 470, '#f2b632']] as const)
  if (clear(x, y, 42)) dinghy(x, y, c);
if (clear(752, 610, 36)) forklift(752, 610);
// piles on the two raised plazas (drawn on top of the slabs, so they bypass `clear`)
for (const [x, y] of [[200, 480], [226, 482], [213, 458], [292, 530], [264, 534]] as const) crate(x, y, 1.05);
barrel(284, 480, C.containers[0]!);
barrel(300, 488, C.containers[2]!);
barrel(250, 534, C.containers[3]!);
pallet(210, 530);
cone(312, 548);
forklift(716, 214);
pallet(780, 200);
for (const [x, y] of [[682, 176], [706, 172], [694, 196]] as const) crate(x, y, 1.0);
barrel(762, 176, C.containers[1]!);
barrel(776, 228, C.containers[0]!);
cone(670, 238);
// grass and rock tufts hug the sand away from the walls
for (const [cx, cy, r, n] of [
  [250, 200, 70, 11], [300, 160, 40, 6], [250, 620, 70, 10], [190, 650, 50, 8],
  [270, 690, 50, 5], [720, 190, 70, 9], [770, 270, 50, 5], [690, 520, 60, 7], [750, 560, 60, 7],
  [700, 690, 60, 7], [905, 130, 50, 6], [915, 240, 50, 6], [905, 520, 40, 5], [905, 660, 40, 5],
  [1040, 470, 50, 6], [1150, 200, 60, 7], [1240, 420, 40, 5], [1130, 500, 50, 5],
  [90, 330, 60, 7], [60, 540, 60, 7], [90, 680, 50, 6], [250, 830, 70, 8], [110, 830, 60, 7],
  [330, 810, 40, 5], [700, 760, 50, 5], [670, 120, 50, 5], [1030, 360, 40, 5], [1010, 250, 50, 5],
] as const)
  cluster(cx, cy, r, n);
// edge reeds and tufts scattered to avoid any empty patch
for (let i = 0; i < 46; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  if (clear(x, y, 14)) {
    tuft(x, y);
    propCount++;
  }
}
for (let i = 0; i < 22; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  if (clear(x, y, 14)) {
    if (i % 3 === 0) crate(x, y);
    else if (i % 3 === 1) bollard(x, y);
    else barrel(x, y, C.containers[i % 4]!);
    propCount++;
  }
}

// lamp posts along the boardwalk, outside the border
for (let i = 0; i + 1 < lane.points.length; i++) {
  const a = lane.points[i]!;
  const b = lane.points[i + 1]!;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const nx = -(b[1] - a[1]) / len;
  const ny = (b[0] - a[0]) / len;
  for (let s = 140; s < len - 70; s += 280) {
    const x = a[0] + ((b[0] - a[0]) * s) / len + nx * 38;
    const y = a[1] + ((b[1] - a[1]) * s) / len + ny * 38;
    if (!clear(x, y, 8)) continue;
    ao(o, x, y, 8, 0.9);
    o.push(`<circle cx="${f(x)}" cy="${f(y - 10)}" r="34" fill="url(#sun)"/>`);
    o.push(
      `<rect x="${f(x - 2.5)}" y="${f(y - 12)}" width="5" height="16" rx="2" fill="${C.steel}" stroke="${OUT}" stroke-width="2"/>`,
    );
    o.push(`<g id="glow"><circle cx="${f(x)}" cy="${f(y - 14)}" r="6.5" fill="${C.lamp}" stroke="${OUT}" stroke-width="3"/><circle cx="${f(x - 1.5)}" cy="${f(y - 15.5)}" r="2" fill="#fff"/></g>`);
  }
}

// ---- cargo crane base (blocked[5]) and container stacks (rest): raised, lit tops --------------------
map.blocked.slice(WATER_COUNT).forEach((poly, n) => {
  const idx = n + WATER_COUNT;
  const b = bbox(poly);
  const [cx] = centroid(poly);
  softPolyShadow(o, poly);
  if (idx === CRANE_IDX) {
    // plinth: shadowed side face, lit concrete top, hazard band
    o.push(`<polygon points="${pts(scaled(poly, 1, 0, 0))}" fill="${C.craneShade}" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`);
    o.push(`<polygon points="${pts(scaled(poly, 1, -4, -8))}" fill="${C.craneDark}" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`);
    o.push(`<polygon points="${pts(scaled(poly, 0.8, -4, -8))}" fill="${C.crane}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`);
    o.push(`<polygon points="${pts(scaled(poly, 0.8, -4, -8))}" fill="none" stroke="#f2c53a" stroke-width="3" stroke-dasharray="9 7" transform="translate(0 0)" opacity="0.9"/>`);
    o.push(`<path d="M${f(b.x0 + 8)} ${f(b.y0 + 2)} H${f(b.x1 - 14)}" stroke="#ffd29a" stroke-width="3" stroke-linecap="round"/>`);
    const topY = b.y0 - 34;
    const legL = b.x0 + 6;
    const legR = b.x1 - 14;
    // shadow of the gantry on the apron
    o.push(`<path d="M${f(legL + 12)} ${f(b.y1 + 4)} L${f(cx + 14)} ${f(topY + 30)} L${f(legR + 12)} ${f(b.y1 + 4)}" fill="none" stroke="#0b1226" stroke-width="10" stroke-linejoin="round" opacity="0.2"/>`);
    o.push(`<path d="M${f(legL)} ${f(b.y1 - 8)} L${f(cx - 4)} ${f(topY)} L${f(legR)} ${f(b.y1 - 8)}" fill="none" stroke="${OUT}" stroke-width="11" stroke-linejoin="round"/>`);
    o.push(`<path d="M${f(legL)} ${f(b.y1 - 8)} L${f(cx - 4)} ${f(topY)} L${f(legR)} ${f(b.y1 - 8)}" fill="none" stroke="${C.crane}" stroke-width="5" stroke-linejoin="round"/>`);
    o.push(`<path d="M${f(legL + 14)} ${f(b.y1 - 24)} H${f(legR - 14)}" stroke="${OUT}" stroke-width="9"/><path d="M${f(legL + 14)} ${f(b.y1 - 24)} H${f(legR - 14)}" stroke="${C.craneDark}" stroke-width="4"/>`);
    // boom with cab
    o.push(`<path d="M${f(cx - 72)} ${f(topY)} H${f(cx + 72)}" stroke="${OUT}" stroke-width="13" stroke-linecap="round"/>`);
    o.push(`<path d="M${f(cx - 72)} ${f(topY)} H${f(cx + 72)}" stroke="${C.crane}" stroke-width="7" stroke-linecap="round"/>`);
    o.push(`<path d="M${f(cx - 68)} ${f(topY - 2)} H${f(cx + 66)}" stroke="#ffd29a" stroke-width="2.5" stroke-linecap="round"/>`);
    o.push(`<rect x="${f(cx - 26)}" y="${f(topY - 22)}" width="30" height="24" rx="5" fill="${C.crane}" stroke="${OUT}" stroke-width="4"/>`);
    o.push(`<rect x="${f(cx - 26)}" y="${f(topY - 8)}" width="30" height="10" rx="4" fill="${C.craneDark}" opacity="0.75"/>`);
    o.push(`<g id="glow"><rect x="${f(cx - 20)}" y="${f(topY - 17)}" width="14" height="9" rx="2" fill="#fff3b0" stroke="${OUT}" stroke-width="2.5"/><circle cx="${f(cx - 15)}" cy="${f(topY - 14)}" r="1.8" fill="#fff"/></g>`);
    // hook cable with a hanging container
    const hx = cx + 52;
    o.push(`<path d="M${f(hx)} ${f(topY)} V${f(b.y0 + 2)}" stroke="${OUT}" stroke-width="3"/>`);
    o.push(`<rect x="${f(hx - 18 + 4)}" y="${f(b.y0 + 4 + 6)}" width="36" height="20" rx="3" fill="#0b1226" opacity="0.25"/>`);
    o.push(`<rect x="${f(hx - 18)}" y="${f(b.y0 + 2)}" width="36" height="20" rx="3" fill="${C.containers[1]}" stroke="${OUT}" stroke-width="3.5"/>`);
    o.push(`<path d="M${f(hx - 9)} ${f(b.y0 + 6)} V${f(b.y0 + 18)} M${f(hx)} ${f(b.y0 + 6)} V${f(b.y0 + 18)} M${f(hx + 9)} ${f(b.y0 + 6)} V${f(b.y0 + 18)}" stroke="${OUT}" stroke-width="2" opacity="0.45"/>`);
    o.push(`<path d="M${f(hx - 14)} ${f(b.y0 + 4.5)} H${f(hx + 14)}" stroke="${C.containerLight[1]}" stroke-width="2.5" stroke-linecap="round"/>`);
    o.push(`<circle cx="${f(cx - 4)}" cy="${f(topY)}" r="7" fill="${C.steelLight}" stroke="${OUT}" stroke-width="3.5"/>`);
    return;
  }
  // container stack: pallet plate, then four boxes with shadow side, lit top rim and ribs
  o.push(`<polygon points="${pts(poly)}" fill="${C.concreteSide}" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`);
  const cw = (b.x1 - b.x0) / 2;
  const chh = (b.y1 - b.y0) / 2;
  for (let r = 0; r < 2; r++)
    for (let c = 0; c < 2; c++) {
      const ci = (n * 2 + r * 2 + c) % 4;
      const x = b.x0 + c * cw - 3;
      const y = b.y0 + r * chh - 5;
      o.push(`<rect x="${f(x + 5)}" y="${f(y + 8)}" width="${f(cw - 4)}" height="${f(chh - 4)}" rx="4" fill="${C.containerShade[ci]}" stroke="${OUT}" stroke-width="4"/>`);
      o.push(`<rect x="${f(x + 2)}" y="${f(y + 2)}" width="${f(cw - 4)}" height="${f(chh - 4)}" rx="4" fill="${C.containers[ci]}" stroke="${OUT}" stroke-width="4"/>`);
      for (let k = 1; k <= 3; k++)
        o.push(`<path d="M${f(x + 2 + ((cw - 4) * k) / 4)} ${f(y + 10)} V${f(y + chh - 8)}" stroke="${OUT}" stroke-width="2.5" opacity="0.4"/>`);
      o.push(`<path d="M${f(x + 8)} ${f(y + 6)} H${f(x + cw - 8)}" stroke="${C.containerLight[ci]}" stroke-width="3" stroke-linecap="round"/>`);
    }
});

// ---- pontoons (Drone Bay only zones) -----------------------------------------------------------------
for (const poly of map.padZones ?? []) {
  const b = bbox(poly);
  const [cx, cy] = centroid(poly);
  const w = b.x1 - b.x0;
  const h = b.y1 - b.y0;
  o.push(`<rect x="${f(b.x0 + 7)}" y="${f(b.y0 + 11)}" width="${f(w)}" height="${f(h)}" rx="10" fill="#0b1226" opacity="0.3" filter="url(#soft2)"/>`);
  // side floats
  for (const sy of [b.y0 - 2, b.y1 - 12])
    o.push(`<rect x="${f(b.x0 + 6)}" y="${f(sy)}" width="${f(w - 12)}" height="14" rx="7" fill="#ff8a3d" stroke="${OUT}" stroke-width="3.5"/><rect x="${f(b.x0 + 14)}" y="${f(sy + 2.5)}" width="${f(w - 40)}" height="3.5" rx="1.7" fill="#ffc48a"/>`);
  o.push(`<rect x="${f(b.x0)}" y="${f(b.y0 + 4)}" width="${f(w)}" height="${f(h - 8)}" rx="8" fill="${C.pier}" stroke="${OUT}" stroke-width="5"/>`);
  o.push(`<rect x="${f(b.x0 + 6)}" y="${f(b.y0 + 10)}" width="${f(w - 12)}" height="${f(h - 20)}" rx="5" fill="${C.pathLight}" stroke="${OUT}" stroke-width="3"/>`);
  let pl = '';
  for (let y = b.y0 + 24; y < b.y1 - 14; y += 12) pl += `M${f(b.x0 + 8)} ${f(y)} H${f(b.x1 - 8)} `;
  o.push(`<path d="${pl}" stroke="${C.plank}" stroke-width="2" opacity="0.4"/>`);
  o.push(`<path d="M${f(b.x0 + 10)} ${f(b.y0 + 12)} H${f(b.x1 - 10)}" stroke="#f0cf9a" stroke-width="3" stroke-linecap="round"/>`);
  const hh = Math.min(w, h) * 0.2;
  o.push(`<path d="M${f(cx - hh)} ${f(cy - hh)} V${f(cy + hh)} M${f(cx + hh)} ${f(cy - hh)} V${f(cy + hh)} M${f(cx - hh)} ${f(cy)} H${f(cx + hh)}" fill="none" stroke="${OUT}" stroke-width="10" stroke-linecap="round"/>`);
  o.push(`<path d="M${f(cx - hh)} ${f(cy - hh)} V${f(cy + hh)} M${f(cx + hh)} ${f(cy - hh)} V${f(cy + hh)} M${f(cx - hh)} ${f(cy)} H${f(cx + hh)}" fill="none" stroke="#37d7ff" stroke-width="6" stroke-linecap="round"/>`);
  o.push('<g id="glow">');
  for (const [px, py] of [[b.x0 + 14, b.y0 + 20], [b.x1 - 14, b.y0 + 20], [b.x0 + 14, b.y1 - 20], [b.x1 - 14, b.y1 - 20]] as const)
    o.push(`<circle cx="${f(px)}" cy="${f(py)}" r="5.5" fill="${C.crane}" stroke="${OUT}" stroke-width="2.5"/><circle cx="${f(px - 1.5)}" cy="${f(py - 1.5)}" r="1.8" fill="#fff"/>`);
  o.push('</g>');
}

// ---- spawn: a glowing cargo hatch on the left edge ----------------------------------------------------
{
  const sy = spawn[1];
  o.push(`<circle cx="0" cy="${f(sy)}" r="120" fill="url(#hatchGlow)"/>`);
  o.push(`<path d="M0 ${f(sy - 82)} A82 82 0 0 1 0 ${f(sy + 82)} Z" fill="#0b1226" opacity="0.3" transform="translate(5 8)" filter="url(#soft2)"/>`);
  o.push(`<path d="M0 ${f(sy - 76)} A76 76 0 0 1 0 ${f(sy + 76)} Z" fill="${C.hull}" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`);
  o.push(`<path d="M0 ${f(sy - 64)} A64 64 0 0 1 0 ${f(sy + 64)}" fill="none" stroke="#2a3140" stroke-width="12"/>`);
  o.push(`<path d="M0 ${f(sy - 64)} A64 64 0 0 1 0 ${f(sy + 64)}" fill="none" stroke="#f2c53a" stroke-width="12" stroke-dasharray="12 12"/>`);
  o.push(`<path d="M0 ${f(sy - 70)} A70 70 0 0 1 0 ${f(sy + 70)} M0 ${f(sy - 58)} A58 58 0 0 1 0 ${f(sy + 58)}" fill="none" stroke="${OUT}" stroke-width="3"/>`);
  o.push(`<path d="M0 ${f(sy - 54)} A54 54 0 0 1 0 ${f(sy + 54)} Z" fill="url(#hatchIn)" stroke="${OUT}" stroke-width="4"/>`);
  o.push(`<path d="M0 ${f(sy - 75)} A75 75 0 0 1 28 ${f(sy - 70)}" fill="none" stroke="${C.steelLight}" stroke-width="3" stroke-linecap="round"/>`);
  o.push(`<g id="glow"><path d="M0 ${f(sy - 54)} A54 54 0 0 1 0 ${f(sy + 54)}" fill="none" stroke="${C.crane}" stroke-width="5"/><circle cx="30" cy="${f(sy - 14)}" r="5" fill="#ff4f6a" stroke="${OUT}" stroke-width="2.5"/><circle cx="30" cy="${f(sy + 14)}" r="5" fill="#ff4f6a" stroke="${OUT}" stroke-width="2.5"/><circle cx="29" cy="${f(sy - 15)}" r="1.8" fill="#fff"/><circle cx="29" cy="${f(sy + 13)}" r="1.8" fill="#fff"/></g>`);
}

// ---- harbour core on the right edge, at the end of the boardwalk (G6 exit art) ------------------------
{
  o.push(`<circle cx="${W - 78}" cy="${f(exit[1])}" r="140" fill="url(#coreGlow)"/>`);
  drawExitGate(o, pal, W, { exitsY: [exit[1]], housingFill: C.hull, ringFill: C.crane });
  // bolts and a lit top edge on the housing
  const L = W - 190;
  const top = exit[1] - 62;
  o.push(`<path d="M${L + 14} ${top + 5} H${W - 38}" stroke="${C.steelLight}" stroke-width="3" stroke-linecap="round" opacity="0.8"/>`);
}

grade(o, W, H, '#fff3c8', '#2f7fd0');
drawGateKeepOut(o, map.gate); // invisible: placement keep-out over the exit gate
writeSvg(o, 'assets/svg/maps/bg-tidewater-docks.svg');
console.log('props', propCount);
