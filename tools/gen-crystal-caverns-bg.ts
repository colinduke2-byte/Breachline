/**
 * Generates assets/svg/maps/bg-crystal-caverns.svg (1280x900) from src/data/maps/crystal-caverns.json.
 * Run: `node tools/gen-crystal-caverns-bg.ts`. Deterministic (seeded PRNG).
 * Glowing cave: two weaving ground lanes (they cross twice on purpose), crystal clusters on the
 * blocked polygons, Drone Bay pads as flat glowing slabs, cave mouths left and a resonance core right.
 * Wave 7 (P7-41): STYLE-v2 repaint. Layered cavern floor, raised rock ledges with lit tops and shadowed
 * sides, faceted 3-tone crystals with glow pools, mushroom and stalagmite clusters, worn path border with
 * cast shadow, detailed cave mouths and a lit resonance core. Geometry (path, pads, blockers) is unchanged.
 */
import {
  ao,
  bbox,
  centroid,
  distToPolyline,
  drawLane,
  drawPad,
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
  drawExitGate,
  exitKeepOut,
  drawGateKeepOut,
  type Pt,
} from './gen-common-bg.ts';

const map = loadMap('crystal-caverns');
const pal = loadPalette();
const OUT = pal.outline;
const { w: W, h: H } = map.size;
const C = {
  floor: '#332c5a',
  floorLight: '#41397a',
  floorDark: '#292349',
  path: '#7a74a2',
  pathLight: '#9d98c2',
  pathBorder: '#16122b',
  rock: '#544b82',
  rockLight: '#7a70ae',
  rockDark: '#352f58',
  rockDeep: '#262042',
  cyan: '#6fe3ff',
  cyanLight: '#c2f5ff',
  cyanDark: '#2a9bc4',
  violet: '#a77dff',
  violetLight: '#d3bcff',
  violetDark: '#6a43c4',
  pink: '#ff8ad8',
  pinkLight: '#ffd0f0',
  pinkDark: '#c4479e',
};
interface Tint {
  base: string;
  light: string;
  dark: string;
  glow: string;
}
const TINTS: Tint[] = [
  { base: C.cyan, light: C.cyanLight, dark: C.cyanDark, glow: 'cglow' },
  { base: C.violet, light: C.violetLight, dark: C.violetDark, glow: 'vglow' },
  { base: C.pink, light: C.pinkLight, dark: C.pinkDark, glow: 'pglow' },
];
const lanes = groundLanes(map);
const rnd = makeRnd(20261201);
const exitsY = [...new Set(lanes.map((l) => l.points[l.points.length - 1]![1]))];
const midY = (Math.min(...exitsY) + Math.max(...exitsY)) / 2;

// ---- raised rock ledges (pure decoration: buildable area is unchanged) --------------------------
interface Ledge {
  poly: Pt[];
  depth: number;
}
const ledges: Ledge[] = [
  { poly: [[440, 34], [600, 26], [770, 38], [785, 120], [700, 170], [540, 176], [450, 135]], depth: 18 },
  { poly: [[725, 722], [900, 708], [1060, 724], [1085, 800], [1000, 850], [820, 862], [735, 815]], depth: 20 },
  { poly: [[455, 748], [560, 740], [635, 756], [640, 820], [570, 858], [480, 852]], depth: 14 },
  { poly: [[22, 305], [105, 298], [135, 340], [132, 540], [100, 586], [24, 590]], depth: 16 },
  { poly: [[935, 32], [1050, 26], [1128, 50], [1135, 120], [1040, 150], [950, 142]], depth: 14 },
];
const keepOut = (x: number, y: number, r: number): boolean =>
  (x < 100 && lanes.some((l) => Math.abs(y - l.points[0]![1]) < 110)) ||
  exitKeepOut(W, [midY], 90)(x, y, 0) ||
  (x < 150 && (Math.abs(y - 210) < 80 || Math.abs(y - 700) < 80) && r >= 0);
