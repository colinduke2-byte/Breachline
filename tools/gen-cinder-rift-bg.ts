/**
 * Generates assets/svg/maps/bg-cinder-rift.svg (1280x900) from src/data/maps/cinder-rift.json.
 * Run: `node tools/gen-cinder-rift-bg.ts`. Deterministic (seeded PRNG).
 * Every blocked polygon is drawn as a lava pool (no-build); the pad zone is a basalt shelf; both
 * ground lanes merge at (250, 450) and share one causeway to the forge core on the right edge.
 * Wave 7 (P7-40): STYLE-v2 repaint. Layered warm basalt ground, raised basalt ridges, lava pools
 * with a lit obsidian rim and glow spill, worn path border with cast shadow, clustered props
 * (slag boulders, obsidian shards, fumaroles, forge debris), glowing spawn rifts and forge core.
 * Geometry (path, pads, blockers) is unchanged.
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
  drawPad,
  exitKeepOut,
  f,
  FX_DEFS,
  grade,
  groundLanes,
  laneEdge,
  loadMap,
  loadPalette,
  makeClear,
  makeRnd,
  pts,
  scaled,
  svgOpen,
  writeSvg,
  type Pt,
} from './gen-common-bg.ts';

/** Even-odd point-in-polygon (gen-common's inPoly never toggles, so concave tests misfire). */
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

const map = loadMap('cinder-rift');
const pal = loadPalette();
const OUT = pal.outline;
const { w: W, h: H } = map.size;
const C = {
  rock: '#4d3b3d',
  rockLight: '#66504f',
  rockDark: '#3a2c2f',
  path: '#8f7e76',
  pathLight: '#ad9a92',
  pathBorder: '#2a1f22',
  lava: '#ff6a2b',
  lavaHot: '#ffb23c',
  lavaCore: '#ffe27a',
  crust: '#2f2326',
  shelf: '#3a2e33',
  ember: '#ff8a3c',
  hull: '#6c7a8c',
  obsidian: '#3b2c44',
  obsidianLight: '#7d5e92',
  obsidianDark: '#241a2c',
};
const lanes = groundLanes(map);
const rnd = makeRnd(20261130);
const exitY = lanes[0]!.points[lanes[0]!.points.length - 1]![1];
const clearBase = makeClear(
  map,
  (x, y) =>
    (x < 100 && lanes.some((l) => Math.abs(y - l.points[0]![1]) < 110)) ||
    exitKeepOut(W, [exitY], 52)(x, y, 0),
);

// ---- raised terrain (pure decoration: buildable area is unchanged) -------------------------
interface Plateau {
  poly: Pt[];
  depth: number;
}
const PL = { top: '#6c5557', topLight: '#9a7a72', side: '#3d2c30', sideDark: '#271b20' };
const plateaus: Plateau[] = [
  { poly: [[300, 292], [500, 286], [535, 340], [505, 408], [330, 412], [286, 352]], depth: 16 },
  { poly: [[300, 492], [505, 490], [535, 548], [500, 612], [320, 616], [284, 556]], depth: 16 },
  { poly: [[1100, 46], [1240, 40], [1255, 130], [1235, 250], [1110, 256], [1090, 140]], depth: 16 },
  { poly: [[1095, 640], [1235, 650], [1255, 740], [1240, 850], [1110, 858], [1090, 750]], depth: 16 },
  { poly: [[150, 8], [420, 6], [450, 46], [160, 52]], depth: 8 },
  { poly: [[560, 8], [900, 6], [930, 44], [570, 50]], depth: 8 },
  { poly: [[340, 842], [640, 840], [660, 882], [350, 884]], depth: 8 },
  { poly: [[740, 842], [1000, 840], [1010, 882], [750, 884]], depth: 8 },
  { poly: [[24, 252], [208, 248], [218, 304], [44, 318]], depth: 12 },
  { poly: [[30, 600], [210, 590], [218, 648], [48, 660]], depth: 12 },
];
const offPlateau = (x: number, y: number, r: number): boolean =>
  plateaus.every((p) => !inPoly(x, y, p.poly) && distToPoly(x, y, p.poly) > r + p.depth + 10);
const clear = (x: number, y: number, r: number): boolean =>
  x < W - 60 && offPlateau(x, y, r) && clearBase(x, y, r);
const onPlateau = (x: number, y: number, r: number): boolean =>
  plateaus.some((p) => inPoly(x, y, scaled(p.poly, 0.8, 0, -p.depth * 0.3))) && clearBase(x, y, r);

