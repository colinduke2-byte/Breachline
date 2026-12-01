/**
 * Generates assets/svg/maps/bg-dustfall-mine.svg (1280x900) from the lane + blocked polygons in
 * src/data/maps/dustfall-mine.json so the art can never drift from the sim geometry.
 *
 * Run: `npx tsx tools/gen-dustfall-bg.ts` (or `node tools/gen-dustfall-bg.ts` on Node >= 22.18).
 * Deterministic: decoration uses a seeded PRNG (never Math.random).
 * Wave 7 (P7-42): STYLE-v2 repaint. Layered sand, dune ridges, raised sandstone plateaus, worn path,
 * clustered props (cacti, ore crystals, carts, crates, bones), glowing mine mouth and lit base apron.
 * Geometry (path, blocked polygons, exit gate keep-out) is unchanged.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ao,
  drawExitGate,
  drawGateKeepOut,
  exitGateLeft,
  FX_DEFS,
  grade,
  laneEdge,
  splitGate,
} from './gen-common-bg.ts';

type Pt = readonly [number, number];
interface MapJson {
  size: { w: number; h: number };
  lanes: { id: string; kind: string; halfWidth?: number; points: Pt[] }[];
  blocked: Pt[][];
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const map = JSON.parse(
  readFileSync(resolve(root, 'src/data/maps/dustfall-mine.json'), 'utf8'),
) as MapJson;
// G6: the exit-gate no-build polygons are drawn invisibly at the end, not as mesas
const { rest: decorBlocked, gate: gatePolys } = splitGate(
  'dustfall-mine',
  map.size,
  map.lanes,
  map.blocked,
);
map.blocked = decorBlocked;
const pal = JSON.parse(readFileSync(resolve(root, 'assets/palette.json'), 'utf8')) as {
  outline: string;
  team: Record<string, string>;
  terrain: Record<string, string>;
};
const T = pal.terrain;
const OUT = pal.outline;
const { w: W, h: H } = map.size;

const lane = map.lanes.find((l) => l.kind === 'ground');
if (!lane || lane.halfWidth === undefined) throw new Error('dustfall-mine needs a ground lane');
const HW = lane.halfWidth;
const PATH_BORDER_W = 2 * HW + 16; // outer dark border
const PATH_W = 2 * HW + 4; // walkable surface, always wider than the sim lane

let seed = 20261127;
function rnd(): number {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const f = (n: number): string => String(Math.round(n * 10) / 10);
const pts = (p: readonly Pt[]): string => p.map(([x, y]) => `${f(x)},${f(y)}`).join(' ');

function distToSeg(px: number, py: number, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy));
}
function distToPath(px: number, py: number): number {
  let d = Infinity;
  for (let i = 0; i + 1 < lane!.points.length; i++)
    d = Math.min(d, distToSeg(px, py, lane!.points[i]!, lane!.points[i + 1]!));
  return d;
}
function inPoly(px: number, py: number, poly: readonly Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!;
    const [xj, yj] = poly[j]!;
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function distToPoly(px: number, py: number, poly: readonly Pt[]): number {
  if (inPoly(px, py, poly)) return 0;
  let d = Infinity;
  for (let i = 0; i < poly.length; i++)
    d = Math.min(d, distToSeg(px, py, poly[i]!, poly[(i + 1) % poly.length]!));
  return d;
}
/** True when a decoration at (x,y) with the given radius would touch the path or a blocked area. */
function clear(x: number, y: number, r: number): boolean {
  if (distToPath(x, y) < PATH_BORDER_W / 2 + r + 6) return false;
  if (x < 90 && Math.abs(y - lane!.points[0]![1]) < 100) return false;
  if (x > exitGateLeft(W) - 60 && y > 590) return false; // exit gate + radar dish (G6)
  return map.blocked.every((p) => distToPoly(x, y, p) > r + 6);
}
function centroid(p: readonly Pt[]): Pt {
  let x = 0;
  let y = 0;
  for (const q of p) {
    x += q[0];
    y += q[1];
  }
  return [x / p.length, y / p.length];
}
function scaled(p: readonly Pt[], k: number, dx = 0, dy = 0): Pt[] {
  const [cx, cy] = centroid(p);
  return p.map(([x, y]) => [cx + (x - cx) * k + dx, cy + (y - cy) * k + dy] as Pt);
}
function bbox(p: readonly Pt[]) {
  const xs = p.map((q) => q[0]);
  const ys = p.map((q) => q[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
}


// ---- palette for the repaint (warm, mid-value; sprites stay the brightest things) -----------------
const C = {
  sand: '#dfa862',
  patch: ['#c4854a', '#e2c08a', '#d09352', '#e3c490', '#bd7e45', '#dfb070'],
  dune: '#e2c086',
  duneShade: '#cf9250',
  rockTop: '#dc9a62',
  rockTopLight: '#e2ab78',
  rockSide: '#a65a36',
  rockSideDark: '#6f3a3c', // base darkened, hue shifted toward blue
  tan: '#c49066',
  tanLight: '#dcad82',
  tanDark: '#8a5e55',
  cactus: '#6fae4a',
  cactusLight: '#a6d982',
  cactusDark: '#477f43',
  wood: '#9a6a3c',
  woodLight: '#c08a52',
  woodDark: '#6a4540',
  amber: '#ffb347',
  amberLight: '#ffd98a',
  amberDeep: '#e5791f',
  bone: '#e2d6b8',
  boneShade: '#c0b192',
  lamp: '#ff8a3d',
  orangeBarrel: '#d9743a',
  orangeBarrelDark: '#9a4a3a',
};
const SY = lane.points[0]![1];
const EY = lane.points[lane.points.length - 1]![1];

// ---- raised sandstone plateaus (decoration only: buildable area unchanged) ---------------------
interface Plateau {
  poly: Pt[];
  depth: number;
}
const plateaus: Plateau[] = [
  { poly: [[170, 22], [330, 14], [455, 30], [480, 70], [380, 92], [215, 90], [165, 62]], depth: 16 },
  { poly: [[930, 18], [1100, 10], [1240, 20], [1262, 60], [1180, 90], [1010, 92], [940, 66]], depth: 16 },
  { poly: [[1176, 215], [1244, 205], [1266, 290], [1254, 420], [1208, 470], [1170, 400], [1168, 290]], depth: 16 },
  { poly: [[450, 728], [640, 712], [850, 728], [925, 790], [880, 856], [650, 870], [480, 850], [440, 790]], depth: 18 },
  { poly: [[18, 300], [108, 292], [124, 385], [104, 475], [24, 485]], depth: 14 },
];
for (const p of plateaus)
  for (const q of p.poly)
    if (distToPath(q[0], q[1]) < PATH_BORDER_W / 2 + p.depth + 6)
      throw new Error(`plateau vertex ${q} too close to the path`);
const offPlateau = (x: number, y: number, r: number): boolean =>
  plateaus.every((p) => !inPoly(x, y, p.poly) && distToPoly(x, y, p.poly) > r + p.depth + 10);
const mesaMargin = (x: number, y: number, r: number): boolean =>
  map.blocked.every((p) => distToPoly(x, y, p) > r + 22);
const ok = (x: number, y: number, r: number): boolean =>
  clear(x, y, r) && offPlateau(x, y, r) && mesaMargin(x, y, r);
const onPlateau = (x: number, y: number, r: number): boolean =>
  plateaus.some((p) => inPoly(x, y, scaled(p.poly, 0.74, 0, -p.depth * 0.3)) && r >= 0);

/** Raised block: cast shadow, side faces (right/down faces darker), lit top and rim highlight. */
function raised(poly: readonly Pt[], depth: number, sw = 4, top = C.rockTop, topLight = C.rockTopLight, side = C.rockSide, sideDark = C.rockSideDark): void {
  const n = poly.length;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % n]!;
    area += a[0] * b[1] - b[0] * a[1];
  }
  const sgn = area > 0 ? 1 : -1;
  o.push(
    `<polygon points="${pts(scaled(poly, 1.05, depth * 0.6 + 6, depth + 10))}" fill="#0b1226" opacity="0.3" filter="url(#soft)"/>`,
  );
  const edges = poly.map((a, i) => {
    const b = poly[(i + 1) % n]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return { a, b, nx: (sgn * (b[1] - a[1])) / len, ny: (-sgn * (b[0] - a[0])) / len };
  });
  for (const e of edges) {
    o.push(
      `<polygon points="${pts([e.a, e.b, [e.b[0], e.b[1] + depth], [e.a[0], e.a[1] + depth]])}" fill="${e.nx > 0.3 ? sideDark : side}" stroke="${OUT}" stroke-width="${sw - 1}" stroke-linejoin="round"/>`,
    );
    if (e.ny > 0.2)
      o.push(
        `<path d="M${f(e.a[0])} ${f(e.a[1] + depth * 0.5)} L${f(e.b[0])} ${f(e.b[1] + depth * 0.5)}" stroke="${sideDark}" stroke-width="2.5" opacity="0.55"/>`,
      );
  }
  o.push(
    `<polygon points="${pts(poly)}" fill="${top}" stroke="${OUT}" stroke-width="${sw}" stroke-linejoin="round"/>`,
  );
  o.push(`<polygon points="${pts(scaled(poly, 0.9, -3, -3))}" fill="${topLight}" opacity="0.3"/>`);
  for (const e of edges) {
    const lit = e.nx * -0.7 + e.ny * -0.7;
    const dark = e.nx * 0.7 + e.ny * 0.7;
    if (lit > 0.3)
      o.push(
        `<path d="M${f(e.a[0] - e.nx * 4)} ${f(e.a[1] - e.ny * 4)} L${f(e.b[0] - e.nx * 4)} ${f(e.b[1] - e.ny * 4)}" stroke="${topLight}" stroke-width="3" stroke-linecap="round" opacity="0.9"/>`,
      );
    else if (dark > 0.3)
      o.push(
        `<path d="M${f(e.a[0] - e.nx * 4)} ${f(e.a[1] - e.ny * 4)} L${f(e.b[0] - e.nx * 4)} ${f(e.b[1] - e.ny * 4)}" stroke="${sideDark}" stroke-width="3" stroke-linecap="round" opacity="0.4"/>`,
      );
  }
}

