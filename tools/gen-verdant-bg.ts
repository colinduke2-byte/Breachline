/**
 * Generates assets/svg/maps/bg-verdant-hollow.svg (1280x900) from src/data/maps/verdant-hollow.json.
 * Run: `node tools/gen-verdant-bg.ts`. Deterministic (seeded PRNG).
 * blocked[0] is drawn as the giant glowing tree, blocked[1] as a pond, the rest as standing stones.
 * Wave 7 (P7-05): STYLE-v2 repaint. Layered ground, worn path border, raised plateaus, shoreline pond,
 * clustered flora, glowing spawn rift and base pad. Geometry (path, pads, blockers) is unchanged.
 */
import {
  bbox,
  centroid,
  drawLane,
  drawPad,
  f,
  ao,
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
  softPolyShadow,
  svgOpen,
  writeSvg,
  drawExitGate,
  exitKeepOut,
  drawGateKeepOut,
  inPoly,
  distToPoly,
  type Pt,
} from './gen-common-bg.ts';

const map = loadMap('verdant-hollow');
const pal = loadPalette();
const OUT = pal.outline;
const { w: W, h: H } = map.size;
const C = {
  grass: '#4fc4a6',
  grassLight: '#7fdcbd',
  grassDark: '#34a68c',
  path: '#ead7a6',
  pathLight: '#f6e8c0',
  pathBorder: '#5b3a6e',
  purple: '#8e4fd0',
  purpleLight: '#c07dff',
  purpleDark: '#5c2b94',
  pink: '#ff7ad9',
  glow: '#8ff4ff',
  trunk: '#6e3f63',
  water: '#4fb3e8',
  waterLight: '#9fe0ff',
  stone: '#9a8fb8',
  stoneLight: '#c9c0e0',
  stoneDark: '#675d85',
};
const lanes = groundLanes(map);
const first = lanes[0]!;
const spawn = first.points[0]!;
const exit = first.points[first.points.length - 1]!;
const rnd = makeRnd(20261130);
const clearBase = makeClear(
  map,
  (x, y) => (x < 130 && Math.abs(y - spawn[1]) < 130) || exitKeepOut(W, [exit[1]])(x, y, 0),
);

// ---- raised terrain (pure decoration: buildable area is unchanged) -------------------------
interface Plateau {
  poly: Pt[];
  depth: number;
  top: string;
  topLight: string;
  side: string;
  sideDark: string;
}
const PL = {
  top: '#58c4a2',
  topLight: '#88dcb8',
  side: '#2f7f78',
  sideDark: '#1f5a66',
};
const plateaus: Plateau[] = [
  {
    poly: [
      [890, 600],
      [1030, 580],
      [1170, 610],
      [1205, 700],
      [1160, 805],
      [1000, 840],
      [890, 790],
      [860, 690],
    ],
    depth: 20,
    ...PL,
  },
  {
    poly: [
      [30, 30],
      [240, 18],
      [380, 55],
      [385, 150],
      [300, 208],
      [110, 200],
      [25, 130],
    ],
    depth: 18,
    ...PL,
  },
  {
    poly: [
      [40, 715],
      [220, 695],
      [380, 730],
      [395, 810],
      [250, 850],
      [70, 845],
    ],
    depth: 18,
    ...PL,
  },
  {
    poly: [
      [480, 20],
      [700, 12],
      [950, 22],
      [980, 66],
      [700, 74],
      [490, 66],
    ],
    depth: 12,
    ...PL,
  },
];
const offPlateau = (x: number, y: number, r: number): boolean =>
  plateaus.every((p) => !inPoly(x, y, p.poly) && distToPoly(x, y, p.poly) > r + p.depth + 10);
const clear = (x: number, y: number, r: number): boolean =>
  offPlateau(x, y, r) && clearBase(x, y, r);
const onPlateau = (x: number, y: number, r: number): boolean =>
  plateaus.some((p) => inPoly(x, y, scaled(p.poly, 0.8, 0, -p.depth * 0.3))) && clearBase(x, y, r);

