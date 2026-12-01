/**
 * Generates assets/svg/maps/bg-orbit-nine.svg (1280x900) from src/data/maps/orbit-nine.json.
 * Run: `node tools/gen-orbit-nine-bg.ts`. Deterministic (seeded PRNG).
 * Derelict station deck: three docking-arm lanes that merge into one collar, the central reactor
 * (first blocked polygon, an octagon) and hull plates (the other blocked polygons).
 * Wave 7 (P7-43): STYLE-v2 repaint. Layered blue-steel deck with soft tonal patches and panel
 * seams, raised cargo decks in the lane pockets (lit tops, shadowed sides), a worn path border with
 * cast shadow, clustered props (crate stacks, vent grates with glow, cable runs, wreckage, masts),
 * a glowing reactor, emergency-lit airlock spawns and the exit gate. Geometry (path, pads,
 * blockers) is unchanged.
 */
import {
  ao,
  bbox,
  centroid,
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

const map = loadMap('orbit-nine');
const pal = loadPalette();
const OUT = pal.outline;
const { w: W, h: H } = map.size;
const C = {
  deck: '#374462',
  path: '#8995ae',
  pathLight: '#aab6cd',
  pathBorder: '#161d2e',
  plate: '#5f6e8c',
  plateLight: '#8493b0',
  plateDark: '#3d4966',
  hazard: '#f5c518',
  reactor: pal.team.cyan,
  reactorLight: pal.team.cyanLight,
  reactorDark: pal.team.cyanDark,
  lamp: pal.team.orange ?? '#ff9a3c',
  hull: '#6c7a8c',
  cargo: '#566a8a',
  cargoLight: '#7d92b4',
  cargoDark: '#2f3a55',
};
const lanes = groundLanes(map);
const rnd = makeRnd(20261130);
const exitsY = [...new Set(lanes.map((l) => l.points[l.points.length - 1]![1]))];
const clearBase = makeClear(
  map,
  (x, y) =>
    (x < 100 && lanes.some((l) => Math.abs(y - l.points[0]![1]) < 110)) ||
    exitKeepOut(W, exitsY)(x, y, 0),
);

// ---- raised cargo decks (pure decoration: buildable area is unchanged) --------------------------
interface Plateau {
  poly: Pt[];
  depth: number;
}
const rectP = (x0: number, y0: number, x1: number, y1: number, c = 7): Pt[] => [
  [x0 + c, y0], [x1 - c, y0], [x1, y0 + c], [x1, y1 - c], [x1 - c, y1], [x0 + c, y1], [x0, y1 - c], [x0, y0 + c],
];
const plateaus: Plateau[] = [];
// pockets between the docking arms (centres at the arm gaps), top / bottom bands
for (const cx of [160, 280, 400, 520, 640, 760]) {
  plateaus.push({ poly: rectP(cx - 25, 70, cx + 25, 182), depth: 12 });
  plateaus.push({ poly: rectP(cx - 25, 720, cx + 25, 832), depth: 12 });
}
// middle loop pockets
plateaus.push({ poly: rectP(135, 305, 185, 420), depth: 12 });
plateaus.push({ poly: rectP(135, 480, 185, 590), depth: 12 });
plateaus.push({ poly: rectP(255, 305, 305, 585), depth: 12 });
plateaus.push({ poly: rectP(375, 305, 425, 585), depth: 12 });
// right-hand service decks
plateaus.push({ poly: rectP(862, 60, 952, 180, 9), depth: 14 });
plateaus.push({ poly: rectP(862, 728, 952, 842, 9), depth: 14 });
const offPlateau = (x: number, y: number, r: number): boolean =>
  plateaus.every((p) => !inPoly(x, y, p.poly) && distToPoly(x, y, p.poly) > r + p.depth + 8);
const clear = (x: number, y: number, r: number): boolean =>
  x < W - 60 && offPlateau(x, y, r) && clearBase(x, y, r);

interface Tops {
  top: string;
  topLight: string;
  side: string;
  sideDark: string;
}
const PL: Tops = { top: '#66789a', topLight: '#9fb2d2', side: '#38456a', sideDark: '#232c48' };

function raised(o: string[], poly: readonly Pt[], depth: number, c: Tops = PL, sw = 4): void {
  const n = poly.length;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % n]!;
    area += a[0] * b[1] - b[0] * a[1];
  }
  const sgn = area > 0 ? 1 : -1;
  o.push(
    `<polygon points="${pts(scaled(poly, 1.05, depth * 0.6 + 6, depth + 10))}" fill="#0b1226" opacity="0.36" filter="url(#soft)"/>`,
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
    if (e.ny > 0.2)
      o.push(
        `<path d="M${f(e.a[0])} ${f(e.a[1] + depth * 0.55)} L${f(e.b[0])} ${f(e.b[1] + depth * 0.55)}" stroke="${c.sideDark}" stroke-width="2.5" opacity="0.55"/>`,
      );
  }
  o.push(
    `<polygon points="${pts(poly)}" fill="${c.top}" stroke="${OUT}" stroke-width="${sw}" stroke-linejoin="round"/>`,
  );
  o.push(`<polygon points="${pts(scaled(poly, 0.9, -3, -3))}" fill="${c.topLight}" opacity="0.26"/>`);
  for (const e of edges) {
    const lit = e.nx * -0.7 + e.ny * -0.7;
    const dark = e.nx * 0.7 + e.ny * 0.7;
    const col = lit > 0.3 ? c.topLight : dark > 0.3 ? c.sideDark : '';
    if (col)
      o.push(
        `<path d="M${f(e.a[0] - e.nx * 4)} ${f(e.a[1] - e.ny * 4)} L${f(e.b[0] - e.nx * 4)} ${f(e.b[1] - e.ny * 4)}" stroke="${col}" stroke-width="3" stroke-linecap="round" opacity="${lit > 0.3 ? 0.85 : 0.4}"/>`,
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
  <radialGradient id="glow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="${C.reactorLight}" stop-opacity="0.85"/><stop offset="1" stop-color="${C.reactor}" stop-opacity="0"/></radialGradient>
  <radialGradient id="lampglow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ffd9a0" stop-opacity="0.85"/><stop offset="1" stop-color="${C.lamp}" stop-opacity="0"/></radialGradient>
  <radialGradient id="alert" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ff6a4a" stop-opacity="0.5"/><stop offset="1" stop-color="#ff4f6a" stop-opacity="0"/></radialGradient>
  <radialGradient id="cool" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="${C.reactor}" stop-opacity="0.34"/><stop offset="1" stop-color="${C.reactor}" stop-opacity="0"/></radialGradient>
  <pattern id="hz" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="16" height="16" fill="${C.hazard}"/><rect width="8" height="16" fill="#1b2236"/></pattern>
</defs>`);
o.push(`<rect width="${W}" height="${H}" fill="${C.deck}"/>`);

// ---- ground layer 1: big soft tonal patches ---------------------------------------------------
const tones = ['#2e3956', '#44537a', '#4b5b80', '#35415e', '#3f4f6e', '#2b3550'];
o.push('<g filter="url(#soft2)">');
for (let i = 0; i < 34; i++)
  o.push(
    `<path d="${blob(rnd() * W, rnd() * H, 110 + rnd() * 160, 70 + rnd() * 110)}" fill="${tones[i % tones.length]}" opacity="${f(0.45 + rnd() * 0.25)}"/>`,
  );
o.push('</g>');
// layer 2: deck panels (irregular plates on an 80 px frame) with seams and corner rivets
for (let gy = 0; gy < H; gy += 80) {
  for (let gx = 0; gx < W; gx += 80) {
    const r = rnd();
    const tone = r < 0.3 ? '#4a5a80' : r < 0.55 ? '#2c3652' : r < 0.7 ? '#566790' : '';
    if (tone)
      o.push(`<rect x="${gx + 3}" y="${gy + 3}" width="74" height="74" rx="5" fill="${tone}" opacity="${f(0.22 + rnd() * 0.16)}"/>`);
  }
}
for (let x = 0; x <= W; x += 80)
  o.push(`<path d="M${x} 0 V${H}" stroke="#1d2640" stroke-width="3" opacity="0.5" fill="none"/><path d="M${x + 2.5} 0 V${H}" stroke="#6a7ca4" stroke-width="1.5" opacity="0.22" fill="none"/>`);
for (let y = 0; y <= H; y += 80)
  o.push(`<path d="M0 ${y} H${W}" stroke="#1d2640" stroke-width="3" opacity="0.5" fill="none"/><path d="M0 ${y + 2.5} H${W}" stroke="#6a7ca4" stroke-width="1.5" opacity="0.22" fill="none"/>`);
// rivets at the seam crossings
for (let x = 0; x <= W; x += 80)
  for (let y = 0; y <= H; y += 80)
    for (const [dx, dy] of [[9, 9], [-9, 9], [9, -9], [-9, -9]] as const)
      o.push(`<circle cx="${x + dx}" cy="${y + dy}" r="2.8" fill="#6f80a8" opacity="0.5"/>`);
// layer 3: fine texture (scuffs, grit, clustered grating)
for (let i = 0; i < 420; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  o.push(
    `<circle cx="${f(x)}" cy="${f(y)}" r="${f(2.2 + rnd() * 1.4)}" fill="${rnd() > 0.5 ? '#232c46' : '#7284ac'}" opacity="${f(0.3 + rnd() * 0.22)}"/>`,
  );
}
for (let i = 0; i < 70; i++) {
  const cx = rnd() * W;
  const cy = rnd() * H;
  const ang = rnd() > 0.5 ? 0 : 90;
  o.push(
    `<path d="M${f(cx - 14)} ${f(cy)} h20 M${f(cx - 10)} ${f(cy + 7)} h26 M${f(cx - 16)} ${f(cy - 7)} h14" stroke="#222b44" stroke-width="3" stroke-linecap="round" opacity="0.4" transform="rotate(${ang} ${f(cx)} ${f(cy)})"/>`,
  );
}
// cool spill from the reactor under everything else
{
  const [rcx, rcy] = centroid(map.blocked[0]!);
  o.push(`<circle cx="${f(rcx)}" cy="${f(rcy)}" r="260" fill="url(#cool)"/>`);
}

// ---- raised cargo decks ---------------------------------------------------------------------------
for (const p of plateaus) {
  raised(o, p.poly, p.depth);
  const b = bbox(p.poly);
  const w = b.x1 - b.x0;
  const h = b.y1 - b.y0;
  // panel seams across the top, a hazard-striped end cap, a vent and a status light
  const n = Math.max(1, Math.round(h / 56));
  for (let k = 1; k < n; k++)
    o.push(`<path d="M${f(b.x0 + 6)} ${f(b.y0 + (h * k) / n)} H${f(b.x1 - 6)}" stroke="${OUT}" stroke-width="2.5" opacity="0.45"/>`);
  o.push(
    `<rect x="${f(b.x0 + 8)}" y="${f(b.y0 + 6)}" width="${f(w - 16)}" height="9" rx="2" fill="url(#hz)" stroke="${OUT}" stroke-width="2"/>`,
  );
  const lx = b.x0 + w * 0.5;
  const ly = b.y1 - 14;
  o.push(
    `<circle cx="${f(b.x0 + 12)}" cy="${f(b.y1 - 12)}" r="3.5" fill="#8fa2c8" stroke="${OUT}" stroke-width="2"/><circle cx="${f(b.x1 - 12)}" cy="${f(b.y1 - 12)}" r="3.5" fill="#8fa2c8" stroke="${OUT}" stroke-width="2"/>`,
    `<circle cx="${f(lx)}" cy="${f(ly)}" r="5" fill="${C.reactor}" stroke="${OUT}" stroke-width="2.5"/><circle cx="${f(lx - 1.2)}" cy="${f(ly - 1.2)}" r="1.8" fill="#fff"/>`,
  );
  if (h > 100)
    o.push(
      `<path d="M${f(b.x0 + w * 0.3)} ${f(b.y0 + h * 0.5 - 8)} h${f(w * 0.4)} M${f(b.x0 + w * 0.3)} ${f(b.y0 + h * 0.5)} h${f(w * 0.4)} M${f(b.x0 + w * 0.3)} ${f(b.y0 + h * 0.5 + 8)} h${f(w * 0.4)}" stroke="#2a3552" stroke-width="3.5" stroke-linecap="round"/>`,
    );
}

// ---- path: cool halo, shadow band, worn border, edge studs ------------------------------------------
for (const l of lanes) {
  const hw = l.halfWidth ?? 0;
  const d = `M${l.points.map(([x, y]) => `${f(x)} ${f(y)}`).join(' L')}`;
  const st = (w: number, col: string, op: number, extra = ''): string =>
    `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linejoin="round" opacity="${op}" ${extra}/>`;
  o.push(st(2 * hw + 16 + 18, '#1a2238', 0.5));
  o.push(st(2 * hw + 16 + 12, '#070b18', 0.25, 'transform="translate(3 6)" filter="url(#soft)"'));
}
for (const l of lanes) {
  drawLane(o, l, { border: C.pathBorder, surface: C.path, light: C.pathLight, detail: C.pathBorder });
  laneEdge(o, l, rnd, {
    kind: 'curb',
    stone: '#55648a',
    stoneLight: '#8ea0c8',
    outline: OUT,
    rut: C.pathBorder,
    accent: C.lamp,
  });
  const hw = l.halfWidth ?? 0;
  for (let i = 0; i + 1 < l.points.length; i++) {
    const a = l.points[i]!;
    const b = l.points[i + 1]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ux = (b[0] - a[0]) / len;
    const uy = (b[1] - a[1]) / len;
    // loose bolts / scrap spilling over the border
    for (let s = 14; s < len - 10; s += 26 + rnd() * 34) {
      const side = rnd() > 0.5 ? 1 : -1;
      const off = hw + 14 + rnd() * 10;
      const x = a[0] + ux * s - uy * side * off;
      const y = a[1] + uy * s + ux * side * off;
      o.push(
        `<rect x="${f(x - 4)}" y="${f(y - 3)}" width="${f(7 + rnd() * 4)}" height="6" rx="1.5" transform="rotate(${f(rnd() * 80)} ${f(x)} ${f(y)})" fill="#6d7ea6" stroke="${OUT}" stroke-width="2"/>`,
      );
    }
    // scuffs on the surface
    for (let s = 20; s < len - 20; s += 40 + rnd() * 50) {
      const off = (rnd() - 0.5) * (hw * 1.1);
      const x = a[0] + ux * s - uy * off;
      const y = a[1] + uy * s + ux * off;
      o.push(`<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(3 + rnd() * 3)}" ry="2.4" fill="#6a7899" opacity="0.55"/>`);
    }
  }
}

