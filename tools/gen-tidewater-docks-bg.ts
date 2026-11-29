/**
 * Generates assets/svg/maps/bg-tidewater-docks.svg (1280x900) from src/data/maps/tidewater-docks.json.
 * Run: `node tools/gen-tidewater-docks-bg.ts`. Deterministic (seeded PRNG).
 * A sunny alien harbour. The single boardwalk zig-zags around the piers. blocked[0..4] are water
 * (two slips, two bay halves, the north-east harbour), blocked[5] is a cargo crane base and
 * blocked[6..] are container stacks. The pad zones are floating pontoons (Drone Bay only).
 */
import {
  ao,
  bbox,
  centroid,
  drawLane,
  drawPad,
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
  softPolyShadow,
  svgOpen,
  writeSvg,
} from './gen-common-bg.ts';

const map = loadMap('tidewater-docks');
const pal = loadPalette();
const OUT = pal.outline;
const { w: W, h: H } = map.size;
const WATER_COUNT = 5;
const CRANE_IDX = 5;
const C = {
  ground: '#e6d3a3',
  groundLight: '#f2e3bb',
  groundDark: '#cdb882',
  path: '#a8774a',
  pathLight: '#c79763',
  pathBorder: '#4a3020',
  plank: '#7c5434',
  water: '#2fa6d6',
  waterMid: '#59c3ea',
  waterLight: '#a6e6fb',
  waterDeep: '#1b7fb0',
  foam: '#f4fdff',
  pier: '#8a6038',
  hull: '#6c7a8c',
  crane: '#ff9a3c',
  craneDark: '#c4651a',
  steel: '#8895a8',
  containers: ['#e0524f', '#3f8fd8', '#f2b632', '#4fb98a'],
};
const lanes = groundLanes(map);
const lane = lanes[0]!;
const spawn = lane.points[0]!;
const exit = lane.points[lane.points.length - 1]!;
const rnd = makeRnd(20261130);
const clear = makeClear(
  map,
  (x, y) =>
    (x < 100 && Math.abs(y - spawn[1]) < 110) || (x > W - 130 && Math.abs(y - exit[1]) < 100),
);

const o: string[] = [svgOpen(map)];
o.push(`<defs>
  ${FX_DEFS}
  <radialGradient id="sun" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#fff6c8" stop-opacity="0.55"/><stop offset="1" stop-color="#fff6c8" stop-opacity="0"/></radialGradient>
</defs>`);
o.push(`<rect width="${W}" height="${H}" fill="${C.ground}"/>`);

// worn stone and sand patches
for (let i = 0; i < 46; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  const rx = 40 + rnd() * 80;
  const ry = 14 + rnd() * 26;
  if (!clear(x, y, 20)) continue;
  o.push(
    `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(rx)}" ry="${f(ry)}" fill="${rnd() > 0.5 ? C.groundLight : C.groundDark}" opacity="0.55"/>`,
  );
}
// pebbles and shells
for (let i = 0; i < 70; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  if (!clear(x, y, 6)) continue;
  o.push(
    `<circle cx="${f(x)}" cy="${f(y)}" r="${f(2 + rnd() * 2.5)}" fill="${rnd() > 0.5 ? C.foam : C.groundDark}" stroke="${OUT}" stroke-width="1.5" opacity="0.85"/>`,
  );
}
// bollards, coiled ropes and barrels scattered on the quay
for (let i = 0; i < 26; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  if (!clear(x, y, 14)) continue;
  ao(o, x, y, 10, 0.8);
  if (i % 2 === 0) {
    o.push(
      `<rect x="${f(x - 7)}" y="${f(y - 9)}" width="14" height="18" rx="4" fill="${C.containers[i % 4]}" stroke="${OUT}" stroke-width="3"/>`,
    );
    o.push(
      `<path d="M${f(x - 7)} ${f(y - 2)} H${f(x + 7)} M${f(x - 7)} ${f(y + 4)} H${f(x + 7)}" stroke="${OUT}" stroke-width="2" opacity="0.6"/>`,
    );
  } else {
    o.push(
      `<circle cx="${f(x)}" cy="${f(y)}" r="9" fill="none" stroke="#d9c08a" stroke-width="5"/><circle cx="${f(x)}" cy="${f(y)}" r="9" fill="none" stroke="${OUT}" stroke-width="1.5"/>`,
    );
  }
}