/** Buildable low terrace (G7-fix F3): flat ground-toned top, thin soft lip, no tall face, no heavy outline. */
function terrace(poly: readonly Pt[]): void {
  o.push(
    `<polygon points="${pts(poly.map(([x, y]) => [x, y + 6] as Pt))}" fill="#b27a48" stroke="#b27a48" stroke-width="3" stroke-linejoin="round" opacity="0.8"/>`,
  );
  o.push(
    `<polygon points="${pts(poly)}" fill="#e0b373" stroke="#c18a52" stroke-width="3" stroke-linejoin="round"/>`,
  );
  o.push(`<polygon points="${pts(scaled(poly, 0.9))}" fill="#e3bb7f" opacity="0.55"/>`);
}

/** Smooth closed blob path (quadratic through midpoints). */
function blob(cx: number, cy: number, rx: number, ry: number): string {
  const n = 8;
  const p: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = 0.72 + rnd() * 0.5;
    p.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
  }
  const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  let d = `M${f(mid(p[n - 1]!, p[0]!)[0])} ${f(mid(p[n - 1]!, p[0]!)[1])}`;
  for (let i = 0; i < n; i++) {
    const m = mid(p[i]!, p[(i + 1) % n]!);
    d += ` Q${f(p[i]![0])} ${f(p[i]![1])} ${f(m[0])} ${f(m[1])}`;
  }
  return d + 'Z';
}