// amber warning lamps just outside the lane borders
for (const l of lanes) {
  for (let i = 0; i + 1 < l.points.length; i++) {
    const a = l.points[i]!;
    const b = l.points[i + 1]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const nx = -(b[1] - a[1]) / len;
    const ny = (b[0] - a[0]) / len;
    for (let s = 120; s < len - 60; s += 300) {
      for (const side of [1, -1]) {
        const x = a[0] + ((b[0] - a[0]) * s) / len + nx * 36 * side;
        const y = a[1] + ((b[1] - a[1]) * s) / len + ny * 36 * side;
        if (!clear(x, y, 8)) continue;
        o.push(`<circle cx="${f(x)}" cy="${f(y)}" r="24" fill="url(#lampglow)"/>`);
        o.push(
          `<ellipse cx="${f(x)}" cy="${f(y + 6)}" rx="10" ry="5" fill="#070b18" opacity="0.4"/>`,
          `<circle cx="${f(x)}" cy="${f(y)}" r="7" fill="${C.lamp}" stroke="${OUT}" stroke-width="3"/>`,
          `<circle cx="${f(x - 2)}" cy="${f(y - 2)}" r="2.6" fill="#fff2d0"/>`,
        );
      }
    }
  }
}

// ---- central reactor (first blocked polygon) and hull plates (the rest) -----------------------------
const HULLC: Tops = { top: '#6f7f9e', topLight: '#a9b9d8', side: '#3a4666', sideDark: '#232c48' };
map.blocked.forEach((poly, idx) => {
  if (idx === 0) {
    const [cx, cy] = centroid(poly);
    o.push(`<circle cx="${f(cx)}" cy="${f(cy)}" r="170" fill="url(#glow)" opacity="0.8"/>`);
    raised(o, poly, 16, HULLC, 5);
    o.push(
      `<polygon points="${pts(scaled(poly, 0.86))}" fill="${C.plate}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`,
      `<polygon points="${pts(scaled(poly, 0.78, -2, -2))}" fill="${C.plateLight}" opacity="0.3"/>`,
    );
    // coolant segments ring (glow)
    o.push(`<g id="glow">`);
    for (let k = 0; k < 8; k++) {
      const a0 = (k * Math.PI) / 4 + 0.12;
      const a1 = a0 + Math.PI / 4 - 0.24;
      const r = 72;
      o.push(
        `<path d="M${f(cx + Math.cos(a0) * r)} ${f(cy + Math.sin(a0) * r)} A${r} ${r} 0 0 1 ${f(cx + Math.cos(a1) * r)} ${f(cy + Math.sin(a1) * r)}" fill="none" stroke="${OUT}" stroke-width="12" stroke-linecap="round"/>`,
        `<path d="M${f(cx + Math.cos(a0) * r)} ${f(cy + Math.sin(a0) * r)} A${r} ${r} 0 0 1 ${f(cx + Math.cos(a1) * r)} ${f(cy + Math.sin(a1) * r)}" fill="none" stroke="${C.reactor}" stroke-width="6" stroke-linecap="round"/>`,
      );
    }
    o.push(
      `<circle cx="${f(cx)}" cy="${f(cy)}" r="58" fill="${C.reactorDark}" stroke="${OUT}" stroke-width="5"/>`,
      `<circle cx="${f(cx)}" cy="${f(cy)}" r="44" fill="${C.reactor}" stroke="${OUT}" stroke-width="4"/>`,
      `<circle cx="${f(cx)}" cy="${f(cy)}" r="22" fill="${C.reactorLight}" stroke="${OUT}" stroke-width="4"/>`,
      `<circle cx="${f(cx - 7)}" cy="${f(cy - 8)}" r="6" fill="#fff"/>`,
    );
    o.push('</g>');
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4 + Math.PI / 8;
      o.push(
        `<circle cx="${f(cx + Math.cos(a) * 94)}" cy="${f(cy + Math.sin(a) * 94)}" r="5.5" fill="${C.hazard}" stroke="${OUT}" stroke-width="3"/>`,
      );
    }
    return;
  }
  const hex = poly.length > 4;
  raised(o, poly, 16, HULLC, 5);
  const inner = scaled(poly, 0.82);
  o.push(
    `<polygon points="${pts(inner)}" fill="${C.plate}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`,
    `<polygon points="${pts(scaled(poly, 0.72, -2, -2))}" fill="${C.plateLight}" opacity="0.3"/>`,
  );
  const b = bbox(poly);
  const horiz = b.x1 - b.x0 > b.y1 - b.y0;
  for (let k = 1; k <= 3; k++) {
    const t = k / 4;
    o.push(
      horiz
        ? `<path d="M${f(b.x0 + (b.x1 - b.x0) * t)} ${f(b.y0 + 10)} V${f(b.y1 - 10)}" stroke="${OUT}" stroke-width="3" opacity="0.5"/>`
        : `<path d="M${f(b.x0 + 10)} ${f(b.y0 + (b.y1 - b.y0) * t)} H${f(b.x1 - 10)}" stroke="${OUT}" stroke-width="3" opacity="0.5"/>`,
    );
  }
  const [cx, cy] = centroid(poly);
  o.push(
    `<circle cx="${f(cx)}" cy="${f(cy)}" r="9" fill="${C.hazard}" stroke="${OUT}" stroke-width="3"/>`,
    `<circle cx="${f(cx - 2.5)}" cy="${f(cy - 2.5)}" r="2.6" fill="#fff6c0"/>`,
  );
  // bolts and hazard band on the lit edge
  for (const [px, py] of scaled(poly, 0.9))
    o.push(`<circle cx="${f(px)}" cy="${f(py)}" r="3.4" fill="#9fb0d0" stroke="${OUT}" stroke-width="2"/>`);
  if (!hex)
    o.push(
      `<rect x="${f(b.x0 + 12)}" y="${f(b.y1 - 24)}" width="${f(b.x1 - b.x0 - 24)}" height="9" rx="2" fill="url(#hz)" stroke="${OUT}" stroke-width="2"/>`,
    );
});