// boardwalk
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
// plank seams across the boardwalk
for (let i = 0; i + 1 < lane.points.length; i++) {
  const a = lane.points[i]!;
  const b = lane.points[i + 1]!;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const ux = (b[0] - a[0]) / len;
  const uy = (b[1] - a[1]) / len;
  const hw = (lane.halfWidth ?? 22) - 2;
  for (let s = 14; s < len - 8; s += 22) {
    const x = a[0] + ux * s;
    const y = a[1] + uy * s;
    o.push(
      `<path d="M${f(x - uy * hw)} ${f(y + ux * hw)} L${f(x + uy * hw)} ${f(y - ux * hw)}" stroke="${C.pathBorder}" stroke-width="2" opacity="0.3"/>`,
    );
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
    ao(o, x, y, 8, 0.8);
    o.push(`<circle cx="${f(x)}" cy="${f(y - 10)}" r="22" fill="url(#sun)"/>`);
    o.push(
      `<rect x="${f(x - 2.5)}" y="${f(y - 12)}" width="5" height="16" rx="2" fill="${C.steel}" stroke="${OUT}" stroke-width="2"/>`,
    );
    o.push(
      `<circle cx="${f(x)}" cy="${f(y - 14)}" r="6" fill="#fff3b0" stroke="${OUT}" stroke-width="3"/>`,
    );
  }
}

// water: quay-edge foam, depth rings, ripples
map.blocked.slice(0, WATER_COUNT).forEach((poly, n) => {
  softPolyShadow(o, poly);
  o.push(
    `<polygon points="${pts(scaled(poly, 1.06))}" fill="${C.foam}" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`,
  );
  o.push(
    `<polygon points="${pts(poly)}" fill="${C.waterDeep}" stroke="${OUT}" stroke-width="4" stroke-linejoin="round"/>`,
  );
  o.push(
    `<polygon points="${pts(scaled(poly, 0.86))}" fill="${C.water}" stroke="${C.waterDeep}" stroke-width="3" stroke-linejoin="round"/>`,
  );
  o.push(
    `<polygon points="${pts(scaled(poly, 0.55, 0, -3))}" fill="${C.waterMid}" stroke="${C.water}" stroke-width="3" stroke-linejoin="round"/>`,
  );
  const b = bbox(poly);
  for (let k = 0; k < 6; k++) {
    const px = b.x0 + (b.x1 - b.x0) * (0.18 + ((k * 0.37 + n * 0.21) % 0.64));
    const py = b.y0 + (b.y1 - b.y0) * (0.2 + ((k * 0.29 + n * 0.13) % 0.6));
    o.push(
      `<path d="M${f(px - 16)} ${f(py)} q8 -6 16 0 t16 0" fill="none" stroke="${C.waterLight}" stroke-width="3" stroke-linecap="round" opacity="0.85"/>`,
    );
  }
});
// open water under and around each pontoon (the pads sit outside the blocked polygons)
for (const poly of map.padZones ?? []) {
  const b = bbox(poly);
  const [cx, cy] = centroid(poly);
  const rx = (b.x1 - b.x0) / 2 + 22;
  const ry = (b.y1 - b.y0) / 2 + 22;
  o.push(
    `<rect x="${f(cx - rx)}" y="${f(cy - ry)}" width="${f(rx * 2)}" height="${f(ry * 2)}" rx="22" fill="${C.water}" stroke="${OUT}" stroke-width="4"/>`,
  );
  o.push(
    `<rect x="${f(cx - rx + 8)}" y="${f(cy - ry + 8)}" width="${f(rx * 2 - 16)}" height="${f(ry * 2 - 16)}" rx="16" fill="${C.waterMid}" opacity="0.7"/>`,
  );
}