// ---- prop drawers (each returns svg; light from the top-left, shadow on the bottom-right) ---------
function withAo(x: number, y: number, r: number, body: string, k = 1): string {
  const b: string[] = [];
  ao(b, x, y, r, k);
  return b.join('') + body;
}
function rockSvg(x: number, y: number, r: number, tan: boolean): string {
  const base = tan ? C.tan : C.rockTop;
  const lit = tan ? C.tanLight : C.rockTopLight;
  const dark = tan ? C.tanDark : C.rockSideDark;
  const P: Pt[] = [
    [x - r, y + r * 0.4],
    [x - r * 0.45, y - r * 0.75],
    [x + r * 0.55, y - r * 0.6],
    [x + r, y + r * 0.3],
    [x + r * 0.2, y + r * 0.85],
  ];
  return withAo(
    x,
    y + r * 0.2,
    r,
    `<polygon points="${pts(P)}" fill="${base}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>` +
      `<polygon points="${pts([P[2]!, P[3]!, P[4]!, [x + r * 0.15, y + r * 0.1]])}" fill="${dark}" opacity="0.75"/>` +
      `<path d="M${f(x - r * 0.8)} ${f(y + r * 0.2)} L${f(x - r * 0.4)} ${f(y - r * 0.55)} L${f(x + r * 0.3)} ${f(y - r * 0.5)}" fill="none" stroke="${lit}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`,
  );
}
function cactusSvg(x: number, y: number, s: number): string {
  const tall = 32 * s;
  return withAo(
    x,
    y + 12 * s,
    12 * s,
    `<g stroke="${OUT}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" fill="${C.cactus}"><path d="M${f(x - 5 * s)} ${f(y - 2 * s)} h${f(-8 * s)} v${f(-10 * s)} M${f(x + 5 * s)} ${f(y + 3 * s)} h${f(8 * s)} v${f(-12 * s)}" fill="none" stroke-width="${f(7.5 * s)}"/><rect x="${f(x - 5.5 * s)}" y="${f(y - 18 * s)}" width="${f(11 * s)}" height="${f(tall)}" rx="${f(5.5 * s)}"/></g>` +
      `<path d="M${f(x + 3 * s)} ${f(y - 12 * s)} v${f(20 * s)}" stroke="${C.cactusDark}" stroke-width="3" stroke-linecap="round" opacity="0.8"/>` +
      `<path d="M${f(x - 2.5 * s)} ${f(y - 12 * s)} v${f(18 * s)}" stroke="${C.cactusLight}" stroke-width="2.5" stroke-linecap="round"/>`,
  );
}
function crystalSvg(x: number, y: number, s: number): string {
  const cr = (cx: number, h: number, w: number, base: string, lit: string): string =>
    `<polygon points="${pts([[cx - w, y + 8 * s], [cx - w * 0.25, y - h], [cx + w, y + 8 * s]])}" fill="${base}" stroke="${OUT}" stroke-width="2.5" stroke-linejoin="round"/>` +
    `<polygon points="${pts([[cx - w * 0.25, y - h], [cx + w, y + 8 * s], [cx + w * 0.2, y + 8 * s]])}" fill="${C.amberDeep}" opacity="0.7"/>` +
    `<path d="M${f(cx - w * 0.55)} ${f(y + 2 * s)} L${f(cx - w * 0.25)} ${f(y - h * 0.7)}" stroke="${lit}" stroke-width="2.5" stroke-linecap="round"/>`;
  return withAo(
    x,
    y + 6 * s,
    13 * s,
    `<g class="glow"><circle cx="${f(x)}" cy="${f(y - 4 * s)}" r="${f(24 * s)}" fill="url(#amberOrb)"/></g>` +
      cr(x - 11 * s, 18 * s, 6 * s, C.amber, '#fff0c0') +
      cr(x + 10 * s, 14 * s, 5.5 * s, C.amber, '#fff0c0') +
      cr(x, 26 * s, 8 * s, C.amberLight, '#ffffff'),
  );
}
function ribsSvg(x: number, y: number): string {
  let s = '';
  for (let k = -2; k <= 2; k++) {
    const d = `M${f(x + k * 6)} ${f(y + 8)} q${f(k * 2)} -16 ${f(k * 3 + 6)} -12`;
    s += `<path d="${d}" fill="none" stroke="${OUT}" stroke-width="6.5" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${C.bone}" stroke-width="3.2" stroke-linecap="round"/>`;
  }
  return withAo(x, y + 6, 14, `<path d="M${f(x - 14)} ${f(y + 9)} H${f(x + 18)}" stroke="${OUT}" stroke-width="6.5" stroke-linecap="round"/><path d="M${f(x - 14)} ${f(y + 9)} H${f(x + 18)}" stroke="${C.boneShade}" stroke-width="3.2" stroke-linecap="round"/>${s}`, 0.7);
}
function skullSvg(x: number, y: number): string {
  return withAo(
    x,
    y + 8,
    14,
    `<path d="M${f(x - 12)} ${f(y - 8)} q-8 -8 -3 -14 M${f(x + 12)} ${f(y - 8)} q8 -8 3 -14" fill="none" stroke="${OUT}" stroke-width="7" stroke-linecap="round"/><path d="M${f(x - 12)} ${f(y - 8)} q-8 -8 -3 -14 M${f(x + 12)} ${f(y - 8)} q8 -8 3 -14" fill="none" stroke="${C.bone}" stroke-width="3.5" stroke-linecap="round"/>` +
      `<path d="M${f(x - 11)} ${f(y - 9)} Q${f(x)} ${f(y - 20)} ${f(x + 11)} ${f(y - 9)} L${f(x + 8)} ${f(y + 8)} H${f(x - 8)} Z" fill="${C.bone}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>` +
      `<path d="M${f(x + 4)} ${f(y - 12)} L${f(x + 8)} ${f(y + 8)} H${f(x + 3)} Z" fill="${C.boneShade}"/>` +
      `<circle cx="${f(x - 4.5)}" cy="${f(y - 3)}" r="3" fill="${OUT}"/><circle cx="${f(x + 4.5)}" cy="${f(y - 3)}" r="3" fill="${OUT}"/>`,
  );
}
function cartSvg(x: number, y: number, flip: boolean): string {
  const k = flip ? -1 : 1;
  let rails = '';
  for (let t = -34; t <= 34; t += 17)
    rails += `<rect x="${f(x + t - 3)}" y="${f(y + 6)}" width="6" height="24" fill="${C.wood}" stroke="${OUT}" stroke-width="2"/>`;
  return withAo(
    x,
    y + 28,
    36,
    rails +
      `<path d="M${f(x - 42)} ${f(y + 12)} H${f(x + 42)} M${f(x - 42)} ${f(y + 24)} H${f(x + 42)}" stroke="${OUT}" stroke-width="6" stroke-linecap="round"/><path d="M${f(x - 42)} ${f(y + 12)} H${f(x + 42)} M${f(x - 42)} ${f(y + 24)} H${f(x + 42)}" stroke="${T.metalLight}" stroke-width="2.5" stroke-linecap="round"/>` +
      `<polygon points="${pts([[x - 26 * k, y - 14], [x + 26 * k, y - 14], [x + 20 * k, y + 14], [x - 20 * k, y + 14]])}" fill="${T.metal}" stroke="${OUT}" stroke-width="3.5" stroke-linejoin="round"/>` +
      `<polygon points="${pts([[x + 26 * k, y - 14], [x + 20 * k, y + 14], [x + 4 * k, y + 14], [x + 8 * k, y - 14]])}" fill="#4b586e" opacity="0.8"/>` +
      `<path d="M${f(x - 24 * k)} ${f(y - 11)} H${f(x + 24 * k)}" stroke="${T.metalLight}" stroke-width="2.5" stroke-linecap="round"/>` +
      `<path d="M${f(x - 20)} ${f(y - 14)} q4 -14 12 -12 q6 -10 14 -4 q10 0 8 16 Z" fill="${C.amber}" stroke="${OUT}" stroke-width="2.5" stroke-linejoin="round"/>` +
      `<circle cx="${f(x - 6)}" cy="${f(y - 20)}" r="3" fill="${C.amberLight}"/>` +
      `<circle cx="${f(x - 12)}" cy="${f(y + 14)}" r="6.5" fill="#2a3550" stroke="${OUT}" stroke-width="2.5"/><circle cx="${f(x + 12)}" cy="${f(y + 14)}" r="6.5" fill="#2a3550" stroke="${OUT}" stroke-width="2.5"/><circle cx="${f(x - 13)}" cy="${f(y + 13)}" r="2" fill="${T.metalLight}"/><circle cx="${f(x + 11)}" cy="${f(y + 13)}" r="2" fill="${T.metalLight}"/>`,
  );
}
function crateSvg(x: number, y: number, s: number, stack: boolean): string {
  const one = (cx: number, cy: number, w: number): string =>
    `<rect x="${f(cx - w / 2)}" y="${f(cy - w / 2)}" width="${f(w)}" height="${f(w)}" rx="2" fill="${C.wood}" stroke="${OUT}" stroke-width="3"/>` +
    `<path d="M${f(cx + w / 2)} ${f(cy - w / 2)} v${f(w)} h${f(-w * 0.28)} v${f(-w)} Z" fill="${C.woodDark}" opacity="0.6"/>` +
    `<path d="M${f(cx - w / 2 + 3)} ${f(cy - w / 2 + 3)} L${f(cx + w / 2 - 3)} ${f(cy + w / 2 - 3)} M${f(cx + w / 2 - 3)} ${f(cy - w / 2 + 3)} L${f(cx - w / 2 + 3)} ${f(cy + w / 2 - 3)}" stroke="${OUT}" stroke-width="2.2" opacity="0.75"/>` +
    `<path d="M${f(cx - w / 2 + 2)} ${f(cy - w / 2 + 1.5)} H${f(cx + w / 2 - 2)}" stroke="${C.woodLight}" stroke-width="2.2" stroke-linecap="round"/>`;
  let b = one(x, y, 24 * s) + one(x + 21 * s, y + 4 * s, 20 * s);
  if (stack) b += one(x + 6 * s, y - 20 * s, 20 * s);
  return withAo(x + 8 * s, y + 10 * s, 24 * s, b);
}
function barrelSvg(x: number, y: number, s: number): string {
  const one = (cx: number, cy: number): string =>
    `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(11 * s)}" ry="${f(14 * s)}" fill="${C.orangeBarrel}" stroke="${OUT}" stroke-width="3"/>` +
    `<path d="M${f(cx + 4 * s)} ${f(cy - 12 * s)} Q${f(cx + 11 * s)} ${f(cy)} ${f(cx + 4 * s)} ${f(cy + 12 * s)}" fill="none" stroke="${C.orangeBarrelDark}" stroke-width="${f(4 * s)}" opacity="0.7"/>` +
    `<path d="M${f(cx - 10 * s)} ${f(cy - 4 * s)} H${f(cx + 10 * s)} M${f(cx - 10 * s)} ${f(cy + 5 * s)} H${f(cx + 10 * s)}" stroke="${OUT}" stroke-width="2.2"/>` +
    `<path d="M${f(cx - 6 * s)} ${f(cy - 11 * s)} Q${f(cx - 9 * s)} ${f(cy - 3 * s)} ${f(cx - 6 * s)} ${f(cy + 3 * s)}" fill="none" stroke="#ffc08a" stroke-width="2.4" stroke-linecap="round"/>`;
  return withAo(x + 8 * s, y + 12 * s, 20 * s, one(x, y) + one(x + 20 * s, y + 5 * s));
}
function deadTreeSvg(x: number, y: number, s: number): string {
  const d = `M${f(x)} ${f(y + 10 * s)} L${f(x - 1 * s)} ${f(y - 14 * s)} M${f(x - 1 * s)} ${f(y - 6 * s)} L${f(x - 12 * s)} ${f(y - 20 * s)} M${f(x - 1 * s)} ${f(y - 14 * s)} L${f(x + 11 * s)} ${f(y - 26 * s)} M${f(x + 6 * s)} ${f(y - 20 * s)} L${f(x + 14 * s)} ${f(y - 18 * s)}`;
  return withAo(
    x,
    y + 10 * s,
    14 * s,
    `<path d="${d}" fill="none" stroke="${OUT}" stroke-width="${f(8 * s)}" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${C.wood}" stroke-width="${f(4 * s)}" stroke-linecap="round" stroke-linejoin="round"/><path d="M${f(x - 2 * s)} ${f(y + 8 * s)} L${f(x - 3 * s)} ${f(y - 10 * s)}" stroke="${C.woodLight}" stroke-width="${f(2 * s)}" stroke-linecap="round"/>`,
  );
}
function scrubSvg(x: number, y: number, s: number): string {
  let b = '';
  for (let k = -2; k <= 2; k++)
    b += `<path d="M${f(x + k * 3 * s)} ${f(y + 5 * s)} Q${f(x + k * 6 * s)} ${f(y - 6 * s)} ${f(x + k * 9 * s)} ${f(y - 11 * s)}" fill="none" stroke="${k % 2 ? '#a8924f' : '#8b7a3f'}" stroke-width="${f(3 * s)}" stroke-linecap="round"/>`;
  return b;
}
function lampPostSvg(x: number, y: number): string {
  return withAo(
    x,
    y + 12,
    10,
    `<rect x="${f(x - 3)}" y="${f(y - 22)}" width="6" height="34" rx="2" fill="${C.wood}" stroke="${OUT}" stroke-width="3"/><path d="M${f(x - 12)} ${f(y - 16)} H${f(x + 12)}" stroke="${OUT}" stroke-width="7" stroke-linecap="round"/><path d="M${f(x - 12)} ${f(y - 16)} H${f(x + 12)}" stroke="${C.woodLight}" stroke-width="3.5" stroke-linecap="round"/>` +
      `<g class="glow"><circle cx="${f(x)}" cy="${f(y - 8)}" r="22" fill="url(#lampOrb)"/><circle cx="${f(x)}" cy="${f(y - 8)}" r="6" fill="${C.lamp}" stroke="${OUT}" stroke-width="2.5"/><circle cx="${f(x - 1.5)}" cy="${f(y - 9.5)}" r="2" fill="#fff"/></g>`,
  );
}
function boneSvg(x: number, y: number): string {
  return `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(rnd() * 180)})"><path d="M-9 0 H9" stroke="${OUT}" stroke-width="7.5" stroke-linecap="round"/><path d="M-9 0 H9" stroke="${C.bone}" stroke-width="4" stroke-linecap="round"/></g>`;
}