// NOTE: gen-common-bg.ts `inPoly` sets `inside = true` instead of toggling, so it reports any point
// level with a polygon as inside it (see docs/requests.md). Local correct copies are used here.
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
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    d = Math.min(d, Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy)));
  }
  return d;
}
function edgeDist(px: number, py: number, poly: readonly Pt[]): number {
  let d = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    d = Math.min(d, Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy)));
  }
  return d;
}
const clearBase = (x: number, y: number, r: number): boolean => {
  for (const l of lanes)
    if (distToPolyline(x, y, l.points) < (l.halfWidth ?? 0) + 8 + r + 6) return false;
  if (keepOut(x, y, r)) return false;
  if ((map.padZones ?? []).some((q) => distToPoly(x, y, q) <= r + 6)) return false;
  return map.blocked.every((q) => distToPoly(x, y, q) > r + 6);
};
const offLedge = (x: number, y: number, r: number): boolean =>
  ledges.every((p) => !inPoly(x, y, p.poly) && distToPoly(x, y, p.poly) > r + p.depth + 10);
const clear = (x: number, y: number, r: number): boolean => offLedge(x, y, r) && clearBase(x, y, r);
const onLedge = (x: number, y: number, r: number): boolean =>
  ledges.some((p) => inPoly(x, y, scaled(p.poly, 0.84, 0, -p.depth * 0.2)) && edgeDist(x, y, p.poly) > r + 2) &&
  clearBase(x, y, r);

// sanity: ledges must not touch lanes, blockers or pads (their art is decoration only)
for (const [i, l] of ledges.entries()) {
  const ring: Pt[] = [...l.poly, ...l.poly.map(([x, y]) => [x, y + l.depth] as Pt)];
  for (const [x, y] of ring) {
    for (const ln of lanes)
      if (distToPolyline(x, y, ln.points) < (ln.halfWidth ?? 0) + 8)
        console.warn(`ledge ${i} too near lane at ${x},${y}`);
    for (const q of [...map.blocked, ...(map.padZones ?? [])])
      if (inPoly(x, y, q) || distToPoly(x, y, q) < 6) console.warn(`ledge ${i} touches blocker/pad at ${x},${y}`);
  }
}

function raised(o: string[], poly: readonly Pt[], depth: number): void {
  const n = poly.length;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % n]!;
    area += a[0] * b[1] - b[0] * a[1];
  }
  const sgn = area > 0 ? 1 : -1;
  o.push(
    `<polygon points="${pts(scaled(poly, 1.05, depth * 0.6 + 6, depth + 10))}" fill="#0b0a1c" opacity="0.4" filter="url(#soft)"/>`,
  );
  const edges = poly.map((a, i) => {
    const b = poly[(i + 1) % n]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return { a, b, nx: (sgn * (b[1] - a[1])) / len, ny: (-sgn * (b[0] - a[0])) / len };
  });
  for (const e of edges) {
    o.push(
      `<polygon points="${pts([e.a, e.b, [e.b[0], e.b[1] + depth], [e.a[0], e.a[1] + depth]])}" fill="${e.nx > 0.3 ? C.rockDeep : C.rockDark}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`,
    );
    if (e.ny > 0.2)
      o.push(
        `<path d="M${f(e.a[0])} ${f(e.a[1] + depth * 0.5)} L${f(e.b[0])} ${f(e.b[1] + depth * 0.5)}" stroke="${C.rockDeep}" stroke-width="3" opacity="0.6"/>`,
      );
  }
  o.push(
    `<polygon points="${pts(poly)}" fill="${C.rock}" stroke="${OUT}" stroke-width="4" stroke-linejoin="round"/>`,
  );
  o.push(`<polygon points="${pts(scaled(poly, 0.9, -3, -3))}" fill="${C.rockLight}" opacity="0.3"/>`);
  for (const e of edges) {
    const lit = e.nx * -0.7 + e.ny * -0.7;
    const dark = e.nx * 0.7 + e.ny * 0.7;
    if (lit > 0.3)
      o.push(
        `<path d="M${f(e.a[0] - e.nx * 4)} ${f(e.a[1] - e.ny * 4)} L${f(e.b[0] - e.nx * 4)} ${f(e.b[1] - e.ny * 4)}" stroke="${C.rockLight}" stroke-width="3" stroke-linecap="round" opacity="0.9"/>`,
      );
    else if (dark > 0.3)
      o.push(
        `<path d="M${f(e.a[0] - e.nx * 4)} ${f(e.a[1] - e.ny * 4)} L${f(e.b[0] - e.nx * 4)} ${f(e.b[1] - e.ny * 4)}" stroke="${C.rockDeep}" stroke-width="3" stroke-linecap="round" opacity="0.45"/>`,
      );
  }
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