function raised(
  o: string[],
  poly: readonly Pt[],
  depth: number,
  c: { top: string; topLight: string; side: string; sideDark: string },
  sw = 4,
): void {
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
    return { a, b, nx: (sgn * (b[1] - a[1])) / len, ny: (-sgn * (b[0] - a[0])) / len, len };
  });
  // side faces (all quads; the ones facing up are hidden by the top)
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
  o.push(
    `<polygon points="${pts(scaled(poly, 0.9, -3, -3))}" fill="${c.topLight}" opacity="0.28"/>`,
  );
  for (const e of edges) {
    const lit = e.nx * -0.7 + e.ny * -0.7;
    const dark = e.nx * 0.7 + e.ny * 0.7;
    if (lit > 0.3) {
      o.push(
        `<path d="M${f(e.a[0] - e.nx * 4)} ${f(e.a[1] - e.ny * 4)} L${f(e.b[0] - e.nx * 4)} ${f(e.b[1] - e.ny * 4)}" stroke="${c.topLight}" stroke-width="3" stroke-linecap="round" opacity="0.85"/>`,
      );
    } else if (dark > 0.3) {
      o.push(
        `<path d="M${f(e.a[0] - e.nx * 4)} ${f(e.a[1] - e.ny * 4)} L${f(e.b[0] - e.nx * 4)} ${f(e.b[1] - e.ny * 4)}" stroke="${c.sideDark}" stroke-width="3" stroke-linecap="round" opacity="0.4"/>`,
      );
    }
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
  <radialGradient id="vglow" cx="50%" cy="50%" r="70%"><stop offset="0" stop-color="#c8fff0" stop-opacity="0.3"/><stop offset="1" stop-color="#1c6f7a" stop-opacity="0.3"/></radialGradient>
  <radialGradient id="orb" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ffffff"/><stop offset="0.4" stop-color="${C.glow}"/><stop offset="1" stop-color="${C.glow}" stop-opacity="0"/></radialGradient>
  <radialGradient id="orbPink" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ffffff"/><stop offset="0.35" stop-color="${C.pink}"/><stop offset="1" stop-color="${C.pink}" stop-opacity="0"/></radialGradient>
  <radialGradient id="spill" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#8ff4ff" stop-opacity="0.5"/><stop offset="1" stop-color="#8ff4ff" stop-opacity="0"/></radialGradient>
  <radialGradient id="spillPurple" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#c07dff" stop-opacity="0.55"/><stop offset="1" stop-color="#c07dff" stop-opacity="0"/></radialGradient>
</defs>`);
o.push(`<rect width="${W}" height="${H}" fill="${C.grass}"/>`);

// ---- ground layer 1: big soft tonal patches ---------------------------------------------------
const tones = ['#3aa88f', '#2f9680', '#6dd3b3', '#86cf9a', '#45b59a', '#9bdcb0'];
o.push('<g filter="url(#soft2)">');
for (let i = 0; i < 34; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  o.push(
    `<path d="${blob(x, y, 110 + rnd() * 160, 70 + rnd() * 110)}" fill="${tones[i % tones.length]}" opacity="${f(0.42 + rnd() * 0.25)}"/>`,
  );
}
o.push('</g>');
// ground layer 2: crisper mid-size patches (still soft in value)
for (let i = 0; i < 46; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  o.push(
    `<path d="${blob(x, y, 40 + rnd() * 70, 25 + rnd() * 45)}" fill="${i % 2 ? '#2f9a82' : '#7fdcbd'}" opacity="${f(0.16 + rnd() * 0.12)}"/>`,
  );
}
o.push(`<rect width="${W}" height="${H}" fill="url(#vglow)"/>`);

// ground layer 3: fine texture (specks, pebbles, clustered tufts)
for (let i = 0; i < 520; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  o.push(
    `<circle cx="${f(x)}" cy="${f(y)}" r="${f(2.2 + rnd() * 1.4)}" fill="${rnd() > 0.5 ? '#2b8f78' : '#a8ead0'}" opacity="${f(0.35 + rnd() * 0.25)}"/>`,
  );
}
for (let i = 0; i < 90; i++) {
  const cx = rnd() * W;
  const cy = rnd() * H;
  const n = 3 + Math.floor(rnd() * 4);
  for (let k = 0; k < n; k++) {
    const x = cx + (rnd() - 0.5) * 50;
    const y = cy + (rnd() - 0.5) * 34;
    o.push(
      `<path d="M${f(x - 6)} ${f(y)} L${f(x - 2)} ${f(y - 10)} L${f(x)} ${f(y - 2)} L${f(x + 3)} ${f(y - 12)} L${f(x + 6)} ${f(y)}" fill="none" stroke="${rnd() > 0.35 ? C.grassDark : '#2b8f78'}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.8"/>`,
    );
  }
}

// ---- base pad plate sits under the lane end (lane drawn over it) ---------------------------------
const octo = (cx: number, cy: number, r: number): Pt[] =>
  Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r] as Pt;
  });
const baseCx = 1172;
const baseCy = exit[1];
o.push(`<circle cx="${baseCx}" cy="${baseCy}" r="170" fill="url(#spill)"/>`);
o.push(
  `<polygon points="${pts(octo(baseCx + 6, baseCy + 10, 92))}" fill="#0b1226" opacity="0.3" filter="url(#soft)"/>`,
);
o.push(
  `<polygon points="${pts(octo(baseCx, baseCy + 10, 92))}" fill="#2f3a52" stroke="${OUT}" stroke-width="4" stroke-linejoin="round"/>`,
);
o.push(
  `<polygon points="${pts(octo(baseCx, baseCy, 92))}" fill="#6b7890" stroke="${OUT}" stroke-width="4" stroke-linejoin="round"/>`,
);
o.push(
  `<polygon points="${pts(octo(baseCx, baseCy, 80))}" fill="none" stroke="#e8c23a" stroke-width="6" stroke-dasharray="12 12" opacity="0.9"/>`,
);
o.push(
  `<polygon points="${pts(octo(baseCx, baseCy, 68))}" fill="#4b566e" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`,
);
for (const [px, py] of octo(baseCx, baseCy, 86)) {
  o.push(`<circle cx="${f(px)}" cy="${f(py)}" r="9" fill="${pal.team.cyan}" opacity="0.5"/>`);
  o.push(
    `<circle cx="${f(px)}" cy="${f(py)}" r="5" fill="${pal.team.cyanLight}" stroke="${OUT}" stroke-width="2"/>`,
  );
}

// ---- raised plateaus -----------------------------------------------------------------------------------
for (const p of plateaus) {
  raised(o, p.poly, p.depth, p);
  const b = bbox(p.poly);
  const inner = scaled(p.poly, 0.9);
  for (let t = 0, k = 0; t < 400 && k < 70; t++) {
    const x = b.x0 + rnd() * (b.x1 - b.x0);
    const y = b.y0 + rnd() * (b.y1 - b.y0);
    if (!inPoly(x, y, inner)) continue;
    k++;
    if (k % 5 === 0)
      o.push(
        `<path d="M${f(x - 5)} ${f(y)} L${f(x - 2)} ${f(y - 9)} L${f(x)} ${f(y - 2)} L${f(x + 3)} ${f(y - 10)} L${f(x + 5)} ${f(y)}" fill="none" stroke="#2f9a82" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.8"/>`,
      );
    else
      o.push(
        `<circle cx="${f(x)}" cy="${f(y)}" r="${f(2.2 + rnd() * 1.3)}" fill="${k % 2 ? '#2f9a82' : '#a8ead0'}" opacity="0.5"/>`,
      );
  }
}

