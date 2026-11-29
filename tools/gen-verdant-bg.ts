/**
 * Generates assets/svg/maps/bg-verdant-hollow.svg (1280x900) from src/data/maps/verdant-hollow.json.
 * Run: `node tools/gen-verdant-bg.ts`. Deterministic (seeded PRNG).
 * blocked[0] is drawn as the giant glowing tree, blocked[1] as a pond, the rest as standing stones.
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
const rnd = makeRnd(20261128);
const clear = makeClear(
  map,
  (x, y) =>
    (x < 100 && Math.abs(y - spawn[1]) < 110) || (x > W - 130 && Math.abs(y - exit[1]) < 90),
);

const o: string[] = [svgOpen(map)];
o.push(`<defs>
  ${FX_DEFS}
  <radialGradient id="vglow" cx="50%" cy="50%" r="70%"><stop offset="0" stop-color="#c8fff0" stop-opacity="0.35"/><stop offset="1" stop-color="#1c6f7a" stop-opacity="0.3"/></radialGradient>
  <radialGradient id="orb" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ffffff"/><stop offset="0.4" stop-color="${C.glow}"/><stop offset="1" stop-color="${C.glow}" stop-opacity="0"/></radialGradient>
</defs>`);
o.push(`<rect width="${W}" height="${H}" fill="${C.grass}"/>`);

for (let i = 0; i < 40; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  const rx = 60 + rnd() * 100;
  const ry = 25 + rnd() * 40;
  if (!clear(x, y, 25)) continue;
  o.push(
    `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(rx)}" ry="${f(ry)}" fill="${rnd() > 0.5 ? C.grassLight : C.grassDark}" opacity="0.45"/>`,
  );
}
o.push(`<rect width="${W}" height="${H}" fill="url(#vglow)"/>`);

// grass tufts
for (let i = 0; i < 260; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  if (!clear(x, y, 8)) continue;
  o.push(
    `<path d="M${f(x - 6)} ${f(y)} L${f(x - 2)} ${f(y - 10)} L${f(x)} ${f(y - 2)} L${f(x + 3)} ${f(y - 12)} L${f(x + 6)} ${f(y)}" fill="none" stroke="${C.grassDark}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.8"/>`,
  );
}

// alien flora: glowing mushrooms, bulbs, fern fans
for (let i = 0; i < 70; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  const r = 9 + rnd() * 10;
  if (!clear(x, y, r + 4)) continue;
  const kind = Math.floor(rnd() * 3);
  ao(o, x, y + r * 0.4, r);
  if (kind === 0) {
    o.push(
      `<rect x="${f(x - 3)}" y="${f(y)}" width="6" height="${f(r)}" fill="#f3e6ff" stroke="${OUT}" stroke-width="2.5"/>`,
    );
    o.push(
      `<path d="M${f(x - r)} ${f(y + 2)} A${f(r)} ${f(r)} 0 0 1 ${f(x + r)} ${f(y + 2)} Z" fill="${rnd() > 0.5 ? C.purple : C.pink}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`,
    );
    o.push(
      `<circle cx="${f(x - r * 0.3)}" cy="${f(y - r * 0.35)}" r="${f(r * 0.2)}" fill="${C.glow}"/>`,
    );
  } else if (kind === 1) {
    o.push(
      `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 0.8)}" fill="${C.purpleLight}" stroke="${OUT}" stroke-width="3"/>`,
    );
    o.push(
      `<circle cx="${f(x - r * 0.25)}" cy="${f(y - r * 0.25)}" r="${f(r * 0.25)}" fill="#fff" opacity="0.8"/>`,
    );
    o.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 1.6)}" fill="url(#orb)" opacity="0.35"/>`);
  } else {
    for (let k = -2; k <= 2; k++) {
      const a = -Math.PI / 2 + k * 0.5;
      o.push(
        `<path d="M${f(x)} ${f(y + r * 0.6)} Q${f(x + Math.cos(a) * r * 0.9 + k * 3)} ${f(y + Math.sin(a) * r * 0.6)} ${f(x + Math.cos(a) * r * 1.5)} ${f(y + Math.sin(a) * r * 1.5)}" fill="none" stroke="${OUT}" stroke-width="7" stroke-linecap="round"/>`,
      );
      o.push(
        `<path d="M${f(x)} ${f(y + r * 0.6)} Q${f(x + Math.cos(a) * r * 0.9 + k * 3)} ${f(y + Math.sin(a) * r * 0.6)} ${f(x + Math.cos(a) * r * 1.5)} ${f(y + Math.sin(a) * r * 1.5)}" fill="none" stroke="${C.purple}" stroke-width="3.5" stroke-linecap="round"/>`,
      );
    }
  }
}

// flower clusters and fallen logs (variety pass)
for (let i = 0; i < 70; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  if (!clear(x, y, 18)) continue;
  if (i % 4 === 0) {
    ao(o, x, y + 4, 14, 0.8);
    o.push(
      `<rect x="${f(x - 16)}" y="${f(y - 6)}" width="32" height="12" rx="6" fill="${C.trunk}" stroke="${OUT}" stroke-width="3"/><ellipse cx="${f(x + 16)}" cy="${f(y)}" rx="3.5" ry="6" fill="#c89ab8" stroke="${OUT}" stroke-width="2.5"/><path d="M${f(x - 10)} ${f(y - 2)} h14" stroke="#9a6a90" stroke-width="2.5" stroke-linecap="round"/>`,
    );
  } else {
    for (let k = 0; k < 3; k++) {
      const fx = x + (k - 1) * 9;
      const fy = y + (k % 2) * 5;
      o.push(
        `<path d="M${f(fx)} ${f(fy + 8)} v-8" stroke="#2b8a5e" stroke-width="2.5" stroke-linecap="round"/><circle cx="${f(fx)}" cy="${f(fy - 1)}" r="5" fill="${k === 1 ? '#ffe36b' : C.pink}" stroke="${OUT}" stroke-width="2.5"/><circle cx="${f(fx)}" cy="${f(fy - 1)}" r="1.6" fill="#fff6c8"/>`,
      );
    }
  }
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
}

// blocked areas
map.blocked.forEach((poly, i) => {
  softPolyShadow(o, poly);
  const b = bbox(poly);
  const [cx, cy] = centroid(poly);
  if (i === 0) {
    // giant glowing tree: canopy rings, trunk, bioluminescent orbs
    o.push(
      `<polygon points="${pts(poly)}" fill="${C.purpleDark}" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`,
    );
    o.push(
      `<polygon points="${pts(scaled(poly, 0.88, 0, -4))}" fill="${C.purple}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`,
    );
    o.push(
      `<polygon points="${pts(scaled(poly, 0.62, 0, -8))}" fill="${C.purpleLight}" stroke="${C.purpleDark}" stroke-width="3" stroke-linejoin="round"/>`,
    );
    o.push(
      `<circle cx="${f(cx)}" cy="${f(cy - 8)}" r="26" fill="${C.trunk}" stroke="${OUT}" stroke-width="4"/>`,
    );
    o.push(`<circle cx="${f(cx)}" cy="${f(cy - 8)}" r="14" fill="#8d5a82"/>`);
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2 + rnd() * 0.3;
      const rr = 40 + rnd() * 40;
      const ox = Math.min(b.x1 - 20, Math.max(b.x0 + 20, cx + Math.cos(a) * rr));
      const oy = Math.min(b.y1 - 20, Math.max(b.y0 + 20, cy - 8 + Math.sin(a) * rr * 0.85));
      o.push(`<circle cx="${f(ox)}" cy="${f(oy)}" r="14" fill="url(#orb)"/>`);
      o.push(`<circle cx="${f(ox)}" cy="${f(oy)}" r="4" fill="#fff"/>`);
    }
    o.push(
      `<polygon points="${pts(poly)}" fill="none" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`,
    );
  } else if (i === 1) {
    o.push(
      `<polygon points="${pts(poly)}" fill="${C.pathBorder}" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`,
    );
    o.push(
      `<polygon points="${pts(scaled(poly, 0.92))}" fill="${C.water}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`,
    );
    o.push(
      `<polygon points="${pts(scaled(poly, 0.6, -6, -6))}" fill="${C.waterLight}" opacity="0.6"/>`,
    );
    for (const [fx, fy] of [
      [0.3, 0.45],
      [0.65, 0.6],
      [0.5, 0.3],
    ] as const) {
      const px = b.x0 + (b.x1 - b.x0) * fx;
      const py = b.y0 + (b.y1 - b.y0) * fy;
      o.push(
        `<ellipse cx="${f(px)}" cy="${f(py)}" rx="17" ry="11" fill="#3fb36b" stroke="${OUT}" stroke-width="3"/>`,
      );
      o.push(
        `<circle cx="${f(px + 4)}" cy="${f(py - 3)}" r="4" fill="${C.pink}" stroke="${OUT}" stroke-width="2"/>`,
      );
    }
  } else {
    o.push(
      `<polygon points="${pts(poly)}" fill="${C.stoneDark}" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`,
    );
    o.push(
      `<polygon points="${pts(scaled(poly, 0.85, 0, -4))}" fill="${C.stone}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`,
    );
    for (const [fx, fy] of [
      [0.25, 0.5],
      [0.5, 0.35],
      [0.75, 0.55],
      [0.5, 0.72],
    ] as const) {
      const px = b.x0 + (b.x1 - b.x0) * fx;
      const py = b.y0 + (b.y1 - b.y0) * fy;
      o.push(
        `<rect x="${f(px - 9)}" y="${f(py - 22)}" width="18" height="34" rx="6" fill="${C.stoneLight}" stroke="${OUT}" stroke-width="3.5"/>`,
      );
      o.push(`<circle cx="${f(px)}" cy="${f(py - 8)}" r="4" fill="${C.glow}"/>`);
    }
  }
});

// spawn: alien burrow half-disc on the left edge
const [, sy] = spawn;
o.push(
  `<path d="M0 ${f(sy - 82)} A82 82 0 0 1 0 ${f(sy + 82)} Z" fill="${C.purpleDark}" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`,
);
o.push(
  `<path d="M0 ${f(sy - 64)} A64 64 0 0 1 0 ${f(sy + 64)} Z" fill="#1d0f33" stroke="${C.purpleLight}" stroke-width="4"/>`,
);
o.push(
  `<circle cx="30" cy="${f(sy - 14)}" r="5" fill="${C.pink}"/><circle cx="30" cy="${f(sy + 14)}" r="5" fill="${C.pink}"/>`,
);
for (let k = -3; k <= 3; k++) {
  const a = k * 0.42;
  o.push(
    `<circle cx="${f(Math.cos(a) * 76)}" cy="${f(sy + Math.sin(a) * 76)}" r="8" fill="${C.glow}" stroke="${OUT}" stroke-width="2.5"/>`,
  );
}

// floating raft pads on the pond (Drone Bay only zones): water continues under the raft
for (const poly of map.padZones ?? []) {
  o.push(
    `<polygon points="${pts(poly)}" fill="${C.water}" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`,
  );
  drawPad(o, scaled(poly, 0.9), {
    base: '#a77b4a',
    deck: '#d9b07a',
    mark: pal.team.cyan ?? '#37d7ff',
    light: pal.team.orange ?? '#ff9a3c',
    outline: OUT,
  });
}

// colony core + gate at the lane end
const [ex, ey] = exit;
const gx = ex - 40;
o.push(
  `<rect x="${f(gx - 42)}" y="${f(ey - 62)}" width="${f(W - gx + 42)}" height="124" rx="14" fill="#6c7a8c" stroke="${OUT}" stroke-width="4"/>`,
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
}
o.push(
  `<circle cx="${f(ex - 55)}" cy="${f(ey + 100)}" r="46" fill="${pal.team.orange}" stroke="${OUT}" stroke-width="5"/>`,
);
o.push(
  `<circle cx="${f(ex - 55)}" cy="${f(ey + 100)}" r="36" fill="${pal.team.white}" stroke="${OUT}" stroke-width="4"/>`,
);
o.push(
  `<circle cx="${f(ex - 55)}" cy="${f(ey + 100)}" r="16" fill="${pal.team.cyan}" stroke="${OUT}" stroke-width="4"/>`,
);

grade(o, W, H, '#c8fff0', '#7a4fd0');
writeSvg(o, 'assets/svg/maps/bg-verdant-hollow.svg');