function raised(o: string[], poly: readonly Pt[], depth: number, sw = 4): void {
  const c = PL;
  const n = poly.length;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % n]!;
    area += a[0] * b[1] - b[0] * a[1];
  }
  const sgn = area > 0 ? 1 : -1;
  o.push(
    `<polygon points="${pts(scaled(poly, 1.05, depth * 0.6 + 6, depth + 10))}" fill="#14090c" opacity="0.34" filter="url(#soft)"/>`,
  );
  const edges = poly.map((a, i) => {
    const b = poly[(i + 1) % n]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return { a, b, nx: (sgn * (b[1] - a[1])) / len, ny: (-sgn * (b[0] - a[0])) / len };
  });
  for (const e of edges) {
    o.push(
      `<polygon points="${pts([e.a, e.b, [e.b[0], e.b[1] + depth], [e.a[0], e.a[1] + depth]])}" fill="${e.nx > 0.3 ? c.sideDark : c.side}" stroke="${OUT}" stroke-width="${sw - 1}" stroke-linejoin="round"/>`,
    );
    if (e.ny > 0.2) {
      o.push(
        `<path d="M${f(e.a[0])} ${f(e.a[1] + depth * 0.55)} L${f(e.b[0])} ${f(e.b[1] + depth * 0.55)}" stroke="${c.sideDark}" stroke-width="2.5" opacity="0.55"/>`,
      );
    }
  }
  o.push(
    `<polygon points="${pts(poly)}" fill="${c.top}" stroke="${OUT}" stroke-width="${sw}" stroke-linejoin="round"/>`,
  );
  o.push(`<polygon points="${pts(scaled(poly, 0.9, -3, -3))}" fill="${c.topLight}" opacity="0.28"/>`);
  for (const e of edges) {
    const lit = e.nx * -0.7 + e.ny * -0.7;
    const dark = e.nx * 0.7 + e.ny * 0.7;
    if (lit > 0.3)
      o.push(
        `<path d="M${f(e.a[0] - e.nx * 4)} ${f(e.a[1] - e.ny * 4)} L${f(e.b[0] - e.nx * 4)} ${f(e.b[1] - e.ny * 4)}" stroke="${c.topLight}" stroke-width="3" stroke-linecap="round" opacity="0.85"/>`,
      );
    else if (dark > 0.3)
      o.push(
        `<path d="M${f(e.a[0] - e.nx * 4)} ${f(e.a[1] - e.ny * 4)} L${f(e.b[0] - e.nx * 4)} ${f(e.b[1] - e.ny * 4)}" stroke="${c.sideDark}" stroke-width="3" stroke-linecap="round" opacity="0.4"/>`,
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
  <radialGradient id="glow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ffb23c" stop-opacity="0.75"/><stop offset="1" stop-color="#ff6a2b" stop-opacity="0"/></radialGradient>
  <radialGradient id="spill" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ff8a3c" stop-opacity="0.5"/><stop offset="1" stop-color="#ff6a2b" stop-opacity="0"/></radialGradient>
  <radialGradient id="heat" cx="50%" cy="55%" r="80%"><stop offset="0" stop-color="#8a4a30" stop-opacity="0.3"/><stop offset="1" stop-color="#1a1014" stop-opacity="0.3"/></radialGradient>
  <radialGradient id="ventCore" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#fff2b0"/><stop offset="0.4" stop-color="#ffb23c"/><stop offset="1" stop-color="#ff6a2b" stop-opacity="0.2"/></radialGradient>
</defs>`);
o.push(`<rect width="${W}" height="${H}" fill="${C.rock}"/>`);

// ---- ground layer 1: big soft tonal patches ---------------------------------------------------
const tones = ['#42322f', '#5a4546', '#66504f', '#4a3638', '#6b4d44', '#3c2d31'];
o.push('<g filter="url(#soft2)">');
for (let i = 0; i < 34; i++) {
  o.push(
    `<path d="${blob(rnd() * W, rnd() * H, 110 + rnd() * 160, 70 + rnd() * 110)}" fill="${tones[i % tones.length]}" opacity="${f(0.42 + rnd() * 0.25)}"/>`,
  );
}
o.push('</g>');
// layer 2: crisper mid-size patches (basalt slabs and ash drifts)
for (let i = 0; i < 46; i++) {
  o.push(
    `<path d="${blob(rnd() * W, rnd() * H, 40 + rnd() * 70, 25 + rnd() * 45)}" fill="${i % 2 ? '#35272b' : '#7a625c'}" opacity="${f(0.16 + rnd() * 0.12)}"/>`,
  );
}
o.push(`<rect width="${W}" height="${H}" fill="url(#heat)"/>`);

// layer 3: fine texture (ash specks, gravel, clustered cinder flecks)
for (let i = 0; i < 520; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  o.push(
    `<circle cx="${f(x)}" cy="${f(y)}" r="${f(2.2 + rnd() * 1.4)}" fill="${rnd() > 0.5 ? '#2e2124' : '#8a7068'}" opacity="${f(0.3 + rnd() * 0.25)}"/>`,
  );
}
for (let i = 0; i < 80; i++) {
  const cx = rnd() * W;
  const cy = rnd() * H;
  const n = 3 + Math.floor(rnd() * 4);
  for (let k = 0; k < n; k++) {
    const x = cx + (rnd() - 0.5) * 50;
    const y = cy + (rnd() - 0.5) * 34;
    o.push(
      `<path d="M${f(x - 6)} ${f(y)} L${f(x - 2)} ${f(y - 8)} L${f(x + 1)} ${f(y - 1)} L${f(x + 4)} ${f(y - 9)} L${f(x + 6)} ${f(y)}" fill="none" stroke="#2e2124" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.6"/>`,
    );
  }
}

