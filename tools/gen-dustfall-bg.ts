/**
 * Generates assets/svg/maps/bg-dustfall-mine.svg (1280x900) from the lane + blocked polygons in
 * src/data/maps/dustfall-mine.json so the art can never drift from the sim geometry.
 *
 * Run: `npx tsx tools/gen-dustfall-bg.ts` (or `node tools/gen-dustfall-bg.ts` on Node >= 22.18).
 * Deterministic: decoration uses a seeded PRNG (never Math.random).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ao, FX_DEFS, grade, laneEdge, softPolyShadow } from './gen-common-bg.ts';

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
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = true;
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
  if (x > W - 120 && y > 600) return false;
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

const o: string[] = [];
o.push(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`,
);
o.push(`<defs>
  ${FX_DEFS}
  <radialGradient id="glow" cx="50%" cy="45%" r="75%"><stop offset="0" stop-color="#ffe3a8" stop-opacity="0.55"/><stop offset="1" stop-color="#c9722f" stop-opacity="0.35"/></radialGradient>
  <linearGradient id="hazard" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${T.rockDark}"/><stop offset="1" stop-color="${T.shaft}"/></linearGradient>
</defs>`);
o.push(`<rect width="${W}" height="${H}" fill="${T.sand}"/>`);

// dunes + speckle
for (let i = 0; i < 38; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  const rx = 50 + rnd() * 90;
  const ry = 14 + rnd() * 26;
  if (!clear(x, y, 20)) continue;
  const light = rnd() > 0.5;
  o.push(
    `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(rx)}" ry="${f(ry)}" fill="${light ? T.sandLight : T.sandDark}" opacity="0.45"/>`,
  );
  o.push(
    `<path d="M${f(x - rx * 0.6)} ${f(y)} Q${f(x)} ${f(y - ry * 0.7)} ${f(x + rx * 0.6)} ${f(y)}" fill="none" stroke="${T.sandDark}" stroke-width="2" stroke-linecap="round" opacity="0.5"/>`,
  );
}
o.push(`<rect width="${W}" height="${H}" fill="url(#glow)"/>`);
for (let i = 0; i < 220; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  if (!clear(x, y, 4)) continue;
  o.push(
    `<circle cx="${f(x)}" cy="${f(y)}" r="${f(1.5 + rnd() * 2.5)}" fill="${rnd() > 0.5 ? T.sandDark : T.sandLight}" opacity="0.8"/>`,
  );
}
// small rocks and scrub
for (let i = 0; i < 46; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  const r = 6 + rnd() * 7;
  if (!clear(x, y, r + 3)) continue;
  ao(o, x, y + r * 0.2, r);
  o.push(
    `<polygon points="${pts([
      [x - r, y + r * 0.4],
      [x - r * 0.4, y - r * 0.7],
      [x + r * 0.6, y - r * 0.5],
      [x + r, y + r * 0.3],
      [x + r * 0.2, y + r * 0.8],
    ])}" fill="${T.rock}" stroke="${OUT}" stroke-width="2.5" stroke-linejoin="round"/>`,
  );
}

// props with variety: cacti, bleached ribs, ore crystals (extra seeded pass, after the rocks)
for (let i = 0; i < 60; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  const kind = i % 3;
  if (!clear(x, y, 20)) continue;
  if (kind === 0) {
    // cactus: trunk + two arms, rim light on the left
    ao(o, x, y + 12, 12);
    o.push(
      `<g stroke="${OUT}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" fill="#6fae4a"><rect x="${f(x - 5)}" y="${f(y - 18)}" width="10" height="32" rx="5"/><path d="M${f(x - 5)} ${f(y - 2)} h-7 v-9 M${f(x + 5)} ${f(y + 2)} h7 v-11" fill="none" stroke-width="7"/></g>`,
    );
    o.push(
      `<path d="M${f(x - 2)} ${f(y - 12)} v18" stroke="#a6d982" stroke-width="2.5" stroke-linecap="round"/>`,
    );
  } else if (kind === 1) {
    // bleached ribs
    ao(o, x, y + 6, 14, 0.7);
    for (let k = -2; k <= 2; k++)
      o.push(
        `<path d="M${f(x + k * 6)} ${f(y + 8)} q${f(k * 2)} -16 ${f(k * 3 + 6)} -12" fill="none" stroke="${OUT}" stroke-width="6" stroke-linecap="round"/><path d="M${f(x + k * 6)} ${f(y + 8)} q${f(k * 2)} -16 ${f(k * 3 + 6)} -12" fill="none" stroke="#f4ead2" stroke-width="3" stroke-linecap="round"/>`,
      );
  } else {
    // ore crystals
    ao(o, x, y + 6, 12);
    o.push(
      `<g stroke="${OUT}" stroke-width="2.5" stroke-linejoin="round"><polygon points="${pts([
        [x - 12, y + 8],
        [x - 7, y - 10],
        [x - 1, y + 8],
      ])}" fill="#ff9a3c"/><polygon points="${pts([
        [x - 2, y + 9],
        [x + 4, y - 16],
        [x + 11, y + 9],
      ])}" fill="#ffc46b"/></g><path d="M${f(x + 3)} ${f(y - 8)} v10" stroke="#fff4d0" stroke-width="2" stroke-linecap="round"/>`,
    );
  }
}

// path: shadow, border, surface, centre strip, tread dashes, direction chevrons
const d = `M${lane.points.map(([x, y]) => `${f(x)} ${f(y)}`).join(' L')}`;
const stroke = (w: number, col: string | undefined, extra = ''): string =>
  `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="butt" ${extra}/>`;
o.push(stroke(PATH_BORDER_W + 8, '#000', 'opacity="0.14" transform="translate(0 5)"'));
o.push(stroke(PATH_BORDER_W, T.pathBorder));
o.push(stroke(PATH_W, T.path));
o.push(stroke(PATH_W - 20, T.pathLight, 'opacity="0.6"'));
o.push(stroke(3, T.pathBorder, 'stroke-dasharray="14 18" opacity="0.45"'));
for (let i = 0; i + 1 < lane.points.length; i++) {
  const a = lane.points[i]!;
  const b = lane.points[i + 1]!;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const ang = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
  for (let s = 110; s < len - 60; s += 150) {
    const x = a[0] + ((b[0] - a[0]) * s) / len;
    const y = a[1] + ((b[1] - a[1]) * s) / len;
    o.push(
      `<path d="M-7 -9 L5 0 L-7 9" transform="translate(${f(x)} ${f(y)}) rotate(${f(ang)})" fill="none" stroke="${T.pathBorder}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" opacity="0.5"/>`,
    );
  }
}

laneEdge(o, lane, rnd, {
  kind: 'pebble',
  stone: T.rock ?? '#c98a4b',
  stoneLight: T.rockLight ?? '#e0b080',
  outline: OUT,
  rut: T.pathBorder ?? '#6b3f1e',
});

// blocked areas: two mesas, one mining rig (any extra polygons repeat the mesa style)
map.blocked.forEach((poly, i) => {
  const isRig = i === map.blocked.length - 1;
  softPolyShadow(o, poly);
  if (!isRig) {
    o.push(
      `<polygon points="${pts(poly)}" fill="${T.rockDark}" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`,
    );
    o.push(
      `<polygon points="${pts(scaled(poly, 0.9, 0, -4))}" fill="${T.rock}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`,
    );
    o.push(
      `<polygon points="${pts(scaled(poly, 0.72, 0, -8))}" fill="${T.rockLight}" stroke="${T.rockDark}" stroke-width="3" stroke-linejoin="round"/>`,
    );
    const b = bbox(poly);
    for (let k = 1; k <= 2; k++) {
      const y = b.y0 + (b.y1 - b.y0) * (0.35 + k * 0.17);
      o.push(
        `<path d="M${f(b.x0 + 40)} ${f(y)} Q${f((b.x0 + b.x1) / 2)} ${f(y - 8)} ${f(b.x1 - 40)} ${f(y + 3)}" fill="none" stroke="${T.rockDark}" stroke-width="3" stroke-linecap="round" opacity="0.6"/>`,
      );
    }
  } else {
    const b = bbox(poly);
    const cx = (b.x0 + b.x1) / 2;
    const cy = (b.y0 + b.y1) / 2;
    const id = `clip${i}`;
    o.push(`<clipPath id="${id}"><polygon points="${pts(poly)}"/></clipPath>`);
    o.push(`<polygon points="${pts(poly)}" fill="${T.metal}"/>`);
    o.push(`<g clip-path="url(#${id})">`);
    for (let x = b.x0; x < b.x1; x += 22)
      o.push(
        `<path d="M${f(x)} ${f(b.y0)} V${f(b.y1)}" stroke="${T.metalLight}" stroke-width="2" opacity="0.5"/>`,
      );
    for (let y = b.y0; y < b.y1; y += 22)
      o.push(
        `<path d="M${f(b.x0)} ${f(y)} H${f(b.x1)}" stroke="${T.metalLight}" stroke-width="2" opacity="0.5"/>`,
      );
    o.push(
      `<rect x="${f(b.x0)}" y="${f(b.y0)}" width="${f(b.x1 - b.x0)}" height="14" fill="${pal.team.orange}" opacity="0.9"/>`,
    );
    o.push(
      `<rect x="${f(b.x0)}" y="${f(b.y1 - 14)}" width="${f(b.x1 - b.x0)}" height="14" fill="${pal.team.orange}" opacity="0.9"/>`,
    );
    // storage tanks
    for (const [fx, fy, r] of [
      [0.22, 0.5, 30],
      [0.78, 0.48, 26],
    ] as const) {
      const tx = b.x0 + (b.x1 - b.x0) * fx;
      const ty = b.y0 + (b.y1 - b.y0) * fy;
      o.push(
        `<circle cx="${f(tx)}" cy="${f(ty)}" r="${r}" fill="#dfe6ee" stroke="${OUT}" stroke-width="4"/>`,
      );
      o.push(
        `<circle cx="${f(tx)}" cy="${f(ty)}" r="${r - 10}" fill="none" stroke="${T.metalLight}" stroke-width="3"/>`,
      );
      o.push(`<circle cx="${f(tx - 6)}" cy="${f(ty - 6)}" r="5" fill="#fff" opacity="0.8"/>`);
    }
    // derrick: square frame with cross bracing
    o.push(
      `<rect x="${f(cx - 30)}" y="${f(cy - 30)}" width="60" height="60" fill="${T.rockLight}" stroke="${OUT}" stroke-width="4"/>`,
    );
    o.push(
      `<path d="M${f(cx - 30)} ${f(cy - 30)} L${f(cx + 30)} ${f(cy + 30)} M${f(cx + 30)} ${f(cy - 30)} L${f(cx - 30)} ${f(cy + 30)}" stroke="${OUT}" stroke-width="3"/>`,
    );
    o.push(
      `<circle cx="${f(cx)}" cy="${f(cy)}" r="11" fill="${pal.team.orange}" stroke="${OUT}" stroke-width="4"/>`,
    );
    o.push(`</g>`);
    o.push(
      `<polygon points="${pts(poly)}" fill="none" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`,
    );
  }
});

// mine entrance at the lane start (shaft rim half-disc against the left edge)
const [sx, sy] = lane.points[0]!;
o.push(
  `<path d="M0 ${f(sy - 82)} A82 82 0 0 1 0 ${f(sy + 82)} Z" fill="url(#hazard)" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`,
);
o.push(
  `<path d="M0 ${f(sy - 66)} A66 66 0 0 1 0 ${f(sy + 66)} Z" fill="${T.shaft}" stroke="${T.rockLight}" stroke-width="4"/>`,
);
for (let k = -3; k <= 3; k++) {
  const a = k * 0.42;
  const x = Math.cos(a) * 74;
  const y = sy + Math.sin(a) * 74;
  o.push(
    `<rect x="${f(x - 7)}" y="${f(y - 7)}" width="14" height="14" rx="3" fill="${k % 2 === 0 ? pal.team.orange : '#1b2233'}" stroke="${OUT}" stroke-width="2.5"/>`,
  );
}
o.push(`<path d="M0 ${f(sy - 40)} A40 40 0 0 1 0 ${f(sy + 40)}" fill="#3a2a4a" opacity="0.8"/>`);
o.push(
  `<g fill="#ff4f6a"><circle cx="30" cy="${f(sy - 12)}" r="3"/><circle cx="30" cy="${f(sy + 12)}" r="3"/></g>`,
);
void sx;

// colony core + gate at the lane end
const [ex, ey] = lane.points[lane.points.length - 1]!;
const gx = ex - 40;
o.push(
  `<rect x="${f(gx - 42)}" y="${f(ey - 62)}" width="${f(W - gx + 42)}" height="124" rx="14" fill="${T.metal}" stroke="${OUT}" stroke-width="4"/>`,
);
o.push(
  `<path d="M${f(gx - 42)} ${f(ey)} H${W}" stroke="${pal.team.cyan}" stroke-width="3" stroke-dasharray="10 10" opacity="0.8"/>`,
);
for (const s of [-1, 1]) {
  const py = ey + s * 58;
  o.push(
    `<rect x="${f(gx - 22)}" y="${f(py - 22)}" width="44" height="44" rx="10" fill="${pal.team.white}" stroke="${OUT}" stroke-width="4"/>`,
  );
  o.push(
    `<circle cx="${f(gx)}" cy="${f(py)}" r="11" fill="${pal.team.cyan}" stroke="${OUT}" stroke-width="3"/>`,
  );
  o.push(`<circle cx="${f(gx - 3)}" cy="${f(py - 3)}" r="3" fill="#fff"/>`);
}
const [dx, dy] = [ex - 55, ey - 120];
o.push(
  `<path d="M${f(dx)} ${f(dy + 40)} L${f(gx)} ${f(ey - 80)}" stroke="${OUT}" stroke-width="16" stroke-linecap="round"/>`,
);
o.push(
  `<path d="M${f(dx)} ${f(dy + 40)} L${f(gx)} ${f(ey - 80)}" stroke="${pal.team.whiteShade}" stroke-width="9" stroke-linecap="round"/>`,
);
o.push(
  `<circle cx="${f(dx)}" cy="${f(dy)}" r="58" fill="${pal.team.orange}" stroke="${OUT}" stroke-width="5"/>`,
);
o.push(
  `<circle cx="${f(dx)}" cy="${f(dy)}" r="48" fill="${pal.team.white}" stroke="${OUT}" stroke-width="4"/>`,
);
for (let k = 0; k < 6; k++) {
  const a = (k * Math.PI) / 3;
  o.push(
    `<path d="M${f(dx)} ${f(dy)} L${f(dx + Math.cos(a) * 48)} ${f(dy + Math.sin(a) * 48)}" stroke="${OUT}" stroke-width="3"/>`,
  );
}
o.push(
  `<circle cx="${f(dx)}" cy="${f(dy)}" r="22" fill="${pal.team.cyan}" stroke="${OUT}" stroke-width="4"/>`,
);
o.push(`<circle cx="${f(dx)}" cy="${f(dy)}" r="11" fill="${pal.team.cyanLight}"/>`);
o.push(`<circle cx="${f(dx - 4)}" cy="${f(dy - 4)}" r="4" fill="#fff"/>`);

grade(o, W, H, '#ffd9a0', '#c9722f');
o.push(`</svg>`);
writeFileSync(resolve(root, 'assets/svg/maps/bg-dustfall-mine.svg'), o.join('\n') + '\n');
console.log('wrote assets/svg/maps/bg-dustfall-mine.svg');