// ---- path: trampled band, worn border, cast shadow, broken edge stones ---------------------------------
for (const l of lanes) {
  const hw = l.halfWidth ?? 0;
  const d = `M${l.points.map(([x, y]) => `${f(x)} ${f(y)}`).join(' L')}`;
  const st = (w: number, col: string, op: number, extra = ''): string =>
    `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linejoin="round" opacity="${op}" ${extra}/>`;
  o.push(st(2 * hw + 56, '#25806c', 0.5, 'filter="url(#soft)"'));
  o.push(st(2 * hw + 16 + 16, '#4f7a62', 0.6));
  o.push(st(2 * hw + 16 + 12, '#0b1226', 0.2, 'transform="translate(3 6)" filter="url(#soft)"'));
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
    stone: '#3fb36b',
    stoneLight: '#8be59a',
    outline: OUT,
    rut: C.pathBorder,
    accent: C.pink,
  });
  // dirt dabs on the surface and pebbles / tufts spilling over the border
  const hw = l.halfWidth ?? 0;
  for (let i = 0; i + 1 < l.points.length; i++) {
    const a = l.points[i]!;
    const b = l.points[i + 1]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ux = (b[0] - a[0]) / len;
    const uy = (b[1] - a[1]) / len;
    for (let s = 12; s < len - 10; s += 22 + rnd() * 30) {
      const side = rnd() > 0.5 ? 1 : -1;
      const off = hw + 14 + rnd() * 12;
      const x = a[0] + ux * s - uy * side * off;
      const y = a[1] + uy * s + ux * side * off;
      if (rnd() < 0.5) {
        o.push(
          `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(4 + rnd() * 3)}" ry="3.5" fill="${C.stone}" stroke="${OUT}" stroke-width="2"/><ellipse cx="${f(x - 1.5)}" cy="${f(y - 1.2)}" rx="2" ry="1.4" fill="${C.stoneLight}"/>`,
        );
      } else {
        o.push(
          `<path d="M${f(x - 5)} ${f(y + 3)} L${f(x - 2)} ${f(y - 8)} L${f(x + 1)} ${f(y)} L${f(x + 4)} ${f(y - 9)} L${f(x + 6)} ${f(y + 3)}" fill="none" stroke="#2b8f78" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`,
        );
      }
    }
    for (let s = 20; s < len - 20; s += 40 + rnd() * 50) {
      const off = (rnd() - 0.5) * (hw * 1.1);
      const x = a[0] + ux * s - uy * off;
      const y = a[1] + uy * s + ux * off;
      o.push(
        `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(3 + rnd() * 3)}" ry="2.6" fill="#d2bd86" opacity="0.7"/>`,
      );
    }
  }
}

// ---- flora and props, depth sorted --------------------------------------------------------------------
type Draw = (a: string[]) => void;
const queue: { y: number; d: Draw }[] = [];
const placed: Pt[] = [];
const q = (x: number, y: number, d: Draw): void => {
  queue.push({ y, d });
  placed.push([x, y]);
};
const blobCircles = (
  a: string[],
  cs: readonly (readonly [number, number, number])[],
  fill: string,
  sw: number,
): void => {
  for (const [x, y, r] of cs)
    a.push(
      `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${OUT}" stroke="${OUT}" stroke-width="${sw * 2}"/>`,
    );
  for (const [x, y, r] of cs)
    a.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${fill}"/>`);
};

const mushroom =
  (x: number, y: number, r: number, col: string): Draw =>
  (a) => {
    ao(a, x, y + r * 0.4, r);
    a.push(
      `<rect x="${f(x - 3.5)}" y="${f(y)}" width="7" height="${f(r)}" rx="2" fill="#f3e6ff" stroke="${OUT}" stroke-width="2.5"/><rect x="${f(x + 0.5)}" y="${f(y + 1)}" width="3" height="${f(r - 2)}" fill="#cdb8e8"/>`,
    );
    a.push(
      `<path d="M${f(x - r)} ${f(y + 2)} A${f(r)} ${f(r)} 0 0 1 ${f(x + r)} ${f(y + 2)} Z" fill="${col}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`,
    );
    a.push(
      `<path d="M${f(x - r + 3)} ${f(y - 1)} A${f(r - 3)} ${f(r - 3)} 0 0 1 ${f(x - 1)} ${f(y - r + 1)}" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity="0.5"/>`,
    );
    a.push(
      `<path d="M${f(x - r + 2)} ${f(y + 1)} H${f(x + r - 2)}" stroke="#2a1450" stroke-width="3" opacity="0.35"/>`,
    );
    a.push(
      `<circle cx="${f(x + r * 0.35)}" cy="${f(y - r * 0.4)}" r="${f(r * 0.2)}" fill="${C.glow}"/>`,
    );
  };
const bulb =
  (x: number, y: number, r: number): Draw =>
  (a) => {
    ao(a, x, y + r * 0.4, r);
    a.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 2.2)}" fill="url(#orb)" opacity="0.32"/>`);
    a.push(
      `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 0.8)}" fill="${C.purple}" stroke="${OUT}" stroke-width="3"/><circle cx="${f(x - r * 0.12)}" cy="${f(y - r * 0.12)}" r="${f(r * 0.6)}" fill="${C.purpleLight}"/><circle cx="${f(x - r * 0.3)}" cy="${f(y - r * 0.3)}" r="${f(r * 0.22)}" fill="#fff"/>`,
    );
  };