const o: string[] = [svgOpen(map)];
o.push(`<defs>
  ${FX_DEFS}
  <filter id="soft2" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="22"/></filter>
  <radialGradient id="cglow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="${C.cyanLight}" stop-opacity="0.8"/><stop offset="1" stop-color="${C.cyan}" stop-opacity="0"/></radialGradient>
  <radialGradient id="vglow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="${C.violetLight}" stop-opacity="0.75"/><stop offset="1" stop-color="${C.violet}" stop-opacity="0"/></radialGradient>
  <radialGradient id="pglow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="${C.pinkLight}" stop-opacity="0.7"/><stop offset="1" stop-color="${C.pink}" stop-opacity="0"/></radialGradient>
  <radialGradient id="cmid" cx="50%" cy="50%" r="70%"><stop offset="0" stop-color="#5a4fa8" stop-opacity="0.35"/><stop offset="1" stop-color="#1c1738" stop-opacity="0.3"/></radialGradient>
</defs>`);
o.push(`<rect width="${W}" height="${H}" fill="${C.floor}"/>`);

// ---- ground layer 1: big soft tonal patches ---------------------------------------------------
const tones = ['#3f3777', '#2c2650', '#4a4287', '#302a56', '#38306a', '#25203f'];
o.push('<g filter="url(#soft2)">');
for (let i = 0; i < 34; i++) {
  o.push(
    `<path d="${blob(rnd() * W, rnd() * H, 110 + rnd() * 150, 70 + rnd() * 110)}" fill="${tones[i % tones.length]}" opacity="${f(0.45 + rnd() * 0.25)}"/>`,
  );
}
o.push('</g>');
// layer 2: crisper mid-size patches
for (let i = 0; i < 46; i++) {
  o.push(
    `<path d="${blob(rnd() * W, rnd() * H, 40 + rnd() * 70, 25 + rnd() * 45)}" fill="${i % 2 ? C.floorDark : C.floorLight}" opacity="${f(0.2 + rnd() * 0.14)}"/>`,
  );
}
o.push(`<rect width="${W}" height="${H}" fill="url(#cmid)"/>`);

// layer 3: fine texture (specks, cracks, flagstone seams)
for (let i = 0; i < 520; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  o.push(
    `<circle cx="${f(x)}" cy="${f(y)}" r="${f(2.2 + rnd() * 1.4)}" fill="${rnd() > 0.5 ? '#231e41' : '#5e55a0'}" opacity="${f(0.35 + rnd() * 0.25)}"/>`,
  );
}
for (let i = 0; i < 70; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  if (!clear(x, y, 20)) continue;
  const a = rnd() * Math.PI * 2;
  const l1 = 12 + rnd() * 18;
  const mx = x + Math.cos(a) * l1;
  const my = y + Math.sin(a) * l1;
  o.push(
    `<path d="M${f(x)} ${f(y)} L${f(mx)} ${f(my)} L${f(mx + Math.cos(a + 0.8) * 12)} ${f(my + Math.sin(a + 0.8) * 12)} M${f(mx)} ${f(my)} L${f(mx + Math.cos(a - 0.9) * 9)} ${f(my + Math.sin(a - 0.9) * 9)}" fill="none" stroke="#1e1a38" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity="0.55"/>`,
  );
}

