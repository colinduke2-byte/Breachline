/**
 * Generates assets/svg/maps/bg-rimeholm-colony.svg (1280x900) from src/data/maps/rimeholm-colony.json.
 * Run: `node tools/gen-rimeholm-bg.ts`. Deterministic (seeded PRNG).
 * Every blocked polygon is drawn as a frozen ice cliff; both ground lanes end at the colony core.
 * Wave 7 (P7-44): STYLE-v2 repaint. Layered snow and blue-ice ground, raised ice shelves with a lit
 * top face and shadowed side, ice cliffs with spires, worn path border with cast shadow, clustered
 * props (snow boulders, frosted pines, ice crystals, colony debris, drifts), warm colony lamps and
 * glowing spawn hatches and core. Geometry (path, pads, blockers) is unchanged.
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

const map = loadMap('rimeholm-colony');
const pal = loadPalette();
const OUT = pal.outline;
const { w: W, h: H } = map.size;
const C = {
  ice: '#9fb0c7',
  iceLight: '#d1d9e0',
  iceDark: '#a1c6e0',
  iceDeep: '#8ab4d4',
  path: '#8fb0cd',
  pathLight: '#b1cbe0',
  pathBorder: '#2f4a68',
  ridge: '#5d86ad',
  ridgeLight: '#a0c5e0',
  ridgeDark: '#3b5f84',
  crystal: '#8fe0ff',
  crystalLight: '#c8f3ff',
  lamp: pal.team.orange,
  lampHot: '#ffd9a0',
  pine: '#3f8f7a',
  pineDark: '#2d6b5b',
  hull: '#6c7a8c',
};
const lanes = groundLanes(map);
const rnd = makeRnd(20261130);
const exitsY = lanes.map((l) => l.points[l.points.length - 1]![1]);
/** Local makeClear: gen-common's version uses its buggy inPoly, which wrongly rejects most of the map. */
const extraKeepOut = (x: number, y: number): boolean =>
  (x < 100 && lanes.some((l) => Math.abs(y - l.points[0]![1]) < 110)) ||
  exitKeepOut(W, exitsY)(x, y, 0);
const clearBase = (x: number, y: number, r: number): boolean => {
  for (const l of lanes) {
    const border = 2 * (l.halfWidth ?? 0) + 16;
    if (distToPolyline(x, y, l.points) < border / 2 + r + 6) return false;
  }
  if (extraKeepOut(x, y)) return false;
  if ((map.padZones ?? []).some((p) => inPoly(x, y, p) || distToPoly(x, y, p) <= r + 6)) return false;
  return map.blocked.every((p) => distToPoly(x, y, p) > r + 6);
};

// ---- raised terrain (pure decoration: buildable area is unchanged) -------------------------
interface Plateau {
  poly: Pt[];
  depth: number;
}
const PL = { top: '#bfd3e0', topLight: '#e0e0e0', side: '#6f9bc0', sideDark: '#46698f' };
const plateaus: Plateau[] = [
  { poly: [[340, 284], [520, 280], [548, 318], [520, 352], [350, 354], [322, 318]], depth: 16 },
  { poly: [[640, 284], [840, 280], [868, 318], [840, 352], [650, 354], [622, 318]], depth: 16 },
  { poly: [[340, 570], [520, 566], [548, 596], [520, 630], [350, 632], [322, 600]], depth: 16 },
  { poly: [[640, 570], [840, 566], [868, 596], [840, 630], [650, 632], [622, 600]], depth: 16 },
  { poly: [[964, 28], [1236, 24], [1252, 76], [1236, 118], [970, 120], [950, 72]], depth: 14 },
  { poly: [[964, 782], [1236, 778], [1252, 826], [1236, 872], [970, 876], [950, 826]], depth: 14 },
  { poly: [[150, 8], [420, 6], [450, 44], [160, 52]], depth: 8 },
  { poly: [[540, 8], [860, 6], [880, 44], [550, 50]], depth: 8 },
  { poly: [[340, 842], [640, 840], [660, 882], [350, 884]], depth: 8 },
  { poly: [[700, 842], [900, 840], [910, 882], [710, 884]], depth: 8 },
  { poly: [[24, 266], [216, 262], [226, 318], [44, 326]], depth: 12 },
  { poly: [[30, 580], [214, 574], [222, 628], [48, 632]], depth: 12 },
];
const offPlateau = (x: number, y: number, r: number): boolean =>
  plateaus.every((p) => !inPoly(x, y, p.poly) && distToPoly(x, y, p.poly) > r + p.depth + 10);