// =============================== SCENE ===============================================================
const o: string[] = [];
o.push(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`,
);
o.push(`<defs>
  ${FX_DEFS}
  <filter id="soft2" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="22"/></filter>
  <radialGradient id="glow" cx="50%" cy="45%" r="75%"><stop offset="0" stop-color="#ffe3a8" stop-opacity="0.4"/><stop offset="1" stop-color="#c9722f" stop-opacity="0.3"/></radialGradient>
  <radialGradient id="amberOrb" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ffd98a" stop-opacity="0.75"/><stop offset="1" stop-color="#ffb347" stop-opacity="0"/></radialGradient>
  <radialGradient id="lampOrb" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ffffff" stop-opacity="0.9"/><stop offset="0.35" stop-color="#ff8a3d" stop-opacity="0.65"/><stop offset="1" stop-color="#ff8a3d" stop-opacity="0"/></radialGradient>
  <radialGradient id="mouthGlow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ff7a3d" stop-opacity="0.6"/><stop offset="1" stop-color="#ff7a3d" stop-opacity="0"/></radialGradient>
  <radialGradient id="cyanSpill" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#8ff4ff" stop-opacity="0.5"/><stop offset="1" stop-color="#8ff4ff" stop-opacity="0"/></radialGradient>
</defs>`);
o.push(`<rect width="${W}" height="${H}" fill="${C.sand}"/>`);

// ---- ground 1: big soft tonal patches --------------------------------------------------------------
o.push('<g filter="url(#soft2)">');
for (let i = 0; i < 34; i++)
  o.push(
    `<path d="${blob(rnd() * W, rnd() * H, 110 + rnd() * 160, 70 + rnd() * 110)}" fill="${C.patch[i % C.patch.length]}" opacity="${f(0.5 + rnd() * 0.3)}"/>`,
  );
o.push('</g>');
// ground 2: crisper mid patches
for (let i = 0; i < 44; i++)
  o.push(
    `<path d="${blob(rnd() * W, rnd() * H, 40 + rnd() * 70, 22 + rnd() * 40)}" fill="${i % 2 ? C.duneShade : C.dune}" opacity="${f(0.14 + rnd() * 0.12)}"/>`,
  );
o.push(`<rect width="${W}" height="${H}" fill="url(#glow)"/>`);

// dune ridges: soft shaded body with a lit crest (top-left) and a shadow lee (bottom-right)
for (let i = 0; i < 70; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  const rx = 60 + rnd() * 90;
  const ry = 14 + rnd() * 22;
  if (!offPlateau(x, y, 10)) continue;
  o.push(
    `<path d="M${f(x - rx)} ${f(y + ry * 0.4)} Q${f(x - rx * 0.2)} ${f(y - ry * 1.3)} ${f(x + rx)} ${f(y + ry * 0.3)} Q${f(x)} ${f(y + ry * 0.9)} ${f(x - rx)} ${f(y + ry * 0.4)}Z" fill="${C.duneShade}" opacity="0.5"/>`,
  );
  o.push(
    `<path d="M${f(x - rx * 0.85)} ${f(y)} Q${f(x - rx * 0.2)} ${f(y - ry * 1.05)} ${f(x + rx * 0.6)} ${f(y - ry * 0.35)}" fill="none" stroke="${C.dune}" stroke-width="5" stroke-linecap="round" opacity="0.95"/>`,
  );
}
// fine texture: specks, pebbles, dry tufts
for (let i = 0; i < 480; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  if (!ok(x, y, 4)) continue;
  o.push(
    `<circle cx="${f(x)}" cy="${f(y)}" r="${f(2.2 + rnd() * 1.6)}" fill="${rnd() > 0.5 ? C.duneShade : C.dune}" opacity="${f(0.45 + rnd() * 0.3)}"/>`,
  );
}
// cracked earth: little clusters of forked cracks
for (let i = 0; i < 16; i++) {
  const cx = rnd() * W;
  const cy = rnd() * H;
  if (!ok(cx, cy, 36)) continue;
  for (let k = 0; k < 4; k++) {
    const a = rnd() * Math.PI * 2;
    const l = 14 + rnd() * 22;
    const x1 = cx + Math.cos(a) * l;
    const y1 = cy + Math.sin(a) * l * 0.7;
    o.push(
      `<path d="M${f(cx)} ${f(cy)} L${f((cx + x1) / 2 + 3)} ${f((cy + y1) / 2 - 3)} L${f(x1)} ${f(y1)} M${f((cx + x1) / 2 + 3)} ${f((cy + y1) / 2 - 3)} l${f(rnd() * 12 - 6)} ${f(8 + rnd() * 6)}" fill="none" stroke="${C.tanDark}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.5"/>`,
    );
  }
}

// ---- raised plateaus with tops dressed with strata, ore glints and rubble -------------------------
for (const p of plateaus) {
  terrace(p.poly);
  const b = bbox(p.poly);
  const inner = scaled(p.poly, 0.88);
  for (let t = 0, k = 0; t < 400 && k < 60; t++) {
    const x = b.x0 + rnd() * (b.x1 - b.x0);
    const y = b.y0 + rnd() * (b.y1 - b.y0);
    if (!inPoly(x, y, inner)) continue;
    k++;
    if (k % 6 === 0)
      o.push(
        `<path d="M${f(x - 10)} ${f(y)} Q${f(x)} ${f(y - 4)} ${f(x + 10)} ${f(y + 2)}" fill="none" stroke="${C.rockSide}" stroke-width="2.5" stroke-linecap="round" opacity="0.55"/>`,
      );
    else
      o.push(
        `<circle cx="${f(x)}" cy="${f(y)}" r="${f(2.2 + rnd() * 1.4)}" fill="${k % 2 ? C.rockSide : C.rockTopLight}" opacity="0.5"/>`,
      );
  }
}
const topProps: { y: number; s: string }[] = [];
for (const p of plateaus) {
  const b = bbox(p.poly);
  let placed = 0;
  for (let t = 0; t < 500 && placed < (p.depth >= 18 ? 10 : 6); t++) {
    const x = b.x0 + 20 + rnd() * (b.x1 - b.x0 - 40);
    const y = b.y0 + 14 + rnd() * (b.y1 - b.y0 - 28);
    if (!onPlateau(x, y, 18) || placed >= 0) continue;
    placed++;
    const k = placed % 5;
    topProps.push({
      y,
      s:
        k === 0
          ? crystalSvg(x, y, 0.85)
          : k === 1
            ? rockSvg(x, y, 8 + rnd() * 4, false)
            : k === 2
              ? crateSvg(x, y, 0.7, false)
              : k === 3
                ? rockSvg(x, y, 6 + rnd() * 3, true)
                : scrubSvg(x, y, 1),
    });
  }
}
topProps.sort((a, b) => a.y - b.y).forEach((q) => o.push(q.s));

// ---- base apron under the lane end (concrete landing plate with hazard edging) --------------------
{
  const L = 1082;
  const R = W - 8;
  const top = 718;
  const bot = EY + 78;
  o.push(`<circle cx="${W - 90}" cy="${EY}" r="190" fill="url(#cyanSpill)" opacity="0.55"/>`);
  o.push(
    `<rect x="${L + 8}" y="${top + 10}" width="${R - L}" height="${bot - top}" rx="18" fill="#0b1226" opacity="0.32" filter="url(#soft)"/>`,
  );
  o.push(
    `<rect x="${L}" y="${top}" width="${R - L}" height="${bot - top}" rx="18" fill="#6a7790" stroke="${OUT}" stroke-width="5"/>`,
  );
  o.push(
    `<rect x="${L + 10}" y="${top + 10}" width="${R - L - 20}" height="${bot - top - 20}" rx="12" fill="#8693ac" stroke="${OUT}" stroke-width="3"/>`,
  );
  o.push(
    `<path d="M${L + 18} ${top + 14} H${R - 18}" stroke="#c9d3ea" stroke-width="3" stroke-linecap="round" opacity="0.8"/>`,
  );
  o.push(
    `<rect x="${L + 18}" y="${top + 18}" width="${R - L - 36}" height="${bot - top - 36}" rx="9" fill="none" stroke="#f5c518" stroke-width="7" stroke-dasharray="16 16" opacity="0.85"/>`,
  );
  for (const [bx, by] of [
    [L + 8, top + 8],
    [R - 8, top + 8],
    [L + 8, bot - 8],
    [R - 8, bot - 8],
  ] as const)
    o.push(
      `<circle cx="${bx}" cy="${by}" r="5" fill="#c9d3ea" stroke="${OUT}" stroke-width="2.5"/>`,
    );
  o.push(
    `<g class="glow"><path d="M${L + 28} ${f(EY)} H${R - 30}" stroke="${pal.team.cyan}" stroke-width="5" stroke-dasharray="18 14" stroke-linecap="round" opacity="0.85"/></g>`,
  );
}

// ---- path: wide cast shadow, worn border, surface, broken edge stones ------------------------------
const d = `M${lane.points.map(([x, y]) => `${f(x)} ${f(y)}`).join(' L')}`;
const stroke = (w: number, col: string | undefined, extra = ''): string =>
  `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="butt" ${extra}/>`;
o.push(stroke(PATH_BORDER_W + 34, C.duneShade, 'opacity="0.45" filter="url(#soft)"'));
o.push(stroke(PATH_BORDER_W + 16, '#0b1226', 'opacity="0.22" transform="translate(3 7)" filter="url(#soft)"'));
o.push(stroke(PATH_BORDER_W + 10, T.pathBorder, 'opacity="0.35"')); // wider worn band
o.push(stroke(PATH_BORDER_W, T.pathBorder));
o.push(stroke(PATH_W, T.path));
o.push(stroke(PATH_W - 20, T.pathLight, 'opacity="0.6"'));
o.push(stroke(3, T.pathBorder, 'stroke-dasharray="14 18" opacity="0.45"'));
for (let i = 0; i + 1 < lane.points.length; i++) {
  const a = lane.points[i]!;
  const b = lane.points[i + 1]!;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const ux = (b[0] - a[0]) / len;
  const uy = (b[1] - a[1]) / len;
  const ang = (Math.atan2(uy, ux) * 180) / Math.PI;
  for (let s = 110; s < len - 60; s += 150) {
    const x = a[0] + ux * s;
    const y = a[1] + uy * s;
    o.push(
      `<path d="M-7 -9 L5 0 L-7 9" transform="translate(${f(x)} ${f(y)}) rotate(${f(ang)})" fill="none" stroke="${T.pathBorder}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" opacity="0.5"/>`,
    );
  }
  // dirt dabs, gravel spill and tiny sleepers' ghosts on the surface
  for (let s = 14; s < len - 10; s += 24 + rnd() * 30) {
    const off = (rnd() - 0.5) * HW * 1.3;
    const x = a[0] + ux * s - uy * off;
    const y = a[1] + uy * s + ux * off;
    o.push(
      `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(3 + rnd() * 3)}" ry="2.6" fill="${rnd() > 0.5 ? T.pathLight : T.pathBorder}" opacity="0.5"/>`,
    );
  }
  for (let s = 12; s < len - 10; s += 26 + rnd() * 34) {
    const side = rnd() > 0.5 ? 1 : -1;
    const off = HW + 16 + rnd() * 12;
    const x = a[0] + ux * s - uy * side * off;
    const y = a[1] + uy * s + ux * side * off;
    if (rnd() < 0.6) {
      const r = 3 + rnd() * 2.5;
      o.push(
        `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(r * 1.3)}" ry="${f(r)}" fill="${T.rock}" stroke="${OUT}" stroke-width="2"/><circle cx="${f(x - r * 0.4)}" cy="${f(y - r * 0.35)}" r="${f(r * 0.3)}" fill="${T.rockLight}"/>`,
      );
    } else o.push(scrubSvg(x, y, 0.6));
  }
}
laneEdge(o, lane, rnd, {
  kind: 'pebble',
  stone: T.rock ?? '#c98a4b',
  stoneLight: T.rockLight ?? '#e0b080',
  outline: OUT,
  rut: T.pathBorder ?? '#6b3f1e',
  accent: C.amber,
});