const fern =
  (x: number, y: number, r: number): Draw =>
  (a) => {
    ao(a, x, y + r * 0.5, r);
    for (let k = -2; k <= 2; k++) {
      const ang = -Math.PI / 2 + k * 0.5;
      const d = `M${f(x)} ${f(y + r * 0.6)} Q${f(x + Math.cos(ang) * r * 0.9 + k * 3)} ${f(y + Math.sin(ang) * r * 0.6)} ${f(x + Math.cos(ang) * r * 1.5)} ${f(y + Math.sin(ang) * r * 1.5)}`;
      a.push(
        `<path d="${d}" fill="none" stroke="${OUT}" stroke-width="7" stroke-linecap="round"/>`,
      );
      a.push(
        `<path d="${d}" fill="none" stroke="${C.purple}" stroke-width="4" stroke-linecap="round"/>`,
      );
      a.push(
        `<path d="${d}" fill="none" stroke="${C.purpleLight}" stroke-width="1.5" stroke-linecap="round" transform="translate(-1 -1)" opacity="0.8"/>`,
      );
    }
  };
const flowers =
  (x: number, y: number): Draw =>
  (a) => {
    for (let k = 0; k < 3; k++) {
      const fx = x + (k - 1) * 9;
      const fy = y + (k % 2) * 5;
      a.push(
        `<path d="M${f(fx)} ${f(fy + 8)} v-8" stroke="#2b8a5e" stroke-width="2.5" stroke-linecap="round"/><circle cx="${f(fx)}" cy="${f(fy - 1)}" r="5" fill="${k === 1 ? '#ffe36b' : C.pink}" stroke="${OUT}" stroke-width="2.5"/><circle cx="${f(fx)}" cy="${f(fy - 1)}" r="1.8" fill="#fff6c8"/>`,
      );
    }
  };
const log =
  (x: number, y: number): Draw =>
  (a) => {
    ao(a, x, y + 4, 14, 0.8);
    a.push(
      `<rect x="${f(x - 16)}" y="${f(y - 6)}" width="32" height="12" rx="6" fill="${C.trunk}" stroke="${OUT}" stroke-width="3"/><path d="M${f(x - 10)} ${f(y - 2)} h14" stroke="#a87aa0" stroke-width="2.5" stroke-linecap="round"/><path d="M${f(x - 8)} ${f(y + 3)} h18" stroke="#4a2745" stroke-width="2.5" stroke-linecap="round" opacity="0.6"/><ellipse cx="${f(x + 16)}" cy="${f(y)}" rx="3.5" ry="6" fill="#c89ab8" stroke="${OUT}" stroke-width="2.5"/>`,
    );
  };
const bush =
  (x: number, y: number, r: number): Draw =>
  (a) => {
    ao(a, x, y + r * 0.5, r * 1.1);
    const cs: [number, number, number][] = [
      [x - r * 0.6, y, r * 0.65],
      [x + r * 0.6, y + 1, r * 0.6],
      [x, y - r * 0.45, r * 0.75],
    ];
    blobCircles(a, cs, '#2f9e6e', 2.5);
    for (const [cx, cy, cr] of cs)
      a.push(
        `<circle cx="${f(cx + cr * 0.2)}" cy="${f(cy + cr * 0.25)}" r="${f(cr * 0.7)}" fill="#25805f" opacity="0.7"/>`,
      );
    for (const [cx, cy, cr] of cs)
      a.push(
        `<circle cx="${f(cx - cr * 0.22)}" cy="${f(cy - cr * 0.28)}" r="${f(cr * 0.45)}" fill="#5fd08a" opacity="0.85"/>`,
      );
    a.push(
      `<circle cx="${f(x + r * 0.2)}" cy="${f(y - r * 0.5)}" r="3.5" fill="${C.pink}" stroke="${OUT}" stroke-width="2"/>`,
    );
  };
const rock =
  (x: number, y: number, r: number): Draw =>
  (a) => {
    ao(a, x, y + r * 0.5, r * 1.1);
    const p: Pt[] = [
      [x - r, y + r * 0.3],
      [x - r * 0.7, y - r * 0.5],
      [x - r * 0.1, y - r * 0.85],
      [x + r * 0.7, y - r * 0.45],
      [x + r, y + r * 0.35],
      [x + r * 0.2, y + r * 0.6],
    ];
    a.push(
      `<polygon points="${pts(p)}" fill="${C.stone}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`,
    );
    a.push(
      `<polygon points="${pts([p[3]!, p[4]!, p[5]!, [x + r * 0.1, y - r * 0.05]])}" fill="${C.stoneDark}"/>`,
    );
    a.push(
      `<polygon points="${pts([p[0]!, p[1]!, p[2]!, [x - r * 0.1, y - r * 0.2]])}" fill="${C.stoneLight}" opacity="0.9"/>`,
    );
    a.push(
      `<path d="M${f(x - r * 0.6)} ${f(y - r * 0.45)} q${f(r * 0.4)} ${f(-r * 0.3)} ${f(r * 0.9)} ${f(-r * 0.1)}" fill="none" stroke="#3fb36b" stroke-width="4" stroke-linecap="round"/>`,
    );
  };