// ---- glow spill from the forge core (under everything else) ----------------------------------
o.push(`<circle cx="${W - 70}" cy="${exitY}" r="230" fill="url(#spill)"/>`);

// ---- raised basalt ridges ------------------------------------------------------------------------
for (const p of plateaus) {
  raised(o, p.poly, p.depth);
  const b = bbox(p.poly);
  const inner = scaled(p.poly, 0.88);
  for (let t = 0, k = 0; t < 400 && k < 60; t++) {
    const x = b.x0 + rnd() * (b.x1 - b.x0);
    const y = b.y0 + rnd() * (b.y1 - b.y0);
    if (!inPoly(x, y, inner)) continue;
    k++;
    o.push(
      `<circle cx="${f(x)}" cy="${f(y)}" r="${f(2.2 + rnd() * 1.3)}" fill="${k % 2 ? '#4a3739' : '#9a7a72'}" opacity="0.5"/>`,
    );
  }
  // one glowing fissure on each ridge top
  const [cx, cy] = centroid(p.poly);
  const span = Math.min(b.x1 - b.x0, 120) * 0.4;
  const d = `M${f(cx - span)} ${f(cy + 4)} l${f(span * 0.55)} -9 l${f(span * 0.45)} 10 l${f(span * 0.55)} -8 l${f(span * 0.45)} 7`;
  o.push(
    `<path d="${d}" fill="none" stroke="${C.crust}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>`,
    `<path d="${d}" fill="none" stroke="${C.lava}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`,
    `<path d="${d}" fill="none" stroke="${C.lavaHot}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" opacity="0.9"/>`,
  );
}

// ---- path: heat halo, scorched band, cast shadow, worn border, edge slag --------------------------
for (const l of lanes) {
  const hw = l.halfWidth ?? 0;
  const d = `M${l.points.map(([x, y]) => `${f(x)} ${f(y)}`).join(' L')}`;
  const st = (w: number, col: string, op: number, extra = ''): string =>
    `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linejoin="round" opacity="${op}" ${extra}/>`;
  o.push(st(2 * hw + 60, '#ff6a2b', 0.16, 'filter="url(#soft)"'));
  o.push(st(2 * hw + 16 + 16, '#2a1a1c', 0.55));
  o.push(st(2 * hw + 16 + 12, '#0b0608', 0.25, 'transform="translate(3 6)" filter="url(#soft)"'));
}
for (const l of lanes) {
  drawLane(o, l, {
    border: C.pathBorder,
    surface: C.path,
    light: C.pathLight,
    detail: C.pathBorder,
  });
  laneEdge(o, l, rnd, {
    kind: 'curb',
    stone: '#5a4648',
    stoneLight: '#9a7a72',
    outline: OUT,
    rut: C.pathBorder,
    accent: C.ember,
  });
  const hw = l.halfWidth ?? 0;
  for (let i = 0; i + 1 < l.points.length; i++) {
    const a = l.points[i]!;
    const b = l.points[i + 1]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ux = (b[0] - a[0]) / len;
    const uy = (b[1] - a[1]) / len;
    // loose slag chips and ash spilling over the border
    for (let s = 12; s < len - 10; s += 24 + rnd() * 30) {
      const side = rnd() > 0.5 ? 1 : -1;
      const off = hw + 14 + rnd() * 12;
      const x = a[0] + ux * s - uy * side * off;
      const y = a[1] + uy * s + ux * side * off;
      o.push(
        `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(4 + rnd() * 3)}" ry="3.5" fill="#6a5352" stroke="${OUT}" stroke-width="2"/><ellipse cx="${f(x - 1.5)}" cy="${f(y - 1.2)}" rx="2" ry="1.4" fill="#a0807a"/>`,
      );
    }
    // dust dabs on the surface
    for (let s = 20; s < len - 20; s += 40 + rnd() * 50) {
      const off = (rnd() - 0.5) * (hw * 1.1);
      const x = a[0] + ux * s - uy * off;
      const y = a[1] + uy * s + ux * off;
      o.push(
        `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(3 + rnd() * 3)}" ry="2.6" fill="#6f5d58" opacity="0.6"/>`,
      );
    }
  }
}