// ---- clustered props, depth sorted ------------------------------------------------------------------
const props: { y: number; s: string }[] = [];
const placedPts: Pt[] = [];
function put(x: number, y: number, s: string): void {
  placedPts.push([x, y]);
  props.push({ y, s });
}
function cluster(
  count: number,
  r: number,
  spread: number,
  make: (x: number, y: number, i: number) => string,
  n: number,
): void {
  let made = 0;
  for (let t = 0; t < 400 && made < count; t++) {
    const cx = 40 + rnd() * (W - 80);
    const cy = 30 + rnd() * (H - 60);
    if (!ok(cx, cy, r + spread * 0.2)) continue;
    made++;
    for (let k = 0; k < n; k++) {
      const x = cx + (rnd() - 0.5) * spread * 2;
      const y = cy + (rnd() - 0.5) * spread * 1.2;
      if (!ok(x, y, r) || placedPts.some(([px, py]) => Math.hypot(px - x, py - y) < 26)) continue;
      put(x, y, make(x, y, k));
    }
  }
}
cluster(10, 16, 40, (x, y, k) => cactusSvg(x, y, 0.8 + (k % 3) * 0.2), 4);
cluster(10, 18, 34, (x, y, k) => (k === 0 ? crystalSvg(x, y, 1.1) : crystalSvg(x, y, 0.7 + rnd() * 0.3)), 3);
cluster(12, 14, 38, (x, y, k) => rockSvg(x, y, 7 + rnd() * 8, k % 2 === 0), 5);
cluster(5, 22, 34, (x, y, k) => (k === 0 ? crateSvg(x, y, 1, true) : k === 1 ? barrelSvg(x, y, 1) : crateSvg(x, y, 0.8, false)), 3);
cluster(4, 40, 20, (x, y, k) => (k === 0 ? cartSvg(x, y, rnd() > 0.5) : scrubSvg(x + 40, y + 20, 1)), 1);
cluster(5, 14, 36, (x, y, k) => (k === 0 ? skullSvg(x, y) : k % 2 ? ribsSvg(x, y) : boneSvg(x, y)), 4);
cluster(6, 14, 34, (x, y, k) => (k === 0 ? deadTreeSvg(x, y, 1.1) : scrubSvg(x, y, 1.1)), 3);
cluster(4, 12, 30, (x, y) => lampPostSvg(x, y), 1);
// hand-placed anchor clusters in the big open spots (each only if clear)
const anchors: [number, number, number][] = [
  [330, 250, 0], [880, 270, 1], [1010, 480, 2], [300, 520, 3], [240, 470, 4], [650, 600, 5],
  [60, 560, 0], [130, 230, 2], [610, 660, 1], [260, 700, 6], [1000, 700, 3], [800, 420, 4],
  [1150, 560, 6], [1020, 250, 5], [420, 330, 0],
  [380, 640, 2], [200, 650, 5], [960, 650, 1], [760, 650, 4], [900, 800, 0], [380, 800, 3], [1170, 150, 2],
];
for (const [ax, ay, kind] of anchors)
  for (let k = 0; k < 3; k++) {
    const x = ax + (rnd() - 0.5) * 70;
    const y = ay + (rnd() - 0.5) * 50;
    if (!ok(x, y, 16) || placedPts.some(([px, py]) => Math.hypot(px - x, py - y) < 26)) continue;
    const j = (kind + k) % 7;
    put(
      x,
      y,
      j === 0 ? cactusSvg(x, y, 0.9 + rnd() * 0.3) : j === 1 ? crystalSvg(x, y, 0.9) : j === 2 ? rockSvg(x, y, 9 + rnd() * 6, k % 2 === 0) : j === 3 ? crateSvg(x, y, 0.9, k === 0) : j === 4 ? ribsSvg(x, y) : j === 5 ? deadTreeSvg(x, y, 1) : barrelSvg(x, y, 0.9),
    );
  }