const crystal =
  (x: number, y: number, r: number): Draw =>
  (a) => {
    ao(a, x, y + r * 0.3, r);
    a.push(
      `<circle cx="${f(x)}" cy="${f(y - r * 0.4)}" r="${f(r * 1.7)}" fill="url(#orb)" opacity="0.4"/>`,
    );
    for (const [dx, h, w] of [
      [-r * 0.6, 0.9, 0.34],
      [r * 0.55, 0.75, 0.3],
      [0, 1.3, 0.42],
    ] as const) {
      const bx = x + dx;
      const top: Pt = [bx, y - r * h * 1.4];
      const l: Pt = [bx - r * w, y];
      const rr: Pt = [bx + r * w, y];
      a.push(
        `<polygon points="${pts([l, [bx - r * w * 0.8, y - r * h * 0.9], top, [bx + r * w * 0.8, y - r * h * 0.9], rr])}" fill="#5fd8d8" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`,
      );
      a.push(
        `<polygon points="${pts([top, [bx + r * w * 0.8, y - r * h * 0.9], rr, [bx + r * w * 0.1, y]])}" fill="#2fa0b0"/>`,
      );
      a.push(
        `<path d="M${f(bx - r * w * 0.5)} ${f(y - r * h * 0.4)} L${f(bx - r * w * 0.3)} ${f(y - r * h * 0.95)}" stroke="#fff" stroke-width="2.5" stroke-linecap="round" opacity="0.8"/>`,
      );
    }
  };
const reeds =
  (x: number, y: number, r: number): Draw =>
  (a) => {
    ao(a, x, y + 4, r);
    for (let k = -2; k <= 2; k++) {
      const hx = x + k * 6;
      const hh = r * (1.2 + ((k + 3) % 3) * 0.3);
      const d = `M${f(hx)} ${f(y)} Q${f(hx + k * 2)} ${f(y - hh * 0.6)} ${f(hx + k * 3)} ${f(y - hh)}`;
      a.push(
        `<path d="${d}" fill="none" stroke="${OUT}" stroke-width="7" stroke-linecap="round"/>`,
      );
      a.push(
        `<path d="${d}" fill="none" stroke="#3fb36b" stroke-width="3.5" stroke-linecap="round"/>`,
      );
      if (k % 2 === 0)
        a.push(
          `<ellipse cx="${f(hx + k * 3)}" cy="${f(y - hh - 3)}" rx="3.5" ry="6" fill="#8d5a82" stroke="${OUT}" stroke-width="2.5"/>`,
        );
    }
  };
const pebbles =
  (x: number, y: number): Draw =>
  (a) => {
    for (const [dx, dy, rr] of [
      [-7, 2, 5],
      [5, 0, 4],
      [0, 7, 3.5],
    ] as const)
      a.push(
        `<ellipse cx="${f(x + dx)}" cy="${f(y + dy)}" rx="${f(rr * 1.2)}" ry="${f(rr)}" fill="${C.stone}" stroke="${OUT}" stroke-width="2"/><ellipse cx="${f(x + dx - rr * 0.3)}" cy="${f(y + dy - rr * 0.3)}" rx="${f(rr * 0.5)}" ry="${f(rr * 0.35)}" fill="${C.stoneLight}"/>`,
      );
  };
const tuft =
  (x: number, y: number): Draw =>
  (a) => {
    a.push(
      `<path d="M${f(x - 7)} ${f(y)} L${f(x - 3)} ${f(y - 12)} L${f(x)} ${f(y - 3)} L${f(x + 3)} ${f(y - 14)} L${f(x + 7)} ${f(y)}" fill="none" stroke="${OUT}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><path d="M${f(x - 7)} ${f(y)} L${f(x - 3)} ${f(y - 12)} L${f(x)} ${f(y - 3)} L${f(x + 3)} ${f(y - 14)} L${f(x + 7)} ${f(y)}" fill="none" stroke="#3fb36b" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`,
    );
  };

type Kind =
  'mushroom' | 'bulb' | 'fern' | 'flowers' | 'log' | 'bush' | 'rock' | 'crystal' | 'reeds';
const make = (k: Kind, x: number, y: number): { d: Draw; r: number } => {
  const s = rnd();
  switch (k) {
    case 'mushroom':
      return { d: mushroom(x, y, 9 + s * 8, s > 0.5 ? C.purple : C.pink), r: 16 };
    case 'bulb':
      return { d: bulb(x, y, 9 + s * 7), r: 14 };
    case 'fern':
      return { d: fern(x, y, 10 + s * 8), r: 20 };
    case 'flowers':
      return { d: flowers(x, y), r: 14 };
    case 'log':
      return { d: log(x, y), r: 18 };
    case 'bush':
      return { d: bush(x, y, 15 + s * 10), r: 24 };
    case 'rock':
      return { d: rock(x, y, 10 + s * 9), r: 18 };
    case 'crystal':
      return { d: crystal(x, y, 9 + s * 6), r: 18 };
    default:
      return { d: reeds(x, y, 14 + s * 6), r: 16 };
  }
};
const themes: { main: Kind; accent: Kind[] }[] = [
  { main: 'mushroom', accent: ['bulb', 'flowers'] },
  { main: 'fern', accent: ['mushroom', 'bulb'] },
  { main: 'bush', accent: ['flowers', 'fern'] },
  { main: 'rock', accent: ['bush', 'flowers'] },
  { main: 'crystal', accent: ['bulb', 'rock'] },
  { main: 'bulb', accent: ['mushroom', 'fern'] },
  { main: 'log', accent: ['mushroom', 'fern'] },
  { main: 'flowers', accent: ['bush', 'mushroom'] },
];
const free = (x: number, y: number, r: number): boolean =>
  placed.every(([px, py]) => Math.hypot(px - x, py - y) > r);