const clear = (x: number, y: number, r: number): boolean =>
  x < W - 60 && offPlateau(x, y, r) && clearBase(x, y, r);
const onPlateau = (x: number, y: number, r: number): boolean =>
  plateaus.some((p) => inPoly(x, y, scaled(p.poly, 0.8, 0, -p.depth * 0.3))) && clearBase(x, y, r);

/** Buildable packed-snow terrace (G7-fix F3): flat, ground-toned, thin lip, no tall face. */
function terrace(o: string[], poly: readonly Pt[]): void {
  o.push(
    `<polygon points="${pts(poly.map(([x, y]) => [x, y + 5] as Pt))}" fill="#7d93b0" stroke="#7d93b0" stroke-width="3" stroke-linejoin="round" opacity="0.8"/>`,
  );
  o.push(
    `<polygon points="${pts(poly)}" fill="#abbdd2" stroke="#8aa0bc" stroke-width="3" stroke-linejoin="round"/>`,
  );
  o.push(`<polygon points="${pts(scaled(poly, 0.9))}" fill="#b4c4d8" opacity="0.55"/>`);
}

function _raised(o: string[], poly: readonly Pt[], depth: number, sw = 4): void {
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
    `<polygon points="${pts(scaled(poly, 1.05, depth * 0.6 + 6, depth + 10))}" fill="#0b1f38" opacity="0.3" filter="url(#soft)"/>`,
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
  o.push(`<polygon points="${pts(scaled(poly, 0.9, -3, -3))}" fill="${c.topLight}" opacity="0.45"/>`);
  for (const e of edges) {
    const lit = e.nx * -0.7 + e.ny * -0.7;
    const dark = e.nx * 0.7 + e.ny * 0.7;
    if (lit > 0.3)
      o.push(
        `<path d="M${f(e.a[0] - e.nx * 4)} ${f(e.a[1] - e.ny * 4)} L${f(e.b[0] - e.nx * 4)} ${f(e.b[1] - e.ny * 4)}" stroke="#e0e0e0" stroke-width="3" stroke-linecap="round" opacity="0.95"/>`,
      );
    else if (dark > 0.3)
      o.push(
        `<path d="M${f(e.a[0] - e.nx * 4)} ${f(e.a[1] - e.ny * 4)} L${f(e.b[0] - e.nx * 4)} ${f(e.b[1] - e.ny * 4)}" stroke="${C.iceDark}" stroke-width="3" stroke-linecap="round" opacity="0.8"/>`,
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
  <radialGradient id="aurora" cx="50%" cy="40%" r="75%"><stop offset="0" stop-color="#b8c6d8" stop-opacity="0.3"/><stop offset="1" stop-color="#7fb3d8" stop-opacity="0.22"/></radialGradient>
  <radialGradient id="lampglow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ffd9a0" stop-opacity="0.9"/><stop offset="1" stop-color="#ff9a3c" stop-opacity="0"/></radialGradient>
  <radialGradient id="spill" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ffb870" stop-opacity="0.55"/><stop offset="1" stop-color="#ff9a3c" stop-opacity="0"/></radialGradient>
  <radialGradient id="cglow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#8fe0ff" stop-opacity="0.55"/><stop offset="1" stop-color="#8fe0ff" stop-opacity="0"/></radialGradient>
</defs>`);
o.push(`<rect width="${W}" height="${H}" fill="${C.ice}"/>`);

// ---- ground layer 1: big soft tonal patches (snow, blue ice, deep ice) ------------------------
const tones = ['#b0c2d6', '#8aa3c0', '#a8bbd2', '#7f98b8', '#b8c6d8', '#9fb0c7'];
o.push('<g filter="url(#soft2)">');
for (let i = 0; i < 36; i++) {
  o.push(
    `<path d="${blob(rnd() * W, rnd() * H, 110 + rnd() * 160, 70 + rnd() * 110)}" fill="${tones[i % tones.length]}" opacity="${f(0.4 + rnd() * 0.25)}"/>`,
  );
}
o.push('</g>');
// layer 2: crisper mid-size patches (wind-packed drifts and glazed ice)
for (let i = 0; i < 50; i++) {
  o.push(
    `<path d="${blob(rnd() * W, rnd() * H, 40 + rnd() * 70, 25 + rnd() * 45)}" fill="${i % 2 ? '#7f98b8' : '#b8c6d8'}" opacity="${f(0.16 + rnd() * 0.14)}"/>`,
  );
}
o.push(`<rect width="${W}" height="${H}" fill="url(#aurora)"/>`);

// layer 3: fine texture (ice pebbles, snow specks, frost cracks, sparkles)
for (let i = 0; i < 420; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  o.push(
    `<circle cx="${f(x)}" cy="${f(y)}" r="${f(2.2 + rnd() * 1.4)}" fill="${rnd() > 0.5 ? '#7aa6c8' : '#e0e0e0'}" opacity="${f(0.3 + rnd() * 0.3)}"/>`,
  );
}
for (let i = 0; i < 46; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  const a = rnd() * Math.PI;
  const l = 34 + rnd() * 44;
  const dx = Math.cos(a) * l * 0.5;
  const dy = Math.sin(a) * l * 0.5;
  o.push(
    `<path d="M${f(x)} ${f(y)} l${f(dx)} ${f(dy + 6)} l${f(dx)} ${f(dy - 6)} l${f(dx * 0.6)} ${f(dy * 0.6 + 4)}" fill="none" stroke="#7aa6c8" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.7"/>`,
  );
}
for (let i = 0; i < 70; i++) {
  const cx = rnd() * W;
  const cy = rnd() * H;
  const n = 3 + Math.floor(rnd() * 3);
  for (let k = 0; k < n; k++) {
    const x = cx + (rnd() - 0.5) * 46;
    const y = cy + (rnd() - 0.5) * 30;
    o.push(
      `<path d="M${f(x - 5)} ${f(y)} L${f(x - 2)} ${f(y - 8)} L${f(x + 1)} ${f(y - 1)} L${f(x + 4)} ${f(y - 8)} L${f(x + 6)} ${f(y)}" fill="none" stroke="#9cc3de" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.8"/>`,
    );
  }
}

// ---- warm spill from the colony core (under everything else) ----------------------------------
o.push(`<circle cx="${W - 70}" cy="450" r="240" fill="url(#spill)"/>`);

// ---- raised ice shelves ----------------------------------------------------------------------
for (const p of plateaus) {
  terrace(o, p.poly);
  const b = bbox(p.poly);
  const inner = scaled(p.poly, 0.88);
  for (let t = 0, k = 0; t < 400 && k < 36; t++) {
    const x = b.x0 + rnd() * (b.x1 - b.x0);
    const y = b.y0 + rnd() * (b.y1 - b.y0);
    if (!inPoly(x, y, inner)) continue;
    k++;
    o.push(
      `<circle cx="${f(x)}" cy="${f(y)}" r="${f(2.2 + rnd() * 1.3)}" fill="${k % 2 ? '#8aa0bc' : '#b8c6d8'}" opacity="0.8"/>`,
    );
  }
  // one frost crack on each shelf top
  const [cx, cy] = centroid(p.poly);
  const span = Math.min(b.x1 - b.x0, 120) * 0.4;
  const d = `M${f(cx - span)} ${f(cy + 4)} l${f(span * 0.55)} -8 l${f(span * 0.45)} 9 l${f(span * 0.55)} -7 l${f(span * 0.45)} 6`;
  o.push(
    `<path d="${d}" fill="none" stroke="#7aa6c8" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`,
    `<path d="${d}" fill="none" stroke="${C.crystalLight}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
  );
}

// ---- path: cold halo, packed-snow band, cast shadow, worn border --------------------------------
for (const l of lanes) {
  const hw = l.halfWidth ?? 0;
  const d = `M${l.points.map(([x, y]) => `${f(x)} ${f(y)}`).join(' L')}`;
  const st = (w: number, col: string, op: number, extra = ''): string =>
    `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linejoin="round" opacity="${op}" ${extra}/>`;
  o.push(st(2 * hw + 52, '#e0e0e0', 0.35, 'filter="url(#soft)"'));
  o.push(st(2 * hw + 16 + 16, '#4f7599', 0.5));
  o.push(st(2 * hw + 16 + 12, '#0b1f38', 0.22, 'transform="translate(3 6)" filter="url(#soft)"'));
}
for (const l of lanes) {
  drawLane(o, l, {
    border: C.pathBorder,
    surface: C.path,
    light: C.pathLight,
    detail: C.pathBorder,
  });
  laneEdge(o, l, rnd, {
    kind: 'bank',
    stone: '#d1d9e0',
    stoneLight: '#e0e0e0',
    outline: C.pathBorder,
    rut: C.pathBorder,
    accent: '#8fe0ff',
  });
  const hw = l.halfWidth ?? 0;
  for (let i = 0; i + 1 < l.points.length; i++) {
    const a = l.points[i]!;
    const b = l.points[i + 1]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ux = (b[0] - a[0]) / len;
    const uy = (b[1] - a[1]) / len;
    // ice chips and snow lumps spilling over the border
    for (let s = 12; s < len - 10; s += 26 + rnd() * 30) {
      const side = rnd() > 0.5 ? 1 : -1;
      const off = hw + 14 + rnd() * 12;
      const x = a[0] + ux * s - uy * side * off;
      const y = a[1] + uy * s + ux * side * off;
      o.push(
        `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(4 + rnd() * 3)}" ry="3.5" fill="#c4d6e0" stroke="${C.pathBorder}" stroke-width="2"/><ellipse cx="${f(x - 1.5)}" cy="${f(y - 1.2)}" rx="2" ry="1.4" fill="#e0e0e0"/>`,
      );
    }
    // dust dabs (packed snow) on the surface
    for (let s = 20; s < len - 20; s += 40 + rnd() * 50) {
      const off = (rnd() - 0.5) * (hw * 1.1);
      const x = a[0] + ux * s - uy * off;
      const y = a[1] + uy * s + ux * off;
      o.push(
        `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(3 + rnd() * 3)}" ry="2.6" fill="#ccd8e0" opacity="0.7"/>`,
      );
    }
  }
}