// ---- docking pad (Drone Bay only zone) -------------------------------------------------------------------
for (const poly of map.padZones ?? []) {
  const [pcx, pcy] = centroid(poly);
  o.push(`<ellipse cx="${f(pcx)}" cy="${f(pcy)}" rx="120" ry="90" fill="${C.lamp}" opacity="0.14" filter="url(#soft)"/>`);
  drawPad(o, poly, { base: C.plateDark, deck: C.plateLight, mark: C.hazard, light: C.lamp, outline: OUT });
}

// ---- airlock hatches on the left edge, one per ground lane (emergency lit) -------------------------------
for (const l of lanes) {
  const sy = l.points[0]![1];
  o.push(`<circle cx="0" cy="${f(sy)}" r="170" fill="url(#alert)"/>`);
  const collar: Pt[] = [];
  for (let k = 0; k <= 16; k++) {
    const a = -Math.PI / 2 + (k / 16) * Math.PI;
    collar.push([Math.cos(a) * 94, sy + Math.sin(a) * 94]);
  }
  o.push(
    `<path d="M0 ${f(sy - 94)} A94 94 0 0 1 0 ${f(sy + 94)} Z" fill="#070b18" opacity="0.3" transform="translate(5 8)"/>`,
    `<path d="M0 ${f(sy - 94)} A94 94 0 0 1 0 ${f(sy + 94)} Z" fill="url(#hz)" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`,
    `<path d="M0 ${f(sy - 80)} A80 80 0 0 1 0 ${f(sy + 80)} Z" fill="${C.plate}" stroke="${OUT}" stroke-width="4" stroke-linejoin="round"/>`,
    `<path d="M0 ${f(sy - 72)} A72 72 0 0 1 0 ${f(sy - 20)}" fill="none" stroke="${C.plateLight}" stroke-width="3" stroke-linecap="round" opacity="0.8"/>`,
    `<path d="M0 ${f(sy - 58)} A58 58 0 0 1 0 ${f(sy + 58)} Z" fill="#0b1020" stroke="${C.hazard}" stroke-width="4"/>`,
    `<path d="M0 ${f(sy - 40)} A40 40 0 0 1 0 ${f(sy + 40)} Z" fill="#ff4f6a" opacity="0.35"/>`,
    `<path d="M0 ${f(sy - 24)} A24 24 0 0 1 0 ${f(sy + 24)} Z" fill="#ff8a7a" opacity="0.55"/>`,
  );
  for (const dy of [-66, -42, 42, 66]) {
    o.push(`<circle cx="${f(Math.sqrt(Math.max(0, 74 * 74 - dy * dy)) * 0.62)}" cy="${f(sy + dy)}" r="4" fill="#9fb0d0" stroke="${OUT}" stroke-width="2"/>`);
  }
  o.push(
    `<circle cx="104" cy="${f(sy - 44)}" r="5.5" fill="#ff4f6a" stroke="${OUT}" stroke-width="2.5"/><circle cx="104" cy="${f(sy + 44)}" r="5.5" fill="#ff4f6a" stroke="${OUT}" stroke-width="2.5"/>`,
    `<circle cx="104" cy="${f(sy - 44)}" r="22" fill="url(#alert)"/><circle cx="104" cy="${f(sy + 44)}" r="22" fill="url(#alert)"/>`,
  );
  void collar;
}