const cluster = (
  cx: number,
  cy: number,
  th: { main: Kind; accent: Kind[] },
  n: number,
  spread: number,
  ok: (x: number, y: number, r: number) => boolean,
): void => {
  for (let k = 0; k < n; k++) {
    const kind = k < n * 0.7 ? th.main : th.accent[k % th.accent.length]!;
    for (let tries = 0; tries < 12; tries++) {
      const a = rnd() * Math.PI * 2;
      const rr = Math.sqrt(rnd()) * spread;
      const x = cx + Math.cos(a) * rr;
      const y = cy + Math.sin(a) * rr * 0.8;
      const it = make(kind, x, y);
      if (!ok(x, y, it.r) || !free(x, y, it.r * 1.35)) continue;
      q(x, y, it.d);
      break;
    }
  }
};
// main clusters
let made = 0;
for (let tries = 0; tries < 900 && made < 46; tries++) {
  const x = 30 + rnd() * (W - 60);
  const y = 30 + rnd() * (H - 60);
  if (!clear(x, y, 34)) continue;
  if (placed.some(([px, py]) => Math.hypot(px - x, py - y) < 62)) continue;
  cluster(x, y, themes[made % themes.length]!, 6 + Math.floor(rnd() * 5), 52, clear);
  made++;
}
// plateau-top props
for (const p of plateaus) {
  const b = bbox(p.poly);
  for (let t = 0, k = 0; t < 60 && k < (p.depth > 15 ? 7 : 4); t++) {
    const x = b.x0 + rnd() * (b.x1 - b.x0);
    const y = b.y0 + rnd() * (b.y1 - b.y0);
    if (!onPlateau(x, y, 18)) continue;
    cluster(x, y, themes[(k * 3 + 4) % themes.length]!, 4, 34, onPlateau);
    k++;
  }
}
// gap fill: no empty cell larger than ~110 px
for (let gy = 0; gy < H; gy += 110) {
  for (let gx = 0; gx < W; gx += 110) {
    if (placed.some(([px, py]) => Math.abs(px - gx - 55) < 80 && Math.abs(py - gy - 55) < 80))
      continue;
    for (let t = 0; t < 40; t++) {
      const x = gx + rnd() * 110;
      const y = gy + rnd() * 110;
      if (!clear(x, y, 14)) continue;
      const kinds: Kind[] = ['flowers', 'mushroom', 'bulb', 'rock', 'fern'];
      const it = make(kinds[Math.floor(rnd() * kinds.length)]!, x, y);
      q(x, y, it.d);
      if (rnd() > 0.4) q(x + 18, y + 6, pebbles(x + 18, y + 6));
      else q(x - 16, y + 4, tuft(x - 16, y + 4));
      break;
    }
  }
}
queue.sort((a, b) => a.y - b.y);
for (const it of queue) it.d(o);