// colony lamps: orange glows just outside the lane borders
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
      if (
        !map.blocked.every((p) => scaled(p, 1).every(([px, py]) => Math.hypot(px - x, py - y) > 20))
      )
        continue;
      o.push(`<circle cx="${f(x)}" cy="${f(y)}" r="28" fill="url(#lampglow)"/>`);
      o.push(
        `<ellipse cx="${f(x)}" cy="${f(y + 6)}" rx="10" ry="5" fill="#0b1f38" opacity="0.35"/>`,
        `<circle cx="${f(x)}" cy="${f(y)}" r="8" fill="${C.lamp}" stroke="${OUT}" stroke-width="3"/>`,
        `<circle cx="${f(x - 2)}" cy="${f(y - 2)}" r="3" fill="${C.lampHot}"/>`,
      );
    }
  }
}

// ---- frozen ice cliffs (blocked: no build): shadow, shadowed face, lit top, spires -----------------
map.blocked.forEach((poly, n) => {
  o.push(
    `<polygon points="${pts(scaled(poly, 1.08, 8, 14))}" fill="#0b1f38" opacity="0.32" filter="url(#soft)"/>`,
  );
  // shadowed lower face
  o.push(
    `<polygon points="${pts(poly.map(([x, y]) => [x, y + 12] as Pt))}" fill="${C.ridgeDark}" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`,
  );
  o.push(
    `<polygon points="${pts(poly)}" fill="${C.ridge}" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`,
  );
  o.push(
    `<polygon points="${pts(scaled(poly, 0.9, -2, -4))}" fill="${C.ridgeLight}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`,
  );
  o.push(
    `<polygon points="${pts(scaled(poly, 0.74, -3, -7))}" fill="#8fb0cf" stroke="${C.ridgeDark}" stroke-width="3" stroke-linejoin="round"/>`,
  );
  o.push(
    `<polygon points="${pts(scaled(poly, 0.6, -4, -9))}" fill="#a8c4dc" opacity="0.6"/>`,
  );
  const b = bbox(poly);
  const wide = b.x1 - b.x0 > 150;
  const cols = wide ? 5 : 2;
  for (let k = 0; k < cols; k++) {
    const px = b.x0 + (b.x1 - b.x0) * (0.15 + k * (0.7 / Math.max(cols - 1, 1)));
    const py = b.y0 + (b.y1 - b.y0) * (0.4 + ((k + n) % 2) * 0.28);
    const hh = 32 + (k % 3) * 10;
    o.push(
      `<ellipse cx="${f(px + 6)}" cy="${f(py + 16)}" rx="20" ry="7" fill="#0b1f38" opacity="0.28"/>`,
      `<polygon points="${pts([[px - 13, py + 14], [px, py - hh], [px + 13, py + 14]])}" fill="#cad8e0" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`,
      `<path d="M${f(px)} ${f(py - hh)} L${f(px + 13)} ${f(py + 14)} L${f(px + 2)} ${f(py + 14)} Z" fill="#9ac5e0"/>`,
      `<path d="M${f(px - 8)} ${f(py + 6)} L${f(px - 1)} ${f(py - hh + 8)}" stroke="#e0e0e0" stroke-width="3" stroke-linecap="round"/>`,
    );
  }
  // frost cracks on the cliff top
  if (wide) {
    const [cx, cy] = centroid(poly);
    const d = `M${f(cx - 70)} ${f(cy + 18)} l24 -10 l22 12 l26 -10 l22 10`;
    o.push(
      `<path d="${d}" fill="none" stroke="${C.ridgeDark}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`,
      `<path d="${d}" fill="none" stroke="${C.crystal}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
    );
  }
});

// frozen landing pad (Drone Bay only zone)
for (const poly of map.padZones ?? []) {
  const [pcx, pcy] = centroid(poly);
  o.push(
    `<ellipse cx="${f(pcx)}" cy="${f(pcy)}" rx="140" ry="170" fill="${pal.team.cyan}" opacity="0.14" filter="url(#soft)"/>`,
  );
  drawPad(o, poly, {
    base: C.ridgeDark,
    deck: C.iceLight,
    mark: pal.team.cyan ?? '#37d7ff',
    light: C.lamp ?? '#ff9a3c',
    outline: OUT,
  });
}

// ---- spawn hatches on the left edge, one per ground lane ---------------------------------------
for (const l of lanes) {
  const sy = l.points[0]![1];
  o.push(`<circle cx="0" cy="${f(sy)}" r="170" fill="url(#spill)"/>`);
  // jagged ice collar
  const collar: Pt[] = [];
  for (let k = 0; k <= 16; k++) {
    const a = -Math.PI / 2 + (k / 16) * Math.PI;
    const r = k % 2 === 0 ? 92 : 76;
    collar.push([Math.cos(a) * r, sy + Math.sin(a) * r]);
  }
  o.push(
    `<polygon points="${pts([[0, sy - 92], ...collar, [0, sy + 92]])}" fill="${C.ridgeDark}" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`,
    `<path d="M0 ${f(sy - 70)} A70 70 0 0 1 0 ${f(sy + 70)} Z" fill="${C.ridgeLight}" stroke="${OUT}" stroke-width="4" stroke-linejoin="round"/>`,
    `<path d="M0 ${f(sy - 58)} A58 58 0 0 1 0 ${f(sy + 58)} Z" fill="#101a2c" stroke="${C.lamp}" stroke-width="5"/>`,
    `<path d="M0 ${f(sy - 42)} A42 42 0 0 1 0 ${f(sy + 42)} Z" fill="#ff4f6a" opacity="0.4"/>`,
    `<path d="M0 ${f(sy - 26)} A26 26 0 0 1 0 ${f(sy + 26)} Z" fill="${C.lampHot}" opacity="0.9"/>`,
  );
  for (let k = -2; k <= 2; k++) {
    const a = k * 0.5;
    o.push(
      `<rect x="${f(Math.cos(a) * 80 - 6)}" y="${f(sy + Math.sin(a) * 80 - 6)}" width="12" height="12" rx="3" fill="${k % 2 === 0 ? C.lamp : '#1b2233'}" stroke="${OUT}" stroke-width="2.5"/>`,
    );
  }
  for (const [dx, dy] of [[96, -34], [108, 14], [100, 44], [90, -58]] as const)
    o.push(`<circle cx="${dx}" cy="${f(sy + dy)}" r="3.5" fill="${C.lampHot}"/>`);
  o.push(
    `<circle cx="34" cy="${f(sy - 14)}" r="4.5" fill="#ff4f6a"/><circle cx="34" cy="${f(sy + 14)}" r="4.5" fill="#ff4f6a"/>`,
  );
}

// ---- props: clustered, depth sorted ---------------------------------------------------------
type Draw = (a: string[]) => void;
const queue: { y: number; d: Draw }[] = [];
const placed: Pt[] = [];
const q = (x: number, y: number, d: Draw): void => {
  queue.push({ y, d });
  placed.push([x, y]);
};
const boulder = (x: number, y: number, r: number): Draw => (a) => {
  ao(a, x, y + r * 0.4, r);
  a.push(
    `<polygon points="${pts([[x - r, y + r * 0.4], [x - r * 0.4, y - r * 0.7], [x + r * 0.6, y - r * 0.5], [x + r, y + r * 0.3], [x + r * 0.2, y + r * 0.8]])}" fill="${C.ridge}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`,
    `<path d="M${f(x + r * 0.2)} ${f(y + r * 0.8)} L${f(x + r)} ${f(y + r * 0.3)}" stroke="${C.ridgeDark}" stroke-width="3" opacity="0.7"/>`,
    `<path d="M${f(x - r * 0.8)} ${f(y - r * 0.05)} L${f(x - r * 0.4)} ${f(y - r * 0.7)} L${f(x + r * 0.6)} ${f(y - r * 0.5)} L${f(x + r * 0.8)} ${f(y - r * 0.05)} Q${f(x)} ${f(y - r * 0.35)} ${f(x - r * 0.8)} ${f(y - r * 0.05)} Z" fill="#e0e0e0"/>`,
  );
};
const pine = (x: number, y: number, s: number): Draw => (a) => {
  ao(a, x, y + 14 * s, 14 * s);
  a.push(
    `<rect x="${f(x - 3 * s)}" y="${f(y + 8 * s)}" width="${f(6 * s)}" height="${f(9 * s)}" fill="#6b4a3a" stroke="${OUT}" stroke-width="2.5"/>`,
  );
  for (let k = 0; k < 3; k++) {
    const yy = y + (10 - k * 11) * s;
    const ww = (17 - k * 4) * s;
    a.push(
      `<polygon points="${pts([[x - ww, yy], [x, yy - 15 * s], [x + ww, yy]])}" fill="${C.pine}" stroke="${OUT}" stroke-width="2.5" stroke-linejoin="round"/>`,
      `<polygon points="${pts([[x + ww * 0.1, yy - 12 * s], [x + ww, yy], [x + ww * 0.3, yy]])}" fill="${C.pineDark}"/>`,
      `<path d="M${f(x - ww * 0.55)} ${f(yy - 5 * s)} L${f(x)} ${f(yy - 15 * s)} L${f(x + ww * 0.55)} ${f(yy - 5 * s)} Q${f(x)} ${f(yy - 9 * s)} ${f(x - ww * 0.55)} ${f(yy - 5 * s)} Z" fill="#e0e0e0"/>`,
    );
  }
};
const crystals = (x: number, y: number, s: number): Draw => (a) => {
  a.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(22 * s)}" fill="url(#cglow)" opacity="0.6"/>`);
  ao(a, x, y + 6 * s, 11 * s, 0.8);
  a.push(
    `<g stroke="${OUT}" stroke-width="2.5" stroke-linejoin="round"><polygon points="${pts([[x - 12 * s, y + 8 * s], [x - 6 * s, y - 13 * s], [x, y + 8 * s]])}" fill="${C.crystal}"/><polygon points="${pts([[x - 1 * s, y + 9 * s], [x + 5 * s, y - 19 * s], [x + 13 * s, y + 9 * s]])}" fill="${C.crystalLight}"/><polygon points="${pts([[x + 8 * s, y + 9 * s], [x + 14 * s, y - 6 * s], [x + 20 * s, y + 9 * s]])}" fill="${C.crystal}"/></g>`,
    `<path d="M${f(x + 3 * s)} ${f(y - 10 * s)} v${f(11 * s)}" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/>`,
  );
};
const drift = (x: number, y: number, r: number): Draw => (a) => {
  a.push(
    `<ellipse cx="${f(x + r * 0.15)}" cy="${f(y + r * 0.3)}" rx="${f(r * 1.2)}" ry="${f(r * 0.5)}" fill="#8ab4d4" opacity="0.5"/>`,
    `<path d="M${f(x - r)} ${f(y + r * 0.3)} Q${f(x - r * 0.4)} ${f(y - r * 0.7)} ${f(x + r * 0.2)} ${f(y - r * 0.3)} Q${f(x + r * 0.7)} ${f(y - r * 0.6)} ${f(x + r)} ${f(y + r * 0.3)} Z" fill="#e0e0e0" stroke="#8ab4d4" stroke-width="2.5" stroke-linejoin="round"/>`,
  );
};
const crate = (x: number, y: number, s: number): Draw => (a) => {
  ao(a, x, y + s * 0.6, s * 1.1);
  a.push(
    `<rect x="${f(x - s)}" y="${f(y - s * 0.8)}" width="${f(s * 2)}" height="${f(s * 1.6)}" rx="3" fill="#7c8696" stroke="${OUT}" stroke-width="3"/>`,
    `<rect x="${f(x - s)}" y="${f(y - s * 0.8)}" width="${f(s * 2)}" height="${f(s * 0.45)}" rx="2" fill="#b6c0d0"/>`,
    `<path d="M${f(x - s + 3)} ${f(y - s * 0.8 + 3)} L${f(x + s - 3)} ${f(y + s * 0.8 - 3)} M${f(x + s - 3)} ${f(y - s * 0.8 + 3)} L${f(x - s + 3)} ${f(y + s * 0.8 - 3)}" stroke="#4a5568" stroke-width="2.5" stroke-linecap="round"/>`,
    `<path d="M${f(x + s * 0.2)} ${f(y + s * 0.8)} L${f(x + s)} ${f(y + s * 0.8)} L${f(x + s)} ${f(y - s * 0.2)}" fill="none" stroke="#4a5568" stroke-width="2.5" opacity="0.6"/>`,
    `<path d="M${f(x - s * 0.9)} ${f(y - s * 0.95)} Q${f(x)} ${f(y - s * 1.35)} ${f(x + s * 0.9)} ${f(y - s * 0.95)} Z" fill="#e0e0e0" stroke="#8ab4d4" stroke-width="2"/>`,
  );
};
const beacon = (x: number, y: number, h: number): Draw => (a) => {
  a.push(`<circle cx="${f(x)}" cy="${f(y - h)}" r="26" fill="url(#lampglow)"/>`);
  ao(a, x, y + 4, 9);
  a.push(
    `<rect x="${f(x - 3)}" y="${f(y - h)}" width="6" height="${f(h + 4)}" fill="#7c8696" stroke="${OUT}" stroke-width="2.5"/>`,
    `<circle cx="${f(x)}" cy="${f(y - h)}" r="7" fill="${C.lamp}" stroke="${OUT}" stroke-width="3"/>`,
    `<circle cx="${f(x - 2)}" cy="${f(y - h - 2)}" r="2.6" fill="${C.lampHot}"/>`,
    `<ellipse cx="${f(x)}" cy="${f(y + 4)}" rx="9" ry="4" fill="#4a5568" stroke="${OUT}" stroke-width="2.5"/>`,
  );
};
const cracks = (x: number, y: number, l: number, ang: number): Draw => (a) => {
  const dx = Math.cos(ang) * l * 0.5;
  const dy = Math.sin(ang) * l * 0.5;
  const d = `M${f(x - dx)} ${f(y - dy)} l${f(dx * 0.9)} ${f(dy * 0.9 + 6)} l${f(dx * 0.9)} ${f(dy * 0.9 - 8)} l${f(dx * 0.7)} ${f(dy * 0.7 + 5)}`;
  a.push(
    `<path d="${d}" fill="none" stroke="#5d86ad" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`,
    `<path d="${d}" fill="none" stroke="${C.crystalLight}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`,
  );
};

type Maker = (x: number, y: number) => void;
const makers: Maker[] = [
  // frosted pine grove
  (x, y) => {
    q(x, y, pine(x, y, 1 + rnd() * 0.15));
    q(x + 26, y + 8, pine(x + 26, y + 8, 0.8));
    q(x - 22, y + 12, pine(x - 22, y + 12, 0.7));
    q(x + 4, y + 24, drift(x + 4, y + 24, 9));
  },
  // ice crystal bed
  (x, y) => {
    q(x, y, crystals(x, y, 1 + rnd() * 0.3));
    q(x + 30, y + 10, crystals(x + 30, y + 10, 0.65));
    q(x - 22, y + 12, boulder(x - 22, y + 12, 6));
  },
  // snow-capped boulders
  (x, y) => {
    q(x, y, boulder(x, y, 11 + rnd() * 7));
    q(x + 20, y + 8, boulder(x + 20, y + 8, 6 + rnd() * 4));
    q(x - 18, y + 10, boulder(x - 18, y + 10, 5 + rnd() * 4));
    q(x + 2, y + 22, drift(x + 2, y + 22, 8));
  },
  // colony supply stack
  (x, y) => {
    q(x, y, crate(x, y, 11 + rnd() * 3));
    q(x + 24, y + 6, crate(x + 24, y + 6, 8));
    q(x - 8, y - 14, beacon(x - 8, y - 4, 22));
    q(x - 24, y + 14, drift(x - 24, y + 14, 8));
  },
  // frost cracks with ice shards
  (x, y) => {
    q(x, y, cracks(x, y, 40 + rnd() * 20, rnd() * 3));
    q(x + 16, y + 14, crystals(x + 16, y + 14, 0.55));
    q(x - 24, y + 8, boulder(x - 24, y + 8, 6 + rnd() * 3));
  },
];
const near = (x: number, y: number, d: number): boolean =>
  placed.some(([px, py]) => Math.hypot(px - x, py - y) < d);
let mk = 0;
for (let t = 0, k = 0; t < 2500 && k < 90; t++) {
  const x = 20 + rnd() * (W - 40);
  const y = 20 + rnd() * (H - 40);
  if (!clear(x, y, 26) || near(x, y, 62)) continue;
  makers[mk++ % makers.length]!(x, y);
  k++;
}
for (let gy = 40; gy < H; gy += 56) {
  for (let gx = 40; gx < W; gx += 56) {
    const x = gx + (rnd() - 0.5) * 30;
    const y = gy + (rnd() - 0.5) * 30;
    if (!clear(x, y, 22) || near(x, y, 64)) continue;
    makers[mk++ % makers.length]!(x, y);
  }
}
const smalls: Maker[] = [
  (x, y) => {
    q(x, y, boulder(x, y, 6 + rnd() * 3));
    q(x + 12, y + 6, boulder(x + 12, y + 6, 4));
  },
  (x, y) => q(x, y, crystals(x, y, 0.55 + rnd() * 0.2)),
  (x, y) => q(x, y, cracks(x, y, 28 + rnd() * 12, rnd() * 3)),
  (x, y) => q(x, y, drift(x, y, 9)),
  (x, y) => q(x, y, pine(x, y, 0.6)),
];
let sm = 0;
for (let gy = 30; gy < H; gy += 34) {
  for (let gx = 30; gx < W; gx += 42) {
    const x = gx + (rnd() - 0.5) * 24;
    const y = gy + (rnd() - 0.5) * 20;
    if (!clear(x, y, 12) || near(x, y, 56)) continue;
    smalls[sm++ % smalls.length]!(x, y);
  }
}
// the two narrow corridors between the lane loops (centre lines y=175 and y=725)
for (const cy of [175, 725]) {
  for (let gx = 290; gx < 900; gx += 64) {
    const x = gx + (rnd() - 0.5) * 20;
    const y = cy + (rnd() - 0.5) * 14;
    if (!clear(x, y, 8) || near(x, y, 54)) continue;
    smalls[sm++ % smalls.length]!(x, y);
  }
}
// the central strip between the two exit lanes (y 402..498): clustered, kept clear of the gate
for (let gx = 340; gx < 1030; gx += 62) {
  const x = gx + (rnd() - 0.5) * 24;
  const y = 450 + (rnd() - 0.5) * 70;
  if (!clearBase(x, y, 14) || near(x, y, 70)) continue;
  (rnd() > 0.45 ? makers : smalls)[Math.floor(rnd() * 4)]!(x, y);
}
// props on the raised shelves
for (const p of plateaus) {
  const b = bbox(p.poly);
  for (let t = 0, k = 0; t < 200 && k < 2; t++) {
    const x = b.x0 + rnd() * (b.x1 - b.x0);
    const y = b.y0 + rnd() * (b.y1 - b.y0);
    if (!onPlateau(x, y, 16) || near(x, y, 60) || k >= 0) continue;
    k++;
    if (k === 1) q(x, y, crystals(x, y - 2, 0.8));
    else q(x, y, boulder(x, y, 8 + rnd() * 4));
  }
}
queue.sort((a, b) => a.y - b.y);
for (const it of queue) it.d(o);

// ---- colony core on the right edge between the two lane exits (G6 exit art) -----------------------
o.push(`<circle cx="${W - 70}" cy="450" r="150" fill="url(#lampglow)" opacity="0.5"/>`);
drawExitGate(o, pal, W, { exitsY, housingFill: C.hull, ringFill: C.lamp ?? '#ff9a3c' });
grade(o, W, H, '#bfe3ff', '#ffcfa0');
void H;

drawGateKeepOut(o, map.gate); // invisible: placement keep-out over the exit gate
writeSvg(o, 'assets/svg/maps/bg-rimeholm-colony.svg');