// gap fill: no empty cell larger than ~100 px
for (let gy = 30; gy < H; gy += 90)
  for (let gx = 30; gx < W; gx += 90) {
    const x = gx + (rnd() - 0.5) * 70;
    const y = gy + (rnd() - 0.5) * 70;
    if (placedPts.some(([px, py]) => Math.hypot(px - x, py - y) < 80)) continue;
    if (!ok(x, y, 12)) continue;
    const k = Math.floor(rnd() * 5);
    put(x, y, k === 0 ? rockSvg(x, y, 10, rnd() > 0.5) : k === 1 ? scrubSvg(x, y, 1.4) : k === 2 ? cactusSvg(x, y, 1) : k === 3 ? crystalSvg(x, y, 0.8) : boneSvg(x, y));
  }
props.sort((a, b) => a.y - b.y).forEach((q) => o.push(q.s));

// ---- blocked areas: two sandstone mesas (raised, with ore glints) and the mining rig ------------------
map.blocked.forEach((poly, i) => {
  const isRig = i === map.blocked.length - 1;
  if (!isRig) {
    raised(poly, 36, 5, '#a8603a', '#c47e4c', '#6a3028', '#45232f');
    const b = bbox(poly);
    const clipId = `mesa${i}`;
    o.push(`<clipPath id="${clipId}"><polygon points="${pts(scaled(poly, 0.92))}"/></clipPath>`);
    o.push(`<g clip-path="url(#${clipId})">`);
    for (let k = 1; k <= 3; k++) {
      const y = b.y0 + (b.y1 - b.y0) * (0.2 + k * 0.17);
      o.push(
        `<path d="M${f(b.x0 + 14)} ${f(y)} Q${f((b.x0 + b.x1) / 2)} ${f(y - 8)} ${f(b.x1 - 14)} ${f(y + 3)}" fill="none" stroke="${C.rockSide}" stroke-width="3" stroke-linecap="round" opacity="0.55"/>`,
      );
    }
    // glowing ore seams
    for (const [fx, fy] of [[0.28, 0.42], [0.66, 0.6], [0.8, 0.3]] as const) {
      const x = b.x0 + (b.x1 - b.x0) * fx;
      const y = b.y0 + (b.y1 - b.y0) * fy;
      o.push(
        `<g class="glow"><circle cx="${f(x)}" cy="${f(y)}" r="18" fill="url(#amberOrb)"/><path d="M${f(x - 12)} ${f(y + 4)} L${f(x - 3)} ${f(y - 3)} L${f(x + 4)} ${f(y + 3)} L${f(x + 13)} ${f(y - 4)}" fill="none" stroke="${C.amberLight}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></g>`,
      );
    }
    for (const [fx, fy] of [[0.15, 0.35], [0.5, 0.35], [0.88, 0.62], [0.42, 0.7]] as const)
      o.push(rockSvg(b.x0 + (b.x1 - b.x0) * fx, b.y0 + (b.y1 - b.y0) * fy, 8, i % 2 === 0));
    o.push(`</g>`);
  } else {
    const b = bbox(poly);
    const cx = (b.x0 + b.x1) / 2;
    const cy = (b.y0 + b.y1) / 2;
    const id = `clip${i}`;
    o.push(
      `<polygon points="${pts(scaled(poly, 1.05, 10, 16))}" fill="#0b1226" opacity="0.34" filter="url(#soft)"/>`,
    );
    // plate edge (side face) then deck
    o.push(
      `<polygon points="${pts(poly.map(([x, y]) => [x, y + 12] as Pt))}" fill="#3e4a62" stroke="${OUT}" stroke-width="4" stroke-linejoin="round"/>`,
    );
    o.push(`<clipPath id="${id}"><polygon points="${pts(poly)}"/></clipPath>`);
    o.push(`<polygon points="${pts(poly)}" fill="${T.metal}"/>`);
    o.push(`<g clip-path="url(#${id})">`);
    for (let x = b.x0; x < b.x1; x += 22)
      o.push(`<path d="M${f(x)} ${f(b.y0)} V${f(b.y1)}" stroke="${T.metalLight}" stroke-width="2" opacity="0.4"/>`);
    for (let y = b.y0; y < b.y1; y += 22)
      o.push(`<path d="M${f(b.x0)} ${f(y)} H${f(b.x1)}" stroke="${T.metalLight}" stroke-width="2" opacity="0.4"/>`);
    // lit top-left, shaded bottom-right
    o.push(`<polygon points="${pts([[b.x0, b.y0], [b.x1, b.y0], [b.x0 + 60, b.y0 + 30], [b.x0 + 14, b.y1]])}" fill="#fff" opacity="0.1"/>`);
    o.push(`<polygon points="${pts([[b.x1, b.y0 + 20], [b.x1, b.y1], [b.x0 + 90, b.y1], [b.x1 - 40, b.y1 - 40]])}" fill="#0b1226" opacity="0.2"/>`);
    // hazard bands
    for (const by of [b.y0, b.y1 - 14]) {
      o.push(`<rect x="${f(b.x0)}" y="${f(by)}" width="${f(b.x1 - b.x0)}" height="14" fill="#f5c518"/>`);
      for (let x = b.x0 - 10; x < b.x1; x += 26)
        o.push(`<polygon points="${pts([[x, by + 14], [x + 13, by + 14], [x + 26, by], [x + 13, by]])}" fill="${OUT}" opacity="0.85"/>`);
    }
    // storage tanks (3-tone)
    for (const [fx, fy, r] of [[0.2, 0.52, 32], [0.8, 0.5, 28]] as const) {
      const tx = b.x0 + (b.x1 - b.x0) * fx;
      const ty = b.y0 + (b.y1 - b.y0) * fy;
      o.push(`<circle cx="${f(tx + 4)}" cy="${f(ty + 6)}" r="${r}" fill="#0b1226" opacity="0.28"/>`);
      o.push(`<circle cx="${f(tx)}" cy="${f(ty)}" r="${r}" fill="#dfe6ee" stroke="${OUT}" stroke-width="4"/>`);
      o.push(`<path d="M${f(tx + r * 0.2)} ${f(ty + r * 0.95)} A${r - 2} ${r - 2} 0 0 0 ${f(tx + r * 0.95)} ${f(ty - r * 0.2)} L${f(tx + r * 0.5)} ${f(ty + r * 0.1)} Z" fill="#aab9cf" opacity="0.9"/>`);
      o.push(`<circle cx="${f(tx)}" cy="${f(ty)}" r="${r - 11}" fill="none" stroke="${T.metalLight}" stroke-width="3"/>`);
      o.push(`<path d="M${f(tx - r + 6)} ${f(ty - 6)} A${r - 6} ${r - 6} 0 0 1 ${f(tx - 6)} ${f(ty - r + 6)}" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>`);
      o.push(`<g class="glow"><circle cx="${f(tx)}" cy="${f(ty)}" r="7" fill="${C.amber}" stroke="${OUT}" stroke-width="2.5"/><circle cx="${f(tx - 2)}" cy="${f(ty - 2)}" r="2.2" fill="#fff"/></g>`);
    }
    // derrick: braced frame with a glowing core
    o.push(`<rect x="${f(cx - 32)}" y="${f(cy - 32)}" width="64" height="64" fill="${T.rockLight}" stroke="${OUT}" stroke-width="4"/>`);
    o.push(`<rect x="${f(cx + 14)}" y="${f(cy - 28)}" width="14" height="60" fill="${T.rockDark}" opacity="0.5"/>`);
    o.push(`<path d="M${f(cx - 32)} ${f(cy - 32)} L${f(cx + 32)} ${f(cy + 32)} M${f(cx + 32)} ${f(cy - 32)} L${f(cx - 32)} ${f(cy + 32)}" stroke="${OUT}" stroke-width="3"/>`);
    o.push(`<g class="glow"><circle cx="${f(cx)}" cy="${f(cy)}" r="30" fill="url(#lampOrb)"/><circle cx="${f(cx)}" cy="${f(cy)}" r="11" fill="${pal.team.orange}" stroke="${OUT}" stroke-width="4"/><circle cx="${f(cx - 3)}" cy="${f(cy - 3)}" r="3.5" fill="#fff"/></g>`);
    o.push(`</g>`);
    o.push(`<polygon points="${pts(poly)}" fill="none" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`);
    // rim highlight on the top-left edges
    o.push(`<path d="M${f(poly[3]![0] + 4)} ${f(poly[3]![1] - 4)} L${f(poly[0]![0] + 4)} ${f(poly[0]![1] + 4)} L${f(poly[1]![0] - 4)} ${f(poly[1]![1] + 4)}" fill="none" stroke="#dfe9f7" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity="0.8"/>`);
    // bolts on the plate corners
    for (const [px, py] of poly)
      o.push(`<circle cx="${f(px + (px < cx ? 9 : -9))}" cy="${f(py + (py < cy ? 9 : -9))}" r="4.5" fill="#c9d3ea" stroke="${OUT}" stroke-width="2"/>`);
  }
});

