/**
 * Generates assets/svg/maps/bg-cinder-rift.svg (1280x900) from src/data/maps/cinder-rift.json.
 * Run: `node tools/gen-cinder-rift-bg.ts`. Deterministic (seeded PRNG).
 * Every blocked polygon is drawn as a lava pool (no-build); the pad zone is a basalt shelf; both
 * ground lanes merge at (250, 450) and share one causeway to the forge core on the right edge.
 */
import {
  bbox,
  distToPolyline,
  drawLane,
  drawPad,
  f,
  groundLanes,
  loadMap,
  loadPalette,
  makeClear,
  makeRnd,
  pts,
  scaled,
  svgOpen,
  writeSvg,
} from './gen-common-bg.ts';

const map = loadMap('cinder-rift');
const pal = loadPalette();
const OUT = pal.outline;
const { w: W, h: H } = map.size;
const C = {
  rock: '#4a3a3c',
  rockLight: '#5d4a4b',
  rockDark: '#392c2f',
  path: '#8a7a74',
  pathLight: '#a89690',
  pathBorder: '#2a1f22',
  lava: '#ff6a2b',
  lavaHot: '#ffb23c',
  lavaCore: '#ffe27a',
  crust: '#2f2326',
  shelf: '#3a2e33',
  ember: '#ff8a3c',
  hull: '#6c7a8c',
};
const lanes = groundLanes(map);
const rnd = makeRnd(20261130);
const exitY = lanes[0]!.points[lanes[0]!.points.length - 1]![1];
const clear = makeClear(
  map,
  (x, y) =>
    (x < 100 && lanes.some((l) => Math.abs(y - l.points[0]![1]) < 110)) ||
    (x > W - 130 && Math.abs(y - exitY) < 150),
);

const o: string[] = [svgOpen(map)];
o.push(`<defs>
  <radialGradient id="glow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ffb23c" stop-opacity="0.75"/><stop offset="1" stop-color="#ff6a2b" stop-opacity="0"/></radialGradient>
  <radialGradient id="heat" cx="50%" cy="55%" r="80%"><stop offset="0" stop-color="#7a3a2a" stop-opacity="0.35"/><stop offset="1" stop-color="#1a1014" stop-opacity="0.45"/></radialGradient>
</defs>`);
o.push(`<rect width="${W}" height="${H}" fill="${C.rock}"/>`);
for (let i = 0; i < 44; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  const rx = 50 + rnd() * 100;
  const ry = 14 + rnd() * 28;
  if (!clear(x, y, 20)) continue;
  o.push(
    `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(rx)}" ry="${f(ry)}" fill="${rnd() > 0.5 ? C.rockLight : C.rockDark}" opacity="0.6"/>`,
  );
}
o.push(`<rect width="${W}" height="${H}" fill="url(#heat)"/>`);
// glowing cracks in the basalt
for (let i = 0; i < 26; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  if (!clear(x, y, 40)) continue;
  const a = rnd() * Math.PI;
  const l = 30 + rnd() * 40;
  o.push(
    `<path d="M${f(x)} ${f(y)} l${f(Math.cos(a) * l * 0.5)} ${f(Math.sin(a) * l * 0.5 + 6)} l${f(Math.cos(a) * l * 0.5)} ${f(Math.sin(a) * l * 0.5 - 6)}" fill="none" stroke="${C.lava}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity="0.8"/>`,
  );
}
// embers
for (let i = 0; i < 140; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  if (!clear(x, y, 4)) continue;
  o.push(
    `<circle cx="${f(x)}" cy="${f(y)}" r="${f(1.3 + rnd() * 2)}" fill="${rnd() > 0.5 ? C.ember : C.lavaHot}" opacity="0.85"/>`,
  );
}
// slag boulders
for (let i = 0; i < 30; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  const r = 7 + rnd() * 8;
  if (!clear(x, y, r + 3)) continue;
  o.push(
    `<ellipse cx="${f(x)}" cy="${f(y + r * 0.5)}" rx="${f(r * 1.2)}" ry="${f(r * 0.5)}" fill="#000" opacity="0.2"/>`,
  );
  o.push(
    `<polygon points="${pts([
      [x - r, y + r * 0.4],
      [x - r * 0.4, y - r * 0.7],
      [x + r * 0.6, y - r * 0.5],
      [x + r, y + r * 0.3],
      [x + r * 0.2, y + r * 0.8],
    ])}" fill="${C.rockLight}" stroke="${OUT}" stroke-width="2.5" stroke-linejoin="round"/>`,
  );
}