// ---- faceted 3-tone crystal shard (light from the top-left) ---------------------------------------
const shard = (x: number, y: number, h: number, wd: number, tilt: number, t: Tint): void => {
  const tx = x + tilt;
  const ty = y - h;
  const L: Pt = [x - wd, y];
  const R: Pt = [x + wd, y];
  const sl: Pt = [x - wd * 0.7, y - h * 0.72];
  const sr: Pt = [x + wd * 0.7, y - h * 0.72];
  const rx = x + tilt * 0.25;
  o.push(
    `<polygon points="${pts([L, sl, [tx, ty], sr, R])}" fill="${t.base}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`,
  );
  // shadow facet (right) and lit facet (left)
  o.push(`<polygon points="${pts([[rx, y], [tx, ty], sr, R])}" fill="${t.dark}"/>`);
  o.push(`<polygon points="${pts([[x - wd * 0.8, y - 2], sl, [tx, ty], [rx - wd * 0.15, y - h * 0.3]])}" fill="${t.light}" opacity="0.75"/>`);
  o.push(
    `<path d="M${f(rx)} ${f(y)} L${f(tx)} ${f(ty)}" stroke="${OUT}" stroke-width="2" stroke-linecap="round" opacity="0.6"/>`,
  );
};
const glowOf = (x: number, y: number, r: number, t: Tint, k = 1): void => {
  o.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="url(#${t.glow})" opacity="${k}"/>`);
};
const cluster = (x: number, y: number, t: Tint, size: number): void => {
  glowOf(x, y - 8 * size, 30 * size, t);
  ao(o, x, y, 10 * size);
  const n = 2 + Math.floor(rnd() * 3);
  for (let k = 0; k < n; k++) {
    const dx = (k - (n - 1) / 2) * 10 * size;
    shard(x + dx, y + (k % 2) * 3, (14 + rnd() * 18) * size, 5.5 * size, (rnd() - 0.5) * 8, t);
  }
  // white core dot on the tallest shard (glow part)
  o.push(`<circle cx="${f(x - 2 * size)}" cy="${f(y - 16 * size)}" r="${f(2.4 * size)}" fill="#fff" opacity="0.9"/>`);
};
const stalag = (x: number, y: number, h: number, wd: number): void => {
  ao(o, x, y, wd * 0.9);
  o.push(
    `<polygon points="${pts([[x - wd, y], [x - wd * 0.2, y - h], [x + wd * 0.35, y - h * 0.8], [x + wd, y]])}" fill="${C.rock}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`,
  );
  o.push(
    `<polygon points="${pts([[x + wd * 0.2, y], [x + wd * 0.1, y - h * 0.9], [x + wd * 0.35, y - h * 0.8], [x + wd, y]])}" fill="${C.rockDark}"/>`,
  );
  o.push(
    `<path d="M${f(x - wd * 0.7)} ${f(y - 3)} L${f(x - wd * 0.2)} ${f(y - h * 0.85)}" stroke="${C.rockLight}" stroke-width="3" stroke-linecap="round"/>`,
  );
};
const mushroom = (x: number, y: number, s: number, t: Tint): void => {
  glowOf(x, y - 6 * s, 20 * s, t, 0.8);
  o.push(
    `<rect x="${f(x - 2.4 * s)}" y="${f(y - 8 * s)}" width="${f(4.8 * s)}" height="${f(8 * s)}" rx="2" fill="${C.rockLight}" stroke="${OUT}" stroke-width="2"/>`,
  );
  o.push(
    `<path d="M${f(x - 8 * s)} ${f(y - 7 * s)} Q${f(x)} ${f(y - 20 * s)} ${f(x + 8 * s)} ${f(y - 7 * s)} Z" fill="${t.base}" stroke="${OUT}" stroke-width="2.5" stroke-linejoin="round"/>`,
  );
  o.push(`<path d="M${f(x - 5 * s)} ${f(y - 10 * s)} Q${f(x - 2 * s)} ${f(y - 15 * s)} ${f(x + 1 * s)} ${f(y - 14 * s)}" fill="none" stroke="${t.light}" stroke-width="2.5" stroke-linecap="round"/>`);
  o.push(`<circle cx="${f(x + 3 * s)}" cy="${f(y - 10 * s)}" r="${f(1.6 * s)}" fill="#fff"/>`);
};
const rubble = (x: number, y: number): void => {
  const n = 3 + Math.floor(rnd() * 3);
  for (let k = 0; k < n; k++) {
    const px = x + (rnd() - 0.5) * 28;
    const py = y + (rnd() - 0.5) * 16;
    const r = 4 + rnd() * 5;
    ao(o, px, py, r, 0.8);
    o.push(
      `<ellipse cx="${f(px)}" cy="${f(py)}" rx="${f(r * 1.3)}" ry="${f(r)}" fill="${C.rock}" stroke="${OUT}" stroke-width="2.5"/><ellipse cx="${f(px - r * 0.35)}" cy="${f(py - r * 0.35)}" rx="${f(r * 0.6)}" ry="${f(r * 0.35)}" fill="${C.rockLight}"/>`,
    );
  }
};