// forge lamps: orange glows just outside the lane borders
for (const l of lanes) {
  for (let i = 0; i + 1 < l.points.length; i++) {
    const a = l.points[i]!;
    const b = l.points[i + 1]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const nx = -(b[1] - a[1]) / len;
    const ny = (b[0] - a[0]) / len;
    for (let s = 160; s < len - 80; s += 240) {
      const x = a[0] + ((b[0] - a[0]) * s) / len + nx * 36;
      const y = a[1] + ((b[1] - a[1]) * s) / len + ny * 36;
      if (!lanes.every((m) => distToPolyline(x, y, m.points) > 32)) continue;
      if (!map.blocked.every((p) => p.every(([px, py]) => Math.hypot(px - x, py - y) > 20)))
        continue;
      o.push(`<circle cx="${f(x)}" cy="${f(y)}" r="26" fill="url(#glow)"/>`);
      o.push(
        `<ellipse cx="${f(x)}" cy="${f(y + 6)}" rx="10" ry="5" fill="#14090c" opacity="0.4"/>`,
        `<circle cx="${f(x)}" cy="${f(y)}" r="8" fill="${C.ember}" stroke="${OUT}" stroke-width="3"/>`,
        `<circle cx="${f(x - 2)}" cy="${f(y - 2)}" r="3" fill="${C.lavaCore}"/>`,
      );
    }
  }
}