// ---- mine mouth at the lane start: rock cliff, hazard ring, glowing shaft ------------------------------
{
  const sy = SY;
  o.push(`<circle cx="0" cy="${f(sy)}" r="210" fill="url(#mouthGlow)"/>`);
  // cliff mass around the mouth
  o.push(
    `<ellipse cx="0" cy="${f(sy + 12)}" rx="140" ry="122" fill="#0b1226" opacity="0.32" filter="url(#soft)"/>`,
  );
  o.push(
    `<path d="M0 ${f(sy - 112)} Q70 ${f(sy - 108)} 112 ${f(sy - 58)} Q132 ${f(sy)} 112 ${f(sy + 58)} Q70 ${f(sy + 108)} 0 ${f(sy + 112)} Z" fill="${C.rockSideDark}" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`,
  );
  o.push(
    `<path d="M0 ${f(sy - 104)} Q64 ${f(sy - 100)} 104 ${f(sy - 54)} Q120 ${f(sy - 20)} 114 ${f(sy - 6)} L0 ${f(sy - 20)} Z" fill="${C.rockSide}"/>`,
  );
  o.push(
    `<path d="M10 ${f(sy - 100)} Q60 ${f(sy - 94)} 98 ${f(sy - 52)}" fill="none" stroke="${C.rockTopLight}" stroke-width="4" stroke-linecap="round"/>`,
  );
  for (const [x1, y1, x2, y2] of [[96, -70, 120, -40], [100, 30, 124, 60], [70, 84, 86, 106]] as const)
    o.push(
      `<path d="M${x1} ${f(sy + y1)} L${x2} ${f(sy + y2)}" stroke="${OUT}" stroke-width="3" stroke-linecap="round" opacity="0.6"/>`,
    );
  // hazard ring
  o.push(
    `<path d="M0 ${f(sy - 90)} A90 90 0 0 1 0 ${f(sy + 90)} Z" fill="#f5c518" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`,
  );
  for (let k = -5; k <= 5; k++) {
    const a0 = k * 0.27 - 0.1;
    const a1 = a0 + 0.14;
    o.push(
      `<path d="M${f(Math.cos(a0) * 74)} ${f(sy + Math.sin(a0) * 74)} L${f(Math.cos(a0) * 88)} ${f(sy + Math.sin(a0) * 88)} L${f(Math.cos(a1) * 88)} ${f(sy + Math.sin(a1) * 88)} L${f(Math.cos(a1) * 74)} ${f(sy + Math.sin(a1) * 74)} Z" fill="${OUT}" opacity="0.85"/>`,
    );
  }
  o.push(
    `<path d="M0 ${f(sy - 74)} A74 74 0 0 1 0 ${f(sy + 74)} Z" fill="${T.metal}" stroke="${OUT}" stroke-width="4" stroke-linejoin="round"/>`,
  );
  o.push(
    `<path d="M0 ${f(sy - 66)} A66 66 0 0 1 ${f(Math.cos(0.6) * 66)} ${f(sy - Math.sin(0.6) * 66)}" fill="none" stroke="${T.metalLight}" stroke-width="3" stroke-linecap="round"/>`,
  );
  o.push(
    `<path d="M0 ${f(sy - 58)} A58 58 0 0 1 0 ${f(sy + 58)} Z" fill="${T.shaft}" stroke="${T.rockLight}" stroke-width="4"/>`,
  );
  o.push(`<circle cx="2" cy="${f(sy)}" r="60" fill="url(#mouthGlow)"/>`);
  o.push(`<path d="M0 ${f(sy - 38)} A38 38 0 0 1 0 ${f(sy + 38)}" fill="#5a2a3a" opacity="0.85"/>`);
  o.push(`<path d="M0 ${f(sy - 22)} A22 22 0 0 1 0 ${f(sy + 22)}" fill="#8a2f3a" opacity="0.9"/>`);
  // glowing lamps and eyes
  o.push(`<g class="glow">`);
  for (let k = -3; k <= 3; k++) {
    const a = k * 0.42;
    const x = Math.cos(a) * 66;
    const y = sy + Math.sin(a) * 66;
    o.push(
      `<circle cx="${f(x)}" cy="${f(y)}" r="16" fill="url(#lampOrb)"/><circle cx="${f(x)}" cy="${f(y)}" r="6.5" fill="${k % 2 === 0 ? C.lamp : C.amberLight}" stroke="${OUT}" stroke-width="2.5"/><circle cx="${f(x - 1.5)}" cy="${f(y - 1.5)}" r="2" fill="#fff"/>`,
    );
  }
  o.push(
    `<circle cx="30" cy="${f(sy - 12)}" r="5" fill="#ff4f6a" stroke="${OUT}" stroke-width="2"/><circle cx="30" cy="${f(sy + 12)}" r="5" fill="#ff4f6a" stroke="${OUT}" stroke-width="2"/><circle cx="29" cy="${f(sy - 13)}" r="1.8" fill="#fff"/><circle cx="29" cy="${f(sy + 11)}" r="1.8" fill="#fff"/>`,
  );
  o.push(`</g>`);
  // spilled rubble and ore at the foot
  for (const [rx, ry, rr] of [[104, -80, 9], [124, -26, 7], [118, 40, 10], [96, 92, 8], [128, 12, 6]] as const)
    o.push(rockSvg(rx, sy + ry, rr, rr % 2 === 0));
  o.push(crystalSvg(112, sy + 76, 0.7));
}