// ---- glow pools on the floor (cast by the big crystals), drawn under everything ----------------
const poolSpots: [number, number, number, number][] = [
  [470, 300, 150, 0],
  [470, 650, 150, 1],
  [1210, 140, 170, 2],
  [1195, 770, 170, 0],
  [850, 125, 120, 1],
  [910, 440, 90, 2],
  [655, 110, 120, 0],
  [880, 790, 130, 2],
  [60, 440, 110, 1],
  [300, 380, 90, 0],
];
for (const [x, y, r, t] of poolSpots) glowOf(x, y, r, TINTS[t]!, 0.55);

// ---- raised ledges (before props so props can sit on them) -----------------------------------
for (const p of ledges) {
  raised(o, p.poly, p.depth);
  const b = bbox(p.poly);
  const inner = scaled(p.poly, 0.88);
  for (let t = 0, k = 0; t < 400 && k < 36; t++) {
    const x = b.x0 + rnd() * (b.x1 - b.x0);
    const y = b.y0 + rnd() * (b.y1 - b.y0);
    if (!inPoly(x, y, inner)) continue;
    k++;
    o.push(
      `<circle cx="${f(x)}" cy="${f(y)}" r="${f(2.2 + rnd() * 1.4)}" fill="${k % 2 ? '#3d3566' : C.rockLight}" opacity="0.55"/>`,
    );
  }
}

// ---- ground props: clustered, not evenly sprinkled -------------------------------------------
type Prop = 'crystal' | 'stalag' | 'mush' | 'rubble';
const place = (kind: Prop, cx: number, cy: number, spread: number, n: number, okFn = clear): void => {
  for (let i = 0, k = 0; i < n * 8 && k < n; i++) {
    const x = cx + (rnd() - 0.5) * spread * 2;
    const y = cy + (rnd() - 0.5) * spread * 1.4;
    const r = kind === 'stalag' ? 18 : 14;
    if (x < 14 || x > W - 14 || y < 14 || y > H - 14 || !okFn(x, y, r)) continue;
    k++;
    const t = TINTS[Math.floor(rnd() * 3)]!;
    if (kind === 'crystal') cluster(x, y, t, 0.8 + rnd() * 0.6);
    else if (kind === 'stalag') stalag(x, y, 28 + rnd() * 24, 9 + rnd() * 5);
    else if (kind === 'mush') mushroom(x, y, 0.9 + rnd() * 0.5, TINTS[1 + (i % 2)]!);
    else rubble(x, y);
  }
};
// seed centres chosen over open floor between lanes and around the blockers
const spots: [number, number][] = [];
for (let gy = 60; gy < H; gy += 90)
  for (let gx = 60; gx < W - 120; gx += 100) {
    const x = gx + (rnd() - 0.5) * 50;
    const y = gy + (rnd() - 0.5) * 40;
    if (clear(x, y, 16)) spots.push([x, y]);
  }
spots.forEach(([x, y], i) => {
  const k = i % 6;
  if (k === 0) place('crystal', x, y, 26, 2);
  else if (k === 1) place('mush', x, y, 28, 4);
  else if (k === 2) place('stalag', x, y, 24, 2);
  else if (k === 3) place('rubble', x, y, 28, 2);
  else if (k === 4) place('crystal', x, y, 22, 1);
  else place('mush', x, y, 22, 3);
});
// props on the ledges
for (const p of ledges) {
  const [cx, cy] = centroid(p.poly);
  const b = bbox(p.poly);
  const sp = Math.max(b.x1 - b.x0, b.y1 - b.y0) * 0.4;
  place('crystal', cx, cy, sp, Math.max(3, Math.round(sp / 16)), onLedge);
  place('stalag', cx, cy, sp, Math.max(2, Math.round(sp / 36)), onLedge);
  place('mush', cx, cy, sp, Math.max(2, Math.round(sp / 40)), onLedge);
  place('rubble', cx, cy, sp, 2, onLedge);
}