// ---- lava pools (blocked: no build): glow spill, lit obsidian rim, flowing lava ---------------------
map.blocked.forEach((poly, n) => {
  o.push(
    `<polygon points="${pts(scaled(poly, 1.4, 0, 4))}" fill="${C.lava}" opacity="0.3" filter="url(#soft2)"/>`,
  );
  o.push(`<polygon points="${pts(scaled(poly, 1.08, 6, 12))}" fill="#14090c" opacity="0.3" filter="url(#soft)"/>`);
  // raised rim: dark lower lip, lit top face
  o.push(
    `<polygon points="${pts(poly.map(([x, y]) => [x, y + 9] as Pt))}" fill="#1c1316" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`,
  );
  o.push(
    `<polygon points="${pts(poly)}" fill="#6a5455" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`,
  );
  o.push(
    `<polygon points="${pts(scaled(poly, 0.94, -2, -2))}" fill="#8a6c66" opacity="0.35"/>`,
  );
  o.push(
    `<polygon points="${pts(scaled(poly, 0.88))}" fill="#241a1d" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`,
  );
  o.push(
    `<polygon points="${pts(scaled(poly, 0.82))}" fill="${C.lava}" stroke="${C.crust}" stroke-width="3" stroke-linejoin="round"/>`,
  );
  o.push(
    `<polygon points="${pts(scaled(poly, 0.6, 0, -2))}" fill="${C.lavaHot}" stroke="${C.lava}" stroke-width="3" stroke-linejoin="round"/>`,
  );
  const b = bbox(poly);
  const hot = scaled(poly, 0.58, 0, -2);
  // bright flow streaks
  for (let k = 0; k < 4; k++) {
    const px = b.x0 + (b.x1 - b.x0) * (0.2 + k * 0.2);
    const py = b.y0 + (b.y1 - b.y0) * (0.4 + ((k + n) % 2) * 0.25);
    o.push(
      `<ellipse cx="${f(px)}" cy="${f(py)}" rx="${14 + (k % 2) * 6}" ry="6" fill="${C.lavaCore}" opacity="0.85"/>`,
    );
  }
  // floating dark crust plates
  const inner = scaled(poly, 0.78);
  for (let t = 0, k = 0; t < 80 && k < 3; t++) {
    const x = b.x0 + rnd() * (b.x1 - b.x0);
    const y = b.y0 + rnd() * (b.y1 - b.y0);
    if (!inPoly(x, y, inner) || inPoly(x, y, hot)) continue;
    k++;
    const r = 7 + rnd() * 4;
    o.push(
      `<polygon points="${pts([[x - r, y], [x - r * 0.3, y - r * 0.6], [x + r, y - r * 0.2], [x + r * 0.5, y + r * 0.5]])}" fill="#4a2f2c" stroke="${C.crust}" stroke-width="2.5" stroke-linejoin="round"/>`,
    );
  }
  // bubbles with a bright rim
  for (let t = 0, k = 0; t < 120 && k < 5; t++) {
    const x = b.x0 + rnd() * (b.x1 - b.x0);
    const y = b.y0 + rnd() * (b.y1 - b.y0);
    if (!inPoly(x, y, hot)) continue;
    k++;
    const r = 4 + rnd() * 3;
    o.push(
      `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="none" stroke="#fff2b0" stroke-width="2.5" opacity="0.8"/>`,
    );
  }
  // rim boulders hugging the lit edge
  const rimPts = scaled(poly, 1.0);
  for (let k = 0; k < rimPts.length; k++) {
    const a = rimPts[k]!;
    const c2 = rimPts[(k + 1) % rimPts.length]!;
    const len = Math.hypot(c2[0] - a[0], c2[1] - a[1]);
    for (let s = 20 + rnd() * 20; s < len - 14; s += 46 + rnd() * 30) {
      const x = a[0] + ((c2[0] - a[0]) * s) / len;
      const y = a[1] + ((c2[1] - a[1]) * s) / len;
      const r = 6 + rnd() * 3.5;
      o.push(
        `<polygon points="${pts([[x - r, y + r * 0.4], [x - r * 0.4, y - r * 0.7], [x + r * 0.6, y - r * 0.5], [x + r, y + r * 0.3], [x + r * 0.2, y + r * 0.8]])}" fill="#7a6260" stroke="${OUT}" stroke-width="2.5" stroke-linejoin="round"/>`,
        `<ellipse cx="${f(x - r * 0.25)}" cy="${f(y - r * 0.25)}" rx="${f(r * 0.4)}" ry="${f(r * 0.25)}" fill="#b09088"/>`,
      );
    }
  }
});

// ---- basalt shelf (Drone Bay only zone) ----------------------------------------------------------
for (const poly of map.padZones ?? []) {
  const [pcx, pcy] = centroid(poly);
  o.push(`<ellipse cx="${f(pcx)}" cy="${f(pcy)}" rx="140" ry="170" fill="${pal.team.cyan}" opacity="0.12" filter="url(#soft)"/>`);
  drawPad(o, poly, {
    base: C.shelf,
    deck: C.rockLight,
    mark: pal.team.cyan ?? '#37d7ff',
    light: C.ember,
    outline: OUT,
  });
}

// ---- spawn rifts on the left edge, one per ground lane ---------------------------------------------
for (const l of lanes) {
  const sy = l.points[0]![1];
  o.push(`<circle cx="0" cy="${f(sy)}" r="170" fill="url(#spill)"/>`);
  // jagged rock collar
  const collar: Pt[] = [];
  for (let k = 0; k <= 16; k++) {
    const a = -Math.PI / 2 + (k / 16) * Math.PI;
    const r = k % 2 === 0 ? 92 : 76;
    collar.push([Math.cos(a) * r, sy + Math.sin(a) * r]);
  }
  o.push(
    `<polygon points="${pts([[0, sy - 92], ...collar, [0, sy + 92]])}" fill="${C.rockDark}" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`,
    `<path d="M0 ${f(sy - 70)} A70 70 0 0 1 0 ${f(sy + 70)} Z" fill="#7a6260" stroke="${OUT}" stroke-width="4" stroke-linejoin="round"/>`,
    `<path d="M0 ${f(sy - 58)} A58 58 0 0 1 0 ${f(sy + 58)} Z" fill="#14090c" stroke="${C.lava}" stroke-width="5"/>`,
    `<path d="M0 ${f(sy - 42)} A42 42 0 0 1 0 ${f(sy + 42)} Z" fill="${C.lava}" opacity="0.55"/>`,
    `<path d="M0 ${f(sy - 28)} A28 28 0 0 1 0 ${f(sy + 28)} Z" fill="url(#ventCore)"/>`,
  );
  // heat rings and sparks leaking out of the rift
  o.push(
    `<path d="M0 ${f(sy - 108)} A108 108 0 0 1 0 ${f(sy + 108)}" fill="none" stroke="${C.lavaHot}" stroke-width="3" stroke-dasharray="10 12" opacity="0.5"/>`,
  );
  for (const [dx, dy] of [[88, -30], [102, 18], [96, 46], [84, -56], [110, -8]] as const)
    o.push(`<circle cx="${dx}" cy="${f(sy + dy)}" r="3.5" fill="${C.lavaHot}"/>`);
  o.push(
    `<circle cx="34" cy="${f(sy - 14)}" r="4.5" fill="#ff4f6a"/><circle cx="34" cy="${f(sy + 14)}" r="4.5" fill="#ff4f6a"/>`,
  );
}