// ---- colony core + gate at the lane end ----------------------------------------------------------------
const gateTop = EY - 62;
drawExitGate(o, pal, W, {
  exitsY: [EY],
  housingFill: T.metal ?? '#6c7a8c',
  ringFill: pal.team.orange ?? '#ff9a3c',
});
o.push(
  `<path d="M${W - 190} ${f(gateTop + 8)} H${W - 28}" stroke="#c9d3ea" stroke-width="3" stroke-linecap="round" opacity="0.7"/>`,
);
o.push(`<g class="glow"><circle cx="${W - 78}" cy="${f(EY)}" r="60" fill="url(#cyanSpill)" opacity="0.7"/></g>`);
// radar dish above the gate, on a short strut (3-tone, glowing feed)
{
  const [dx, dy] = [W - 84, gateTop - 68];
  o.push(`<ellipse cx="${f(dx + 8)}" cy="${f(dy + 14)}" rx="64" ry="60" fill="#0b1226" opacity="0.3" filter="url(#soft)"/>`);
  o.push(`<path d="M${f(dx)} ${f(dy + 40)} L${f(dx)} ${f(gateTop)}" stroke="${OUT}" stroke-width="16" stroke-linecap="round"/>`);
  o.push(`<path d="M${f(dx)} ${f(dy + 40)} L${f(dx)} ${f(gateTop)}" stroke="${pal.team.whiteShade}" stroke-width="9" stroke-linecap="round"/>`);
  o.push(`<circle cx="${f(dx)}" cy="${f(dy)}" r="58" fill="${pal.team.orange}" stroke="${OUT}" stroke-width="5"/>`);
  o.push(`<path d="M${f(dx + 10)} ${f(dy + 56)} A57 57 0 0 0 ${f(dx + 56)} ${f(dy + 6)} L${f(dx + 36)} ${f(dy + 4)} Z" fill="${pal.team.orangeDark}"/>`);
  o.push(`<path d="M${f(dx - 50)} ${f(dy - 22)} A55 55 0 0 1 ${f(dx - 14)} ${f(dy - 53)}" fill="none" stroke="#ffd29a" stroke-width="4" stroke-linecap="round"/>`);
  o.push(`<circle cx="${f(dx)}" cy="${f(dy)}" r="48" fill="${pal.team.white}" stroke="${OUT}" stroke-width="4"/>`);
  o.push(`<path d="M${f(dx + 12)} ${f(dy + 47)} A47 47 0 0 0 ${f(dx + 47)} ${f(dy + 8)} L${f(dx + 20)} ${f(dy + 6)} Z" fill="${pal.team.whiteShade}"/>`);
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3;
    o.push(`<path d="M${f(dx)} ${f(dy)} L${f(dx + Math.cos(a) * 48)} ${f(dy + Math.sin(a) * 48)}" stroke="${OUT}" stroke-width="3"/>`);
  }
  o.push(`<g class="glow"><circle cx="${f(dx)}" cy="${f(dy)}" r="34" fill="url(#cyanSpill)"/><circle cx="${f(dx)}" cy="${f(dy)}" r="22" fill="${pal.team.cyan}" stroke="${OUT}" stroke-width="4"/><circle cx="${f(dx)}" cy="${f(dy)}" r="11" fill="${pal.team.cyanLight}"/><circle cx="${f(dx - 4)}" cy="${f(dy - 4)}" r="4" fill="#fff"/></g>`);
}

grade(o, W, H, '#ffd9a0', '#c9722f');
drawGateKeepOut(o, gatePolys); // invisible: placement keep-out over the exit gate
o.push(`</svg>`);
writeFileSync(resolve(root, 'assets/svg/maps/bg-dustfall-mine.svg'), o.join('\n') + '\n');
console.log('wrote assets/svg/maps/bg-dustfall-mine.svg');