// ---- path: glow spill, cast shadow, worn border, edge stones ------------------------------------
for (const l of lanes) {
  const hw = l.halfWidth ?? 0;
  const d = `M${l.points.map(([x, y]) => `${f(x)} ${f(y)}`).join(' L')}`;
  const st = (w: number, col: string, op: number, extra = ''): string =>
    `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linejoin="round" opacity="${op}" ${extra}/>`;
  o.push(st(2 * hw + 60, '#6a5cc4', 0.22, 'filter="url(#soft)"'));
  o.push(st(2 * hw + 28, '#0b0a1c', 0.3, 'transform="translate(3 6)" filter="url(#soft)"'));
}
for (const l of lanes) {
  drawLane(o, l, {
    border: C.pathBorder,
    surface: C.path,
    light: C.pathLight,
    detail: C.pathBorder,
  });
  laneEdge(o, l, rnd, {
    kind: 'pebble',
    stone: C.rock,
    stoneLight: C.rockLight,
    outline: OUT,
    rut: C.pathBorder,
    accent: C.cyan,
  });
  // loose chips and tiny crystal splinters spilling over the border
  const hw = l.halfWidth ?? 0;
  for (let i = 0; i + 1 < l.points.length; i++) {
    const a = l.points[i]!;
    const b = l.points[i + 1]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ux = (b[0] - a[0]) / len;
    const uy = (b[1] - a[1]) / len;
    for (let s = 14; s < len - 10; s += 26 + rnd() * 34) {
      const side = rnd() > 0.5 ? 1 : -1;
      const off = hw + 16 + rnd() * 12;
      const x = a[0] + ux * s - uy * side * off;
      const y = a[1] + uy * s + ux * side * off;
      if (!clearBase(x, y, 4) && !onLedge(x, y, 4)) continue;
      if (rnd() < 0.55) {
        o.push(
          `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(4 + rnd() * 3)}" ry="3.5" fill="${C.rock}" stroke="${OUT}" stroke-width="2"/><ellipse cx="${f(x - 1.5)}" cy="${f(y - 1.2)}" rx="2" ry="1.4" fill="${C.rockLight}"/>`,
        );
      } else {
        const t = TINTS[Math.floor(rnd() * 3)]!;
        shard(x, y + 4, 11 + rnd() * 6, 3.4, (rnd() - 0.5) * 4, t);
      }
    }
  }
}

// ---- crystal clusters on the blocked polygons: rock mound, lit facets, glow --------------------
map.blocked.forEach((poly, idx) => {
  const [cx, cy] = centroid(poly);
  const b = bbox(poly);
  const t = TINTS[idx % 3]!;
  softPolyShadow(o, poly);
  glowOf(cx, cy, Math.max(b.x1 - b.x0, b.y1 - b.y0) * 0.95, t);
  o.push(
    `<polygon points="${pts(poly)}" fill="${C.rockDark}" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`,
  );
  // lit upper-left inset and shaded lower-right lip
  o.push(`<polygon points="${pts(scaled(poly, 0.86, -2, -3))}" fill="${C.rock}" opacity="0.8"/>`);
  o.push(`<polygon points="${pts(scaled(poly, 0.6, -2, -3))}" fill="${C.rockLight}" opacity="0.25"/>`);
  const n = Math.max(4, Math.round(((b.x1 - b.x0) * (b.y1 - b.y0)) / 2600));
  const items: [number, number, number, number, number, Tint][] = [];
  for (let k = 0; k < n; k++) {
    const x = b.x0 + 14 + rnd() * (b.x1 - b.x0 - 28);
    const y = b.y0 + 24 + rnd() * (b.y1 - b.y0 - 30);
    items.push([x, y + 14, 34 + rnd() * 34, 9 + rnd() * 5, (rnd() - 0.5) * 14, rnd() < 0.7 ? t : TINTS[(idx + 1) % 3]!]);
  }
  items.sort((a, c2) => a[1] - c2[1]);
  for (const it of items) shard(...it);
  shard(cx, cy + 18, 64, 15, 4, t);
  o.push(`<circle cx="${f(cx - 4)}" cy="${f(cy - 24)}" r="4" fill="#fff" opacity="0.9"/>`);
});