// ---- props: clustered, depth sorted ---------------------------------------------------------------------
type Draw = (a: string[]) => void;
const queue: { y: number; d: Draw }[] = [];
const placed: Pt[] = [];
const q = (x: number, y: number, d: Draw): void => {
  queue.push({ y, d });
  placed.push([x, y]);
};
const crate = (x: number, y: number, s: number, tone = 0): Draw => (a) => {
  ao(a, x, y + s * 0.5, s);
  const top = tone ? '#8aa0c4' : '#7a8fb2';
  a.push(
    `<rect x="${f(x - s)}" y="${f(y - s * 0.9)}" width="${f(s * 2)}" height="${f(s * 1.8)}" rx="3" fill="${tone ? '#5a6e93' : C.cargo}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`,
    `<rect x="${f(x - s + 3)}" y="${f(y - s * 0.9 + 3)}" width="${f(s * 2 - 6)}" height="${f(s * 0.5)}" rx="2" fill="${top}" opacity="0.85"/>`,
    `<path d="M${f(x - s * 0.1)} ${f(y - s * 0.4)} V${f(y + s * 0.8)} M${f(x - s + 4)} ${f(y + s * 0.2)} H${f(x + s - 4)}" stroke="${OUT}" stroke-width="2" opacity="0.5"/>`,
    `<rect x="${f(x + s * 0.2)}" y="${f(y + s * 0.4)}" width="${f(s * 0.55)}" height="${f(s * 0.3)}" fill="${tone ? C.lamp : C.hazard}" stroke="${OUT}" stroke-width="1.5"/>`,
  );
};
const crates = (x: number, y: number): Draw => (a) => {
  crate(x - 14, y + 6, 11, 0)(a);
  crate(x + 12, y + 8, 9, 1)(a);
  crate(x - 2, y - 10, 8, 1)(a);
};
const vent = (x: number, y: number, r: number): Draw => (a) => {
  a.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 2.4)}" fill="url(#glow)" opacity="0.4"/>`);
  a.push(
    `<rect x="${f(x - r * 1.3)}" y="${f(y - r)}" width="${f(r * 2.6)}" height="${f(r * 2)}" rx="4" fill="#667898" stroke="${OUT}" stroke-width="3"/>`,
    `<rect x="${f(x - r * 0.95)}" y="${f(y - r * 0.65)}" width="${f(r * 1.9)}" height="${f(r * 1.3)}" rx="2" fill="#10182c" stroke="${OUT}" stroke-width="2"/>`,
  );
  for (let k = -1; k <= 1; k++)
    a.push(
      `<path d="M${f(x - r * 0.75)} ${f(y + k * r * 0.4)} H${f(x + r * 0.75)}" stroke="${C.reactor}" stroke-width="3" stroke-linecap="round"/>`,
    );
  a.push(`<path d="M${f(x - r * 0.9)} ${f(y - r * 0.9)} h${f(r * 1.4)}" stroke="#aab9d8" stroke-width="2.5" stroke-linecap="round"/>`);
};
const wreck = (x: number, y: number, r: number, rot: number): Draw => (a) => {
  ao(a, x, y + r * 0.3, r);
  a.push(
    `<g transform="rotate(${f(rot)} ${f(x)} ${f(y)})">`,
    `<polygon points="${pts([[x - r, y + r * 0.4], [x - r * 0.7, y - r * 0.5], [x + r * 0.2, y - r * 0.7], [x + r, y - r * 0.1], [x + r * 0.5, y + r * 0.6]])}" fill="#74849f" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`,
    `<polygon points="${pts([[x - r * 0.85, y + r * 0.1], [x - r * 0.6, y - r * 0.4], [x + r * 0.1, y - r * 0.55], [x - r * 0.3, y + r * 0.05]])}" fill="#a3b3d0" opacity="0.8"/>`,
    `<path d="M${f(x - r * 0.2)} ${f(y - r * 0.1)} l${f(r * 0.4)} ${f(r * 0.3)}" stroke="${OUT}" stroke-width="2.5" stroke-linecap="round"/>`,
    `<circle cx="${f(x + r * 0.35)}" cy="${f(y - r * 0.2)}" r="${f(r * 0.16)}" fill="${C.hazard}" stroke="${OUT}" stroke-width="1.8"/>`,
    '</g>',
  );
};
const mast = (x: number, y: number, h: number): Draw => (a) => {
  ao(a, x, y, 9);
  a.push(`<circle cx="${f(x)}" cy="${f(y - h)}" r="16" fill="url(#lampglow)"/>`);
  a.push(
    `<ellipse cx="${f(x)}" cy="${f(y)}" rx="10" ry="6" fill="#667898" stroke="${OUT}" stroke-width="3"/>`,
    `<path d="M${f(x)} ${f(y)} V${f(y - h)}" stroke="${OUT}" stroke-width="7" stroke-linecap="round"/>`,
    `<path d="M${f(x)} ${f(y)} V${f(y - h)}" stroke="#9fb0d0" stroke-width="3" stroke-linecap="round"/>`,
    `<path d="M${f(x - 9)} ${f(y - h * 0.65)} H${f(x + 9)}" stroke="${OUT}" stroke-width="5" stroke-linecap="round"/>`,
    `<path d="M${f(x - 9)} ${f(y - h * 0.65)} H${f(x + 9)}" stroke="#9fb0d0" stroke-width="2" stroke-linecap="round"/>`,
    `<circle cx="${f(x)}" cy="${f(y - h)}" r="5" fill="${C.lamp}" stroke="${OUT}" stroke-width="2.5"/>`,
  );
};
const cable = (x: number, y: number, l: number, ang: number): Draw => (a) => {
  const dx = Math.cos(ang) * l * 0.5;
  const dy = Math.sin(ang) * l * 0.5;
  const d = `M${f(x - dx)} ${f(y - dy)} q${f(dx)} ${f(dy + 14)} ${f(dx * 2)} ${f(dy * 2)}`;
  a.push(
    `<path d="${d}" fill="none" stroke="${OUT}" stroke-width="9" stroke-linecap="round"/>`,
    `<path d="${d}" fill="none" stroke="#56658a" stroke-width="5" stroke-linecap="round"/>`,
    `<path d="${d}" fill="none" stroke="${C.reactor}" stroke-width="1.8" stroke-linecap="round" stroke-dasharray="6 9" opacity="0.9"/>`,
    `<circle cx="${f(x - dx)}" cy="${f(y - dy)}" r="5" fill="#7a8cb2" stroke="${OUT}" stroke-width="2.5"/><circle cx="${f(x + dx)}" cy="${f(y + dy)}" r="5" fill="#7a8cb2" stroke="${OUT}" stroke-width="2.5"/>`,
  );
};
const scorch = (x: number, y: number, r: number): Draw => (a) => {
  a.push(
    `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(r * 1.4)}" ry="${f(r)}" fill="#0e1424" opacity="0.5"/>`,
    `<path d="M${f(x - r)} ${f(y - 2)} l${f(r * 0.7)} ${f(-r * 0.5)} l${f(r * 0.5)} ${f(r * 0.7)} l${f(r * 0.5)} ${f(-r * 0.4)}" fill="none" stroke="${C.hazard}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity="0.7"/>`,
  );
};
const sparks = (x: number, y: number): Draw => (a) => {
  for (let k = 0; k < 5; k++)
    a.push(
      `<circle cx="${f(x + (rnd() - 0.5) * 40)}" cy="${f(y + (rnd() - 0.5) * 28)}" r="${f(1.6 + rnd() * 1.6)}" fill="${rnd() > 0.5 ? C.reactorLight : C.hazard}" opacity="0.9"/>`,
    );
};