// ---- props: clustered, depth sorted ---------------------------------------------------------------------
type Draw = (a: string[]) => void;
const queue: { y: number; d: Draw }[] = [];
const placed: Pt[] = [];
const q = (x: number, y: number, d: Draw): void => {
  queue.push({ y, d });
  placed.push([x, y]);
};
const rock = (x: number, y: number, r: number): Draw => (a) => {
  ao(a, x, y + r * 0.4, r);
  a.push(
    `<polygon points="${pts([[x - r, y + r * 0.4], [x - r * 0.4, y - r * 0.7], [x + r * 0.6, y - r * 0.5], [x + r, y + r * 0.3], [x + r * 0.2, y + r * 0.8]])}" fill="${C.rockLight}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`,
    `<polygon points="${pts([[x - r * 0.9, y + r * 0.2], [x - r * 0.4, y - r * 0.55], [x + r * 0.1, y - r * 0.45], [x - r * 0.3, y + r * 0.2]])}" fill="#8a6c66" opacity="0.8"/>`,
    `<path d="M${f(x + r * 0.2)} ${f(y + r * 0.8)} L${f(x + r)} ${f(y + r * 0.3)}" stroke="${C.rockDark}" stroke-width="3" opacity="0.6"/>`,
  );
};
const shard = (x: number, y: number, h: number, lean: number): Draw => (a) => {
  const w = h * 0.34;
  a.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(h * 0.8)}" fill="url(#glow)" opacity="0.4"/>`);
  ao(a, x, y, h * 0.4);
  const tip: Pt = [x + lean, y - h];
  a.push(
    `<polygon points="${pts([[x - w, y], [x - w * 0.3, y - h * 0.5], tip, [x + w * 0.5, y - h * 0.4], [x + w, y]])}" fill="${C.obsidian}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`,
    `<polygon points="${pts([[x - w * 0.8, y - 2], [x - w * 0.25, y - h * 0.5], tip, [x - w * 0.1, y - h * 0.3]])}" fill="${C.obsidianLight}" opacity="0.85"/>`,
    `<path d="M${f(x + w * 0.2)} ${f(y - 2)} L${f(x + w * 0.35)} ${f(y - h * 0.45)}" stroke="${C.lava}" stroke-width="2.5" stroke-linecap="round"/>`,
  );
};
const shards = (x: number, y: number): Draw => (a) => {
  shard(x - 14, y + 4, 24, -3)(a);
  shard(x + 12, y + 3, 30, 4)(a);
  shard(x - 2, y + 9, 40, 1)(a);
};
const fumarole = (x: number, y: number, r: number): Draw => (a) => {
  a.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 2.6)}" fill="url(#glow)" opacity="0.4"/>`);
  a.push(
    `<ellipse cx="${f(x)}" cy="${f(y + 2)}" rx="${f(r * 1.4)}" ry="${f(r * 0.9)}" fill="#6a5455" stroke="${OUT}" stroke-width="3"/>`,
    `<ellipse cx="${f(x)}" cy="${f(y + 2)}" rx="${f(r * 0.95)}" ry="${f(r * 0.58)}" fill="#14090c" stroke="${C.lava}" stroke-width="3"/>`,
    `<ellipse cx="${f(x)}" cy="${f(y + 3)}" rx="${f(r * 0.5)}" ry="${f(r * 0.28)}" fill="${C.lavaHot}"/>`,
  );
  for (let k = 0; k < 3; k++)
    a.push(
      `<circle cx="${f(x + (k - 1) * 4)}" cy="${f(y - 10 - k * 12)}" r="${f(5 + k * 2.4)}" fill="#cbb8b0" opacity="${f(0.34 - k * 0.07)}"/>`,
    );
};
const cog = (x: number, y: number, r: number): Draw => (a) => {
  ao(a, x, y + r * 0.3, r);
  const teeth: Pt[] = [];
  for (let k = 0; k < 16; k++) {
    const ang = (k / 16) * Math.PI * 2;
    const rr = k % 2 === 0 ? r : r * 0.78;
    teeth.push([x + Math.cos(ang) * rr, y + Math.sin(ang) * rr * 0.9]);
  }
  a.push(
    `<polygon points="${pts(teeth)}" fill="#7c6a66" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`,
    `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(r * 0.5)}" ry="${f(r * 0.45)}" fill="#4a3a3c" stroke="${OUT}" stroke-width="3"/>`,
    `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 0.2)}" fill="${C.ember}"/>`,
  );
};
const anvil = (x: number, y: number, s: number): Draw => (a) => {
  ao(a, x, y + s * 0.5, s);
  a.push(
    `<polygon points="${pts([[x - s, y - s * 0.5], [x + s * 1.3, y - s * 0.5], [x + s * 0.7, y - s * 0.1], [x + s * 0.4, y - s * 0.1], [x + s * 0.5, y + s * 0.5], [x - s * 0.5, y + s * 0.5], [x - s * 0.4, y - s * 0.1], [x - s * 0.8, y - s * 0.1]])}" fill="#7c8696" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`,
    `<path d="M${f(x - s * 0.9)} ${f(y - s * 0.4)} H${f(x + s * 1.2)}" stroke="#b6c0d0" stroke-width="3" stroke-linecap="round"/>`,
    `<circle cx="${f(x + s * 0.2)}" cy="${f(y - s * 0.7)}" r="${f(s * 0.2)}" fill="${C.ember}"/>`,
  );
};
const cracks = (x: number, y: number, l: number, ang: number): Draw => (a) => {
  const dx = Math.cos(ang) * l * 0.5;
  const dy = Math.sin(ang) * l * 0.5;
  const d = `M${f(x - dx)} ${f(y - dy)} l${f(dx * 0.9)} ${f(dy * 0.9 + 6)} l${f(dx * 0.9)} ${f(dy * 0.9 - 8)} l${f(dx * 0.7)} ${f(dy * 0.7 + 5)}`;
  a.push(
    `<path d="${d}" fill="none" stroke="${C.crust}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>`,
    `<path d="${d}" fill="none" stroke="${C.lava}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`,
    `<path d="${d}" fill="none" stroke="${C.lavaHot}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" opacity="0.9"/>`,
  );
};
const sparks = (x: number, y: number): Draw => (a) => {
  for (let k = 0; k < 5; k++) {
    const sx = x + (rnd() - 0.5) * 40;
    const sy = y + (rnd() - 0.5) * 28;
    a.push(
      `<circle cx="${f(sx)}" cy="${f(sy)}" r="${f(1.6 + rnd() * 1.6)}" fill="${rnd() > 0.5 ? C.ember : C.lavaHot}" opacity="0.9"/>`,
    );
  }
};