// ---- Drone Bay pads: slabs with a glow ring --------------------------------------------------------
for (const poly of map.padZones ?? []) {
  const [cx, cy] = centroid(poly);
  glowOf(cx, cy, 80, TINTS[0]!, 0.6);
  drawPad(o, poly, {
    base: C.rockDark,
    deck: C.pathLight,
    mark: C.cyan,
    light: C.pink,
    outline: OUT,
  });
}

// ---- cave mouths on the left edge, one per ground lane ----------------------------------------------
for (const l of lanes) {
  const sy = l.points[0]![1];
  glowOf(34, sy, 120, TINTS[1]!, 0.8);
  o.push(
    `<path d="M0 ${f(sy - 80)} A80 80 0 0 1 0 ${f(sy + 80)} Z" fill="#0b0a1c" opacity="0.35" transform="translate(5 7)" filter="url(#soft)"/>`,
  );
  o.push(
    `<path d="M0 ${f(sy - 76)} A76 76 0 0 1 0 ${f(sy + 76)} Z" fill="${C.rock}" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`,
  );
  o.push(
    `<path d="M0 ${f(sy - 64)} A64 64 0 0 1 0 ${f(sy - 20)} L0 ${f(sy - 20)} Z" fill="${C.rockLight}" opacity="0.4"/>`,
  );
  o.push(
    `<path d="M0 ${f(sy - 54)} A54 54 0 0 1 0 ${f(sy + 54)} Z" fill="#0c0919" stroke="${C.violet}" stroke-width="4"/>`,
  );
  // stalactite teeth across the mouth
  for (const dy of [-38, -18, 6, 26, 42]) {
    const w2 = 7;
    const hh = 12 + ((dy * 7) % 5);
    o.push(
      `<polygon points="${pts([[0, sy + dy - w2], [hh + 6, sy + dy], [0, sy + dy + w2]])}" fill="${C.rockDark}" stroke="${OUT}" stroke-width="2.5" stroke-linejoin="round"/>`,
    );
  }
  o.push(
    `<circle cx="26" cy="${f(sy - 12)}" r="6" fill="${C.pink}"/><circle cx="26" cy="${f(sy + 12)}" r="6" fill="${C.pink}"/><circle cx="24.5" cy="${f(sy - 13.5)}" r="2" fill="#fff"/><circle cx="24.5" cy="${f(sy + 10.5)}" r="2" fill="#fff"/>`,
  );
  // rim crystals and boulders
  shard(70, sy - 76, 26, 6, -2, TINTS[1]!);
  shard(70, sy + 90, 26, 6, 2, TINTS[2]!);
  rubble(58, sy - 96);
  rubble(58, sy + 100);
}

// ---- resonance core on the right edge: a big cyan crystal on a stone plinth (G6 exit art) ------------
o.push(`<circle cx="${f(W - 78)}" cy="${f(midY)}" r="150" fill="url(#cglow)"/>`);
drawExitGate(o, pal, W, {
  exitsY: [midY],
  housingFill: C.rock,
  ringFill: C.cyan,
  halfH: 90,
  ring: false,
});
shard(W - 78, midY + 56, 120, 34, 0, TINTS[0]!);
shard(W - 118, midY + 58, 54, 14, -6, TINTS[1]!);
shard(W - 40, midY + 58, 46, 12, 5, TINTS[2]!);
o.push(`<circle cx="${f(W - 86)}" cy="${f(midY - 22)}" r="7" fill="#fff"/>`);

grade(o, W, H, '#b48cff', '#6fe3ff');
drawGateKeepOut(o, map.gate); // invisible: placement keep-out over the exit gate
writeSvg(o, 'assets/svg/maps/bg-crystal-caverns.svg');