for (const l of lanes)
  drawLane(o, l, {
    border: C.pathBorder,
    surface: C.path,
    light: C.pathLight,
    detail: C.pathBorder,
  });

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
      o.push(`<circle cx="${f(x)}" cy="${f(y)}" r="24" fill="url(#glow)"/>`);
      o.push(
        `<circle cx="${f(x)}" cy="${f(y)}" r="7" fill="${C.ember}" stroke="${OUT}" stroke-width="3"/>`,
      );
    }
  }
}

// lava pools (blocked: no build)
map.blocked.forEach((poly, n) => {
  o.push(`<polygon points="${pts(scaled(poly, 1.12, 6, 10))}" fill="#000" opacity="0.25"/>`);
  o.push(
    `<polygon points="${pts(poly)}" fill="${C.crust}" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`,
  );
  o.push(
    `<polygon points="${pts(scaled(poly, 0.88))}" fill="${C.lava}" stroke="${C.crust}" stroke-width="3" stroke-linejoin="round"/>`,
  );
  o.push(
    `<polygon points="${pts(scaled(poly, 0.6, 0, -2))}" fill="${C.lavaHot}" stroke="${C.lava}" stroke-width="3" stroke-linejoin="round"/>`,
  );
  const b = bbox(poly);
  for (let k = 0; k < 4; k++) {
    const px = b.x0 + (b.x1 - b.x0) * (0.2 + k * 0.2);
    const py = b.y0 + (b.y1 - b.y0) * (0.4 + ((k + n) % 2) * 0.25);
    o.push(
      `<ellipse cx="${f(px)}" cy="${f(py)}" rx="${14 + (k % 2) * 6}" ry="6" fill="${C.lavaCore}" opacity="0.85"/>`,
    );
  }
});

// basalt shelf (Drone Bay only zone)
for (const poly of map.padZones ?? [])
  drawPad(o, poly, {
    base: C.shelf,
    deck: C.rockLight,
    mark: pal.team.cyan ?? '#37d7ff',
    light: C.ember,
    outline: OUT,
  });

// spawn vents on the left edge, one per ground lane
for (const l of lanes) {
  const sy = l.points[0]![1];
  o.push(
    `<path d="M0 ${f(sy - 70)} A70 70 0 0 1 0 ${f(sy + 70)} Z" fill="${C.rockDark}" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`,
  );
  o.push(
    `<path d="M0 ${f(sy - 54)} A54 54 0 0 1 0 ${f(sy + 54)} Z" fill="#14090c" stroke="${C.lava}" stroke-width="4"/>`,
  );
  o.push(
    `<circle cx="26" cy="${f(sy - 12)}" r="4" fill="#ff4f6a"/><circle cx="26" cy="${f(sy + 12)}" r="4" fill="#ff4f6a"/>`,
  );
}

// forge core on the right edge, at the end of the shared causeway
const gx = W - 80;
o.push(
  `<rect x="${f(gx - 40)}" y="${f(exitY - 52)}" width="${W - gx + 40}" height="104" rx="16" fill="${C.hull}" stroke="${OUT}" stroke-width="4"/>`,
);
o.push(
  `<path d="M${f(gx - 40)} ${f(exitY)} H${W}" stroke="${pal.team.cyan}" stroke-width="3" stroke-dasharray="10 10" opacity="0.85"/>`,
);
o.push(
  `<rect x="${f(gx - 54)}" y="${f(exitY - 26)}" width="30" height="52" rx="8" fill="${pal.team.white}" stroke="${OUT}" stroke-width="4"/>`,
);
o.push(
  `<circle cx="${W - 20}" cy="${f(exitY)}" r="56" fill="${C.ember}" stroke="${OUT}" stroke-width="5"/>`,
);
o.push(
  `<circle cx="${W - 20}" cy="${f(exitY)}" r="44" fill="${pal.team.white}" stroke="${OUT}" stroke-width="4"/>`,
);
o.push(
  `<circle cx="${W - 20}" cy="${f(exitY)}" r="20" fill="${pal.team.cyan}" stroke="${OUT}" stroke-width="4"/>`,
);
o.push(`<circle cx="${W - 24}" cy="${f(exitY - 4)}" r="5" fill="#fff"/>`);
void H;

writeSvg(o, 'assets/svg/maps/bg-cinder-rift.svg');