type Maker = (x: number, y: number) => void;
const makers: Maker[] = [
  // slag boulder cluster
  (x, y) => {
    q(x, y, rock(x, y, 11 + rnd() * 7));
    q(x + 20, y + 8, rock(x + 20, y + 8, 6 + rnd() * 4));
    q(x - 18, y + 10, rock(x - 18, y + 10, 5 + rnd() * 4));
    q(x + 4, y + 20, rock(x + 4, y + 20, 4 + rnd() * 3));
  },
  // obsidian shards with cracks
  (x, y) => {
    q(x, y, shards(x, y));
    q(x + 30, y + 12, cracks(x + 30, y + 12, 36, rnd() * 3));
  },
  // fumarole with a few cinder specks
  (x, y) => {
    q(x, y, fumarole(x, y, 10 + rnd() * 4));
    q(x + 26, y + 12, rock(x + 26, y + 12, 6));
    q(x - 20, y + 6, sparks(x - 20, y + 6));
  },
  // ruined forge debris
  (x, y) => {
    q(x, y, cog(x, y, 16 + rnd() * 6));
    q(x + 30, y + 10, anvil(x + 30, y + 10, 9));
    q(x - 22, y + 14, rock(x - 22, y + 14, 6));
  },
  // glowing cracks with sparks
  (x, y) => {
    q(x, y, cracks(x, y, 38 + rnd() * 20, rnd() * 3));
    q(x + 14, y + 16, sparks(x + 14, y + 16));
    q(x - 24, y + 8, rock(x - 24, y + 8, 6 + rnd() * 3));
  },
];
const near = (x: number, y: number, d: number): boolean =>
  placed.some(([px, py]) => Math.hypot(px - x, py - y) < d);