// ---- blocked areas ---------------------------------------------------------------------------------------
const lobe = (a: string[], x: number, y: number, r: number): void => {
  a.push(
    `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${C.purple}" stroke="${OUT}" stroke-width="3.5"/>`,
  );
  a.push(
    `<circle cx="${f(x + r * 0.18)}" cy="${f(y + r * 0.22)}" r="${f(r * 0.75)}" fill="${C.purpleDark}" opacity="0.65"/>`,
  );
  a.push(
    `<circle cx="${f(x - r * 0.22)}" cy="${f(y - r * 0.26)}" r="${f(r * 0.5)}" fill="${C.purpleLight}" opacity="0.9"/>`,
  );
};
map.blocked.forEach((poly, i) => {
  const b = bbox(poly);
  const [cx, cy] = centroid(poly);
  if (i === 0) {
    // giant glowing tree on a raised root mound
    o.push(`<circle cx="${f(cx)}" cy="${f(cy)}" r="150" fill="url(#spillPurple)"/>`);
    raised(
      o,
      poly,
      22,
      { top: '#4a8a66', topLight: '#7fcf94', side: '#3a2f58', sideDark: '#241c3d' },
      5,
    );
    // roots
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2 + 0.2;
      const x0 = cx + Math.cos(a) * 30;
      const y0 = cy - 6 + Math.sin(a) * 26;
      const x1 = cx + Math.cos(a) * 78;
      const y1 = cy - 6 + Math.sin(a) * 66;
      const d = `M${f(x0)} ${f(y0)} Q${f((x0 + x1) / 2 + 6)} ${f((y0 + y1) / 2 - 8)} ${f(x1)} ${f(y1)}`;
      o.push(
        `<path d="${d}" fill="none" stroke="${OUT}" stroke-width="13" stroke-linecap="round"/>`,
      );
      o.push(
        `<path d="${d}" fill="none" stroke="${C.trunk}" stroke-width="8" stroke-linecap="round"/>`,
      );
      o.push(
        `<path d="${d}" fill="none" stroke="#9b6a90" stroke-width="2.5" stroke-linecap="round" transform="translate(-1.5 -1.5)"/>`,
      );
    }
    ao(o, cx, cy + 20, 70);
    o.push(
      `<circle cx="${f(cx)}" cy="${f(cy - 4)}" r="34" fill="${C.trunk}" stroke="${OUT}" stroke-width="4"/>`,
    );
    o.push(
      `<circle cx="${f(cx + 6)}" cy="${f(cy)}" r="24" fill="#4b2a47" opacity="0.6"/><circle cx="${f(cx - 6)}" cy="${f(cy - 9)}" r="16" fill="#9b6a90"/>`,
    );
    // canopy lobes, back to front
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + 0.3;
      lobe(o, cx + Math.cos(a) * 54, cy - 14 + Math.sin(a) * 44, 36);
    }
    lobe(o, cx - 6, cy - 22, 40);
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2 + rnd() * 0.3;
      const rr = 30 + rnd() * 50;
      const ox = Math.min(b.x1 - 18, Math.max(b.x0 + 18, cx + Math.cos(a) * rr));
      const oy = Math.min(b.y1 - 18, Math.max(b.y0 + 18, cy - 14 + Math.sin(a) * rr * 0.8));
      o.push(`<circle cx="${f(ox)}" cy="${f(oy)}" r="14" fill="url(#orb)"/>`);
      o.push(`<circle cx="${f(ox)}" cy="${f(oy)}" r="4" fill="#fff"/>`);
    }
  } else if (i === 1) {
    // shoreline pond
    softPolyShadow(o, poly);
    o.push(
      `<polygon points="${pts(scaled(poly, 1.32))}" fill="#2f9a82" opacity="0.55" filter="url(#soft)"/>`,
    );
    o.push(`<polygon points="${pts(scaled(poly, 1.12))}" fill="#c9d9a0" opacity="0.9"/>`);
    o.push(`<polygon points="${pts(scaled(poly, 1.08))}" fill="#a9c488"/>`);
    o.push(
      `<polygon points="${pts(poly)}" fill="${OUT}" stroke="${OUT}" stroke-width="6" stroke-linejoin="round"/>`,
    );
    o.push(`<polygon points="${pts(scaled(poly, 0.94))}" fill="#3b8fd0" stroke="none"/>`);
    o.push(`<polygon points="${pts(scaled(poly, 0.76, 2, 3))}" fill="${C.water}"/>`);
    o.push(
      `<polygon points="${pts(scaled(poly, 0.5, -8, -9))}" fill="${C.waterLight}" opacity="0.55"/>`,
    );
    o.push(
      `<polygon points="${pts(scaled(poly, 0.94))}" fill="none" stroke="#e8fbff" stroke-width="2.5" stroke-dasharray="14 8" opacity="0.75"/>`,
    );
    for (const [fx, fy, w] of [
      [0.3, 0.7, 22],
      [0.62, 0.35, 16],
      [0.55, 0.85, 14],
    ] as const) {
      const px = b.x0 + (b.x1 - b.x0) * fx;
      const py = b.y0 + (b.y1 - b.y0) * fy;
      o.push(
        `<path d="M${f(px - w)} ${f(py)} q${f(w)} ${f(-6)} ${f(w * 2)} 0" fill="none" stroke="#e8fbff" stroke-width="2.5" stroke-linecap="round" opacity="0.7"/>`,
      );
    }
    for (const [fx, fy] of [
      [0.3, 0.45],
      [0.65, 0.6],
      [0.5, 0.25],
    ] as const) {
      const px = b.x0 + (b.x1 - b.x0) * fx;
      const py = b.y0 + (b.y1 - b.y0) * fy;
      o.push(
        `<ellipse cx="${f(px)}" cy="${f(py)}" rx="17" ry="11" fill="#3fb36b" stroke="${OUT}" stroke-width="3"/><ellipse cx="${f(px - 3)}" cy="${f(py - 3)}" rx="9" ry="5" fill="#8be59a" opacity="0.8"/>`,
      );
      o.push(
        `<circle cx="${f(px + 4)}" cy="${f(py - 3)}" r="4" fill="${C.pink}" stroke="${OUT}" stroke-width="2"/>`,
      );
    }
    // reeds and rocks on the bank
    for (const [rx, ry] of [
      [b.x0 - 6, b.y1 + 18],
      [b.x1 + 8, b.y1 + 14],
      [b.x0 + 30, b.y1 + 22],
    ] as const) {
      reeds(rx, ry, 15)(o);
    }
    rock(b.x0 - 8, b.y0 + 6, 11)(o);
    rock(b.x1 - 20, b.y0 - 10, 9)(o);
  } else {
    // standing-stone dais
    o.push(`<circle cx="${f(cx)}" cy="${f(cy)}" r="130" fill="url(#spill)" opacity="0.5"/>`);
    raised(
      o,
      poly,
      16,
      { top: '#8f84b0', topLight: '#cfc7e8', side: '#5c5278', sideDark: '#3e3558' },
      5,
    );
    o.push(
      `<polygon points="${pts(scaled(poly, 0.78, 0, 2))}" fill="#7a6f9c" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`,
    );
    for (const [fx, fy] of [
      [0.25, 0.55],
      [0.5, 0.4],
      [0.75, 0.58],
      [0.5, 0.78],
    ] as const) {
      const px = b.x0 + (b.x1 - b.x0) * fx;
      const py = b.y0 + (b.y1 - b.y0) * fy;
      ao(o, px, py + 12, 14);
      o.push(
        `<rect x="${f(px - 11)}" y="${f(py - 28)}" width="22" height="42" rx="7" fill="${C.stoneLight}" stroke="${OUT}" stroke-width="3.5"/>`,
      );
      o.push(
        `<rect x="${f(px + 2)}" y="${f(py - 26)}" width="8" height="38" rx="4" fill="${C.stone}"/>`,
      );
      o.push(
        `<circle cx="${f(px)}" cy="${f(py - 12)}" r="9" fill="url(#orb)" opacity="0.7"/><circle cx="${f(px)}" cy="${f(py - 12)}" r="4" fill="${C.glow}" stroke="${OUT}" stroke-width="2"/>`,
      );
    }
  }
});