type Maker = (x: number, y: number) => void;
const makers: Maker[] = [
  (x, y) => {
    q(x, y, crates(x, y));
    q(x + 26, y + 14, scorch(x + 26, y + 14, 12));
  },
  (x, y) => {
    q(x, y, vent(x, y, 12 + rnd() * 3));
    q(x + 28, y + 10, wreck(x + 28, y + 10, 7, rnd() * 60));
    q(x - 22, y + 8, sparks(x - 22, y + 8));
  },
  (x, y) => {
    q(x, y, wreck(x, y, 14 + rnd() * 6, rnd() * 90 - 45));
    q(x + 24, y + 10, wreck(x + 24, y + 10, 7, rnd() * 90));
    q(x - 20, y + 14, crate(x - 20, y + 14, 7, 1));
  },
  (x, y) => {
    q(x, y, mast(x, y, 38 + rnd() * 12));
    q(x + 24, y + 6, cable(x + 24, y + 6, 34, rnd() * 3));
    q(x - 20, y + 10, crate(x - 20, y + 10, 7, 0));
  },
  (x, y) => {
    q(x, y, cable(x, y, 44 + rnd() * 20, rnd() * 3));
    q(x + 14, y + 16, sparks(x + 14, y + 16));
    q(x - 24, y + 8, scorch(x - 24, y + 8, 10));
  },
];
const near = (x: number, y: number, d: number): boolean =>
  placed.some(([px, py]) => Math.hypot(px - x, py - y) < d);
