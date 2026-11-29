/**
 * Generates assets/svg/maps/bg-crystal-caverns.svg (1280x900) from src/data/maps/crystal-caverns.json.
 * Run: `node tools/gen-crystal-caverns-bg.ts`. Deterministic (seeded PRNG).
 * Glowing cave: two weaving ground lanes (they cross twice on purpose), crystal clusters on the
 * blocked polygons, Drone Bay pads as flat glowing slabs, cave mouths left and a resonance core right.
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
  softPolyShadow,
  svgOpen,
  writeSvg,
} from './gen-common-bg.ts';

const map = loadMap('crystal-caverns');
const pal = loadPalette();
const OUT = pal.outline;
const { w: W, h: H } = map.size;
const C = {
  floor: '#2a2547',
  floorLight: '#372f5c',
  floorDark: '#1f1b38',
  path: '#6f6a93',
  pathLight: '#938eb8',
  pathBorder: '#16122b',
  rock: '#4a4272',
  rockDark: '#352f55',
  cyan: '#6fe3ff',
  cyanLight: '#c2f5ff',
  cyanDark: '#2a9bc4',
  violet: '#a77dff',
  violetLight: '#d3bcff',
  violetDark: '#6a43c4',
  pink: '#ff8ad8',
  pinkDark: '#c4479e',
};
const lanes = groundLanes(map);
const rnd = makeRnd(20261201);
const exitsY = [...new Set(lanes.map((l) => l.points[l.points.length - 1]![1]))];
const midY = (Math.min(...exitsY) + Math.max(...exitsY)) / 2;
const clear = makeClear(
  map,
  (x, y) =>
    (x < 100 && lanes.some((l) => Math.abs(y - l.points[0]![1]) < 110)) ||
    (x > W - 130 && Math.abs(y - midY) < 140),
);

const o: string[] = [svgOpen(map)];
o.push(`<defs>
  ${FX_DEFS}
  <radialGradient id="cglow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="${C.cyanLight}" stop-opacity="0.8"/><stop offset="1" stop-color="${C.cyan}" stop-opacity="0"/></radialGradient>
  <radialGradient id="vglow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="${C.violetLight}" stop-opacity="0.75"/><stop offset="1" stop-color="${C.violet}" stop-opacity="0"/></radialGradient>
  <radialGradient id="pglow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ffd0f0" stop-opacity="0.7"/><stop offset="1" stop-color="${C.pink}" stop-opacity="0"/></radialGradient>
</defs>`);
o.push(`<rect width="${W}" height="${H}" fill="${C.floor}"/>`);

// cavern floor: lighter and darker mottling
for (let i = 0; i < 40; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  const r = 40 + rnd() * 70;
  if (!clear(x, y, r * 0.5)) continue;
  o.push(
    `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(r * 1.3)}" ry="${f(r)}" fill="${rnd() > 0.5 ? C.floorLight : C.floorDark}" opacity="0.5"/>`,
  );
}
// small loose rocks
for (let i = 0; i < 70; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  const r = 4 + rnd() * 6;
  if (!clear(x, y, r + 4)) continue;
  ao(o, x, y, r, 0.8);
  o.push(
    `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(r * 1.3)}" ry="${f(r)}" fill="${C.rock}" stroke="${OUT}" stroke-width="2.5"/>`,
  );
}

const shard = (x: number, y: number, h: number, wd: number, tilt: number, a: string, b: string) => {
  const tx = x + tilt;
  const ty = y - h;
  o.push(
    `<polygon points="${pts([
      [x - wd, y],
      [x - wd * 0.6, y - h * 0.7],
      [tx, ty],
      [x + wd * 0.6, y - h * 0.7],
      [x + wd, y],
    ])}" fill="${a}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`,
  );
  o.push(
    `<polygon points="${pts([
      [x - wd * 0.6, y - h * 0.7],
      [tx, ty],
      [x, y - h * 0.15],
    ])}" fill="${b}" opacity="0.9"/>`,
  );
};
const tints = [
  [C.cyan, C.cyanLight],
  [C.violet, C.violetLight],
  [C.pink, '#ffd0f0'],
] as const;

// glowing crystal sprouts on the open floor
for (let i = 0; i < 26; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  if (!clear(x, y, 16)) continue;
  const t = tints[Math.floor(rnd() * 3)]!;
  o.push(
    `<circle cx="${f(x)}" cy="${f(y - 8)}" r="24" fill="url(#${['cglow', 'vglow', 'pglow'][tints.indexOf(t)]})"/>`,
  );
  ao(o, x, y, 9);
  for (let k = 0; k < 3; k++)
    shard(
      x + (k - 1) * 9,
      y + (k === 1 ? 0 : 3),
      16 + rnd() * 14,
      5,
      (rnd() - 0.5) * 8,
      t[0],
      t[1],
    );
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
    stoneLight: C.pathLight,
    outline: OUT,
    rut: C.pathBorder,
    accent: C.cyan,
  });
}

// crystal clusters (blocked polygons): rock base with a crown of big shards
map.blocked.forEach((poly, idx) => {
  const [cx, cy] = centroid(poly);
  const b = bbox(poly);
  const t = tints[idx % 3]!;
  const gl = ['cglow', 'vglow', 'pglow'][idx % 3]!;
  softPolyShadow(o, poly);
  o.push(
    `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(Math.max(b.x1 - b.x0, b.y1 - b.y0) * 0.9)}" fill="url(#${gl})"/>`,
  );
  o.push(
    `<polygon points="${pts(poly)}" fill="${C.rockDark}" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`,
  );
  const n = Math.max(4, Math.round(((b.x1 - b.x0) * (b.y1 - b.y0)) / 2600));
  for (let k = 0; k < n; k++) {
    const x = b.x0 + 14 + rnd() * (b.x1 - b.x0 - 28);
    const y = b.y0 + 24 + rnd() * (b.y1 - b.y0 - 30);
    shard(x, y + 14, 34 + rnd() * 34, 9 + rnd() * 5, (rnd() - 0.5) * 14, t[0], t[1]);
  }
  shard(cx, cy + 18, 64, 15, 4, t[0], t[1]);
});

for (const poly of map.padZones ?? [])
  drawPad(o, poly, {
    base: C.rockDark,
    deck: C.pathLight,
    mark: C.cyan,
    light: C.pink,
    outline: OUT,
  });

// cave mouths on the left edge, one per ground lane
for (const l of lanes) {
  const sy = l.points[0]![1];
  o.push(
    `<path d="M0 ${f(sy - 72)} A72 72 0 0 1 0 ${f(sy + 72)} Z" fill="${C.rock}" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`,
  );
  o.push(
    `<path d="M0 ${f(sy - 54)} A54 54 0 0 1 0 ${f(sy + 54)} Z" fill="#0c0919" stroke="${C.violet}" stroke-width="4"/>`,
  );
  o.push(
    `<circle cx="24" cy="${f(sy - 12)}" r="4" fill="${C.pink}"/><circle cx="24" cy="${f(sy + 12)}" r="4" fill="${C.pink}"/>`,
  );
}

// resonance core on the right edge: a big cyan crystal on a stone plinth
const gx = W - 70;
o.push(`<circle cx="${gx + 20}" cy="${f(midY)}" r="130" fill="url(#cglow)"/>`);
o.push(
  `<rect x="${f(gx - 40)}" y="${f(midY - 90)}" width="${W - gx + 40}" height="180" rx="18" fill="${C.rock}" stroke="${OUT}" stroke-width="4"/>`,
);
o.push(
  `<path d="M${f(gx - 40)} ${f(midY)} H${W}" stroke="${C.cyan}" stroke-width="3" stroke-dasharray="10 10" opacity="0.85"/>`,
);
shard(gx + 18, midY + 48, 120, 34, 0, C.cyan, C.cyanLight);
o.push(`<circle cx="${f(gx + 8)}" cy="${f(midY - 22)}" r="7" fill="#fff"/>`);

grade(o, W, H, '#b48cff', '#6fe3ff');
writeSvg(o, 'assets/svg/maps/bg-crystal-caverns.svg');