// cargo crane base (blocked[5]) and container stacks (rest)
map.blocked.slice(WATER_COUNT).forEach((poly, n) => {
  const idx = n + WATER_COUNT;
  softPolyShadow(o, poly);
  const b = bbox(poly);
  const [cx] = centroid(poly);
  if (idx === CRANE_IDX) {
    o.push(
      `<polygon points="${pts(poly)}" fill="${C.craneDark}" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`,
    );
    o.push(
      `<polygon points="${pts(scaled(poly, 0.82))}" fill="${C.crane}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`,
    );
    // gantry legs, boom and hook
    o.push(
      `<path d="M${f(b.x0 + 8)} ${f(b.y1 - 6)} L${f(cx)} ${f(b.y0 - 30)} L${f(b.x1 - 8)} ${f(b.y1 - 6)}" fill="none" stroke="${OUT}" stroke-width="9" stroke-linejoin="round"/>`,
    );
    o.push(
      `<path d="M${f(b.x0 + 8)} ${f(b.y1 - 6)} L${f(cx)} ${f(b.y0 - 30)} L${f(b.x1 - 8)} ${f(b.y1 - 6)}" fill="none" stroke="${C.crane}" stroke-width="4" stroke-linejoin="round"/>`,
    );
    o.push(
      `<path d="M${f(cx - 70)} ${f(b.y0 - 30)} H${f(cx + 70)}" stroke="${OUT}" stroke-width="12" stroke-linecap="round"/>`,
    );
    o.push(
      `<path d="M${f(cx - 70)} ${f(b.y0 - 30)} H${f(cx + 70)}" stroke="${C.crane}" stroke-width="6" stroke-linecap="round"/>`,
    );
    o.push(
      `<path d="M${f(cx + 52)} ${f(b.y0 - 30)} V${f(b.y0 + 4)}" stroke="${OUT}" stroke-width="3"/><rect x="${f(cx + 44)}" y="${f(b.y0 + 2)}" width="16" height="10" rx="2" fill="${C.steel}" stroke="${OUT}" stroke-width="3"/>`,
    );
    o.push(
      `<circle cx="${f(cx)}" cy="${f(b.y0 - 30)}" r="7" fill="#fff3b0" stroke="${OUT}" stroke-width="3"/>`,
    );
    return;
  }
  // container stack: a pallet plate under four tinted boxes with ribs
  o.push(
    `<polygon points="${pts(poly)}" fill="${C.pier}" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`,
  );
  const cw = (b.x1 - b.x0) / 2;
  const chh = (b.y1 - b.y0) / 2;
  for (let r = 0; r < 2; r++)
    for (let c = 0; c < 2; c++) {
      const col = C.containers[(n * 2 + r * 2 + c) % 4]!;
      const x = b.x0 + c * cw;
      const y = b.y0 + r * chh;
      o.push(
        `<rect x="${f(x + 2)}" y="${f(y + 2)}" width="${f(cw - 4)}" height="${f(chh - 4)}" rx="4" fill="${col}" stroke="${OUT}" stroke-width="4"/>`,
      );
      for (let k = 1; k <= 3; k++)
        o.push(
          `<path d="M${f(x + 2 + ((cw - 4) * k) / 4)} ${f(y + 8)} V${f(y + chh - 8)}" stroke="${OUT}" stroke-width="2" opacity="0.4"/>`,
        );
    }
});

// pontoons (Drone Bay only zones)
for (const poly of map.padZones ?? [])
  drawPad(o, poly, {
    base: C.pier,
    deck: C.pathLight,
    mark: pal.team.cyan ?? '#37d7ff',
    light: C.crane,
    outline: OUT,
  });

// spawn: a cargo hatch on the left edge
{
  const sy = spawn[1];
  o.push(
    `<path d="M0 ${f(sy - 70)} A70 70 0 0 1 0 ${f(sy + 70)} Z" fill="${C.hull}" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`,
  );
  o.push(
    `<path d="M0 ${f(sy - 54)} A54 54 0 0 1 0 ${f(sy + 54)} Z" fill="#0b1020" stroke="${C.crane}" stroke-width="4"/>`,
  );
  o.push(
    `<circle cx="26" cy="${f(sy - 12)}" r="4" fill="#ff4f6a"/><circle cx="26" cy="${f(sy + 12)}" r="4" fill="#ff4f6a"/>`,
  );
}

// harbour core on the right edge, at the end of the boardwalk
{
  const gx = W - 80;
  const ey = exit[1];
  o.push(
    `<rect x="${f(gx - 40)}" y="${f(ey - 52)}" width="${W - gx + 40}" height="104" rx="16" fill="${C.hull}" stroke="${OUT}" stroke-width="4"/>`,
  );
  o.push(
    `<path d="M${f(gx - 40)} ${f(ey)} H${W}" stroke="${pal.team.cyan}" stroke-width="3" stroke-dasharray="10 10" opacity="0.85"/>`,
  );
  o.push(
    `<rect x="${f(gx - 54)}" y="${f(ey - 26)}" width="30" height="52" rx="8" fill="${pal.team.white}" stroke="${OUT}" stroke-width="4"/>`,
  );
  o.push(
    `<circle cx="${W - 20}" cy="${f(ey)}" r="56" fill="${C.crane}" stroke="${OUT}" stroke-width="5"/>`,
  );
  o.push(
    `<circle cx="${W - 20}" cy="${f(ey)}" r="44" fill="${pal.team.white}" stroke="${OUT}" stroke-width="4"/>`,
  );
  o.push(
    `<circle cx="${W - 20}" cy="${f(ey)}" r="20" fill="${pal.team.cyan}" stroke="${OUT}" stroke-width="4"/>`,
  );
  o.push(`<circle cx="${W - 24}" cy="${f(ey - 4)}" r="5" fill="#fff"/>`);
}

grade(o, W, H, '#fff3c8', '#2f7fd0');
writeSvg(o, 'assets/svg/maps/bg-tidewater-docks.svg');