let mk = 0;
for (let t = 0, k = 0; t < 2500 && k < 60; t++) {
  const x = 20 + rnd() * (W - 40);
  const y = 20 + rnd() * (H - 40);
  if (!clear(x, y, 26) || near(x, y, 80)) continue;
  makers[mk++ % makers.length]!(x, y);
  k++;
}
for (let gy = 40; gy < H; gy += 70) {
  for (let gx = 40; gx < W; gx += 70) {
    const x = gx + (rnd() - 0.5) * 30;
    const y = gy + (rnd() - 0.5) * 30;
    if (!clear(x, y, 22) || near(x, y, 85)) continue;
    makers[mk++ % makers.length]!(x, y);
  }
}
const smalls: Maker[] = [
  (x, y) => q(x, y, crate(x, y, 8, rnd() > 0.5 ? 1 : 0)),
  (x, y) => q(x, y, wreck(x, y, 7 + rnd() * 3, rnd() * 90)),
  (x, y) => q(x, y, cable(x, y, 28 + rnd() * 12, rnd() * 3)),
  (x, y) => q(x, y, vent(x, y, 8)),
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
for (const cy of [245, 655]) {
  for (let gx = 130; gx < 840; gx += 60) {
    const x = gx + (rnd() - 0.5) * 20;
    const y = cy + (rnd() - 0.5) * 8;
    if (!clear(x, y, 8) || near(x, y, 50)) continue;
    smalls[sm++ % smalls.length]!(x, y);
  }
}
// props on the raised decks: a crate or vent on the larger ones
for (const p of plateaus) {
  const b = bbox(p.poly);
  if (b.y1 - b.y0 < 200) continue;
  for (let k = 0; k < 2; k++) {
    const x = (b.x0 + b.x1) / 2;
    const y = b.y0 + (b.y1 - b.y0) * (0.3 + k * 0.4);
    q(x, y, k ? vent(x, y, 9) : crates(x, y));
  }
}
queue.sort((a, b) => a.y - b.y);
for (const it of queue) it.d(o);

// ---- command core on the right edge at the shared docking collar (G6 exit art) ------------------------
o.push(`<circle cx="${W - 70}" cy="${exitsY[0]}" r="150" fill="url(#lampglow)" opacity="0.45"/>`);
drawExitGate(o, pal, W, { exitsY, housingFill: C.hull, ringFill: C.lamp });

grade(o, W, H, '#4fd8ff', '#1a1030');
drawGateKeepOut(o, map.gate); // invisible: placement keep-out over the exit gate
writeSvg(o, 'assets/svg/maps/bg-orbit-nine.svg');