// random clusters first
let mk = 0;
for (let t = 0, k = 0; t < 2500 && k < 60; t++) {
  const x = 20 + rnd() * (W - 40);
  const y = 20 + rnd() * (H - 40);
  if (!clear(x, y, 26) || near(x, y, 80)) continue;
  makers[mk++ % makers.length]!(x, y);
  k++;
}
// then fill any large empty patch with a smaller cluster (no gap over ~200 px)
for (let gy = 40; gy < H; gy += 70) {
  for (let gx = 40; gx < W; gx += 70) {
    const x = gx + (rnd() - 0.5) * 30;
    const y = gy + (rnd() - 0.5) * 30;
    if (!clear(x, y, 22) || near(x, y, 85)) continue;
    makers[mk++ % makers.length]!(x, y);
  }
}
// small single props to close the remaining gaps (corridors between lanes, plaza edges)
const smalls: Maker[] = [
  (x, y) => {
    q(x, y, rock(x, y, 6 + rnd() * 3));
    q(x + 12, y + 6, rock(x + 12, y + 6, 4));
  },
  (x, y) => q(x, y, shard(x, y, 22 + rnd() * 8, rnd() * 4 - 2)),
  (x, y) => q(x, y, cracks(x, y, 28 + rnd() * 12, rnd() * 3)),
  (x, y) => q(x, y, fumarole(x, y, 7)),
];
let sm = 0;
for (let gy = 30; gy < H; gy += 40) {
  for (let gx = 30; gx < W; gx += 50) {
    const x = gx + (rnd() - 0.5) * 24;
    const y = gy + (rnd() - 0.5) * 20;
    if (!clear(x, y, 12) || near(x, y, 78)) continue;
    smalls[sm++ % smalls.length]!(x, y);
  }
}
// the two narrow corridors between the lane loops (centre lines y=165 and y=735)
for (const cy of [165, 735]) {
  for (let gx = 290; gx < 1030; gx += 64) {
    const x = gx + (rnd() - 0.5) * 20;
    const y = cy + (rnd() - 0.5) * 14;
    if (!clear(x, y, 8) || near(x, y, 54)) continue;
    smalls[sm++ % smalls.length]!(x, y);
  }
}
// props on the raised ridges
for (const p of plateaus) {
  const b = bbox(p.poly);
  for (let t = 0, k = 0; t < 200 && k < 2; t++) {
    const x = b.x0 + rnd() * (b.x1 - b.x0);
    const y = b.y0 + rnd() * (b.y1 - b.y0);
    if (!onPlateau(x, y, 16) || near(x, y, 60)) continue;
    k++;
    if (k === 1) q(x, y, shards(x, y - 4));
    else q(x, y, rock(x, y, 8 + rnd() * 4));
  }
}
queue.sort((a, b) => a.y - b.y);
for (const it of queue) it.d(o);

// ---- forge core on the right edge, at the end of the shared causeway (G6 exit art) ----------------
o.push(`<circle cx="${W - 70}" cy="${exitY}" r="150" fill="url(#glow)" opacity="0.5"/>`);
drawExitGate(o, pal, W, { exitsY: [exitY], housingFill: C.hull, ringFill: C.ember, halfH: 62 });

grade(o, W, H, '#ff8a3c', '#2a1020');
// G7-fix F6: counter-lift the corners so the grade vignette (0.26) nets about 0.2 and the pad and corners stay legible
o.push(
  `<defs><radialGradient id="vigLift" cx="50%" cy="50%" r="75%"><stop offset="0.6" stop-color="#9a6a5e" stop-opacity="0"/><stop offset="1" stop-color="#9a6a5e" stop-opacity="0.1"/></radialGradient></defs>`,
  `<rect width="${W}" height="${H}" fill="url(#vigLift)"/>`,
);
drawGateKeepOut(o, map.gate); // invisible: placement keep-out over the exit gate
writeSvg(o, 'assets/svg/maps/bg-cinder-rift.svg');
void H;