// ---- spawn rift: glowing burrow on the left edge ----------------------------------------------------------
const [, sy] = spawn;
o.push(`<circle cx="0" cy="${f(sy)}" r="170" fill="url(#spillPurple)"/>`);
for (let k = -5; k <= 5; k++) {
  if (Math.abs(k) < 1) continue;
  const a = k * 0.27 + (rnd() - 0.5) * 0.1;
  const r0 = 86;
  const r1 = 108 + rnd() * 26;
  o.push(
    `<path d="M${f(Math.cos(a) * r0)} ${f(sy + Math.sin(a) * r0)} L${f((Math.cos(a) * (r0 + r1)) / 2 + 4)} ${f(sy + (Math.sin(a) * (r0 + r1)) / 2 + 5)} L${f(Math.cos(a) * r1)} ${f(sy + Math.sin(a) * r1)}" fill="none" stroke="#1d5f58" stroke-width="3.5" stroke-linecap="round" opacity="0.7"/>`,
  );
}
o.push(
  `<path d="M0 ${f(sy - 98)} A98 98 0 0 1 0 ${f(sy + 98)} Z" fill="#3a2f58" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`,
);
for (let k = -4; k <= 4; k++) {
  const a = k * 0.34;
  const x = Math.cos(a) * 91;
  const y = sy + Math.sin(a) * 91;
  o.push(
    `<rect x="-7" y="-9" width="14" height="18" rx="4" transform="translate(${f(x)} ${f(y)}) rotate(${f((a * 180) / Math.PI)})" fill="#9a8fb8" stroke="${OUT}" stroke-width="2.5"/>`,
  );
}
o.push(
  `<path d="M0 ${f(sy - 82)} A82 82 0 0 1 0 ${f(sy + 82)} Z" fill="${C.purpleDark}" stroke="${OUT}" stroke-width="4" stroke-linejoin="round"/>`,
);
o.push(
  `<path d="M0 ${f(sy - 64)} A64 64 0 0 1 0 ${f(sy + 64)} Z" fill="#1d0f33" stroke="${C.purpleLight}" stroke-width="4"/>`,
);
o.push(`<path d="M0 ${f(sy - 46)} A46 46 0 0 1 0 ${f(sy + 46)} Z" fill="#3a1a66"/>`);
o.push(`<path d="M0 ${f(sy - 30)} A30 30 0 0 1 0 ${f(sy + 30)} Z" fill="#6a2fb0"/>`);
o.push(`<circle cx="2" cy="${f(sy)}" r="50" fill="url(#orbPink)" opacity="0.9"/>`);
for (const [r, sw] of [
  [56, 3],
  [38, 3],
] as const)
  o.push(
    `<path d="M${f(Math.cos(-1.1) * r)} ${f(sy + Math.sin(-1.1) * r)} A${r} ${r} 0 0 1 ${f(Math.cos(1.1) * r)} ${f(sy + Math.sin(1.1) * r)}" fill="none" stroke="${C.purpleLight}" stroke-width="${sw}" stroke-linecap="round" opacity="0.8" stroke-dasharray="18 10"/>`,
  );
o.push(
  `<circle cx="30" cy="${f(sy - 14)}" r="5.5" fill="${C.pink}" stroke="${OUT}" stroke-width="2"/><circle cx="30" cy="${f(sy + 14)}" r="5.5" fill="${C.pink}" stroke="${OUT}" stroke-width="2"/>`,
);
for (let k = -3; k <= 3; k++) {
  const a = k * 0.42;
  o.push(
    `<circle cx="${f(Math.cos(a) * 76)}" cy="${f(sy + Math.sin(a) * 76)}" r="8" fill="${C.glow}" stroke="${OUT}" stroke-width="2.5"/><circle cx="${f(Math.cos(a) * 76 - 2)}" cy="${f(sy + Math.sin(a) * 76 - 2)}" r="2.5" fill="#fff"/>`,
  );
}
for (const [x, y] of [
  [96, -40],
  [112, 22],
  [70, 70],
  [84, -74],
  [118, -8],
] as const)
  o.push(`<circle cx="${x}" cy="${f(sy + y)}" r="6" fill="url(#orbPink)" opacity="0.9"/>`);

// ---- floating raft pads on the pond (Drone Bay only zones) --------------------------------------------------
for (const poly of map.padZones ?? []) {
  o.push(`<polygon points="${pts(scaled(poly, 1.2))}" fill="#c9d9a0" opacity="0.9"/>`);
  o.push(
    `<polygon points="${pts(poly)}" fill="#3b8fd0" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`,
  );
  o.push(`<polygon points="${pts(scaled(poly, 0.9, 3, 4))}" fill="${C.water}"/>`);
  o.push(
    `<polygon points="${pts(scaled(poly, 0.97))}" fill="none" stroke="#e8fbff" stroke-width="2.5" stroke-dasharray="14 8" opacity="0.7"/>`,
  );
  drawPad(o, scaled(poly, 0.9), {
    base: '#a77b4a',
    deck: '#d9b07a',
    mark: pal.team.cyan ?? '#37d7ff',
    light: pal.team.orange ?? '#ff9a3c',
    outline: OUT,
  });
}

// ---- colony core + gate at the lane end (G6 exit art: gate and core no longer overlap) -----------------------
drawExitGate(o, pal, W, { exitsY: [exit[1]], housingFill: '#6c7a8c', ringFill: pal.team.orange! });
o.push(`<circle cx="${W - 78}" cy="${f(baseCy)}" r="120" fill="url(#spill)" opacity="0.28"/>`);

grade(o, W, H, '#c8fff0', '#7a4fd0');
drawGateKeepOut(o, map.gate); // invisible: placement keep-out over the exit gate
writeSvg(o, 'assets/svg/maps/bg-verdant-hollow.svg');
