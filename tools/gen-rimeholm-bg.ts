/**
 * Generates assets/svg/maps/bg-rimeholm-colony.svg (1280x900) from src/data/maps/rimeholm-colony.json.
 * Run: `node tools/gen-rimeholm-bg.ts`. Deterministic (seeded PRNG).
 * Every blocked polygon is drawn as a frozen ridge; both ground lanes end at the colony core.
 */
import {
  ao,
  bbox,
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
  makeClear,
  makeRnd,
  pts,
  scaled,
  softPolyShadow,
  svgOpen,
  writeSvg,
} from './gen-common-bg.ts';

const map = loadMap('rimeholm-colony');
const pal = loadPalette();
const OUT = pal.outline;
const { w: W, h: H } = map.size;
const C = {
  ice: '#d3eaf7',
  iceLight: '#eef8ff',
  iceDark: '#a9cde5',
  path: '#8fb0cd',
  pathLight: '#b3cde2',
  pathBorder: '#33506f',
  ridge: '#5d86ad',
  ridgeLight: '#a9d0ec',
  ridgeDark: '#3b5f84',
  lamp: pal.team.orange,
  hull: '#6c7a8c',
};
const lanes = groundLanes(map);
const rnd = makeRnd(20261129);
const exitsY = lanes.map((l) => l.points[l.points.length - 1]![1]);
const midY = (Math.min(...exitsY) + Math.max(...exitsY)) / 2;
const clear = makeClear(
  map,
  (x, y) =>
    (x < 100 && lanes.some((l) => Math.abs(y - l.points[0]![1]) < 110)) ||
    (x > W - 130 && Math.abs(y - midY) < 150),
);

const o: string[] = [svgOpen(map)];
o.push(`<defs>
  ${FX_DEFS}
  <radialGradient id="aurora" cx="50%" cy="40%" r="75%"><stop offset="0" stop-color="#ffffff" stop-opacity="0.5"/><stop offset="1" stop-color="#7fb3d8" stop-opacity="0.3"/></radialGradient>
  <radialGradient id="lampglow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ffd9a0" stop-opacity="0.9"/><stop offset="1" stop-color="#ff9a3c" stop-opacity="0"/></radialGradient>
</defs>`);
o.push(`<rect width="${W}" height="${H}" fill="${C.ice}"/>`);
for (let i = 0; i < 40; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  const rx = 50 + rnd() * 100;
  const ry = 14 + rnd() * 28;
  if (!clear(x, y, 20)) continue;
  o.push(
    `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(rx)}" ry="${f(ry)}" fill="${rnd() > 0.5 ? C.iceLight : C.iceDark}" opacity="0.55"/>`,
  );
}
o.push(`<rect width="${W}" height="${H}" fill="url(#aurora)"/>`);
// ice cracks and snow sparkles
for (let i = 0; i < 30; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  if (!clear(x, y, 40)) continue;
  const a = rnd() * Math.PI;
  const l = 30 + rnd() * 40;
  o.push(
    `<path d="M${f(x)} ${f(y)} l${f(Math.cos(a) * l * 0.5)} ${f(Math.sin(a) * l * 0.5 + 6)} l${f(Math.cos(a) * l * 0.5)} ${f(Math.sin(a) * l * 0.5 - 6)}" fill="none" stroke="${C.iceDark}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`,
  );
}
for (let i = 0; i < 160; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  if (!clear(x, y, 4)) continue;
  o.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(1.5 + rnd() * 2)}" fill="#fff" opacity="0.9"/>`);
}
// snow-capped boulders
for (let i = 0; i < 34; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  const r = 7 + rnd() * 8;
  if (!clear(x, y, r + 3)) continue;
  ao(o, x, y + r * 0.2, r);
  o.push(
    `<polygon points="${pts([
      [x - r, y + r * 0.4],
      [x - r * 0.4, y - r * 0.7],
      [x + r * 0.6, y - r * 0.5],
      [x + r, y + r * 0.3],
      [x + r * 0.2, y + r * 0.8],
    ])}" fill="${C.ridge}" stroke="${OUT}" stroke-width="2.5" stroke-linejoin="round"/>`,
  );
  o.push(
    `<path d="M${f(x - r * 0.7)} ${f(y - r * 0.1)} L${f(x - r * 0.4)} ${f(y - r * 0.7)} L${f(x + r * 0.6)} ${f(y - r * 0.5)} L${f(x + r * 0.7)} ${f(y - r * 0.1)} Z" fill="#fff"/>`,
  );
}

// frosted pines and ice crystals (variety pass)
for (let i = 0; i < 70; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  if (!clear(x, y, 22)) continue;
  if (i % 3 === 0) {
    ao(o, x, y + 14, 14);
    o.push(
      `<rect x="${f(x - 3)}" y="${f(y + 8)}" width="6" height="9" fill="#6b4a3a" stroke="${OUT}" stroke-width="2.5"/>`,
    );
    for (let k = 0; k < 3; k++) {
      const yy = y + 10 - k * 11;
      const ww = 17 - k * 4;
      o.push(
        `<polygon points="${pts([
          [x - ww, yy],
          [x, yy - 15],
          [x + ww, yy],
        ])}" fill="#3f8f7a" stroke="${OUT}" stroke-width="2.5" stroke-linejoin="round"/><path d="M${f(x - ww * 0.55)} ${f(yy - 5)} L${f(x)} ${f(yy - 15)} L${f(x + ww * 0.55)} ${f(yy - 5)} Q${f(x)} ${f(yy - 9)} ${f(x - ww * 0.55)} ${f(yy - 5)} Z" fill="#fff"/>`,
      );
    }
  } else {
    ao(o, x, y + 6, 11, 0.8);
    o.push(
      `<g stroke="${OUT}" stroke-width="2.5" stroke-linejoin="round"><polygon points="${pts([
        [x - 11, y + 8],
        [x - 6, y - 12],
        [x, y + 8],
      ])}" fill="#8fe0ff"/><polygon points="${pts([
        [x - 1, y + 9],
        [x + 5, y - 17],
        [x + 12, y + 9],
      ])}" fill="#c8f3ff"/></g><path d="M${f(x + 4)} ${f(y - 9)} v10" stroke="#fff" stroke-width="2" stroke-linecap="round"/>`,
    );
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
    stone: '#eef8ff',
    stoneLight: '#ffffff',
    outline: C.pathBorder,
    rut: C.pathBorder,
    accent: '#8fe0ff',
  });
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
      o.push(`<circle cx="${f(x)}" cy="${f(y)}" r="24" fill="url(#lampglow)"/>`);
      o.push(
        `<circle cx="${f(x)}" cy="${f(y)}" r="7" fill="${C.lamp}" stroke="${OUT}" stroke-width="3"/>`,
      );
    }
  }
}

// frozen ridges
map.blocked.forEach((poly) => {
  softPolyShadow(o, poly);
  o.push(
    `<polygon points="${pts(poly)}" fill="${C.ridgeDark}" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`,
  );
  o.push(
    `<polygon points="${pts(scaled(poly, 0.9, 0, -4))}" fill="${C.ridge}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`,
  );
  o.push(
    `<polygon points="${pts(scaled(poly, 0.7, 0, -8))}" fill="${C.ridgeLight}" stroke="${C.ridgeDark}" stroke-width="3" stroke-linejoin="round"/>`,
  );
  const b = bbox(poly);
  for (let k = 0; k < 5; k++) {
    const px = b.x0 + (b.x1 - b.x0) * (0.15 + k * 0.17);
    const py = b.y0 + (b.y1 - b.y0) * (0.35 + (k % 2) * 0.3);
    const hh = 30 + (k % 3) * 8;
    o.push(
      `<polygon points="${pts([
        [px - 12, py + 14],
        [px, py - hh],
        [px + 12, py + 14],
      ])}" fill="#e6f7ff" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`,
    );
    o.push(
      `<path d="M${f(px)} ${f(py - hh)} L${f(px + 12)} ${f(py + 14)} L${f(px + 2)} ${f(py + 14)} Z" fill="#b8e3f7"/>`,
    );
  }
});

// frozen landing pad (Drone Bay only zone)
for (const poly of map.padZones ?? [])
  drawPad(o, poly, {
    base: C.ridgeDark,
    deck: C.iceLight,
    mark: pal.team.cyan ?? '#37d7ff',
    light: C.lamp ?? '#ff9a3c',
    outline: OUT,
  });

// spawn hatches on the left edge, one per ground lane
for (const l of lanes) {
  const sy = l.points[0]![1];
  o.push(
    `<path d="M0 ${f(sy - 70)} A70 70 0 0 1 0 ${f(sy + 70)} Z" fill="${C.ridgeDark}" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`,
  );
  o.push(
    `<path d="M0 ${f(sy - 54)} A54 54 0 0 1 0 ${f(sy + 54)} Z" fill="#101a2c" stroke="${C.ridgeLight}" stroke-width="4"/>`,
  );
  o.push(
    `<circle cx="26" cy="${f(sy - 12)}" r="4" fill="#ff4f6a"/><circle cx="26" cy="${f(sy + 12)}" r="4" fill="#ff4f6a"/>`,
  );
  for (let k = -2; k <= 2; k++) {
    const a = k * 0.5;
    o.push(
      `<rect x="${f(Math.cos(a) * 64 - 6)}" y="${f(sy + Math.sin(a) * 64 - 6)}" width="12" height="12" rx="3" fill="${k % 2 === 0 ? C.lamp : '#1b2233'}" stroke="${OUT}" stroke-width="2.5"/>`,
    );
  }
}

// colony core: a domed hub on the right edge between the two lane exits
const gx = W - 80;
const top = Math.min(...exitsY) - 40;
const bot = Math.max(...exitsY) + 40;
o.push(
  `<rect x="${f(gx - 40)}" y="${f(top)}" width="${W - gx + 40}" height="${f(bot - top)}" rx="16" fill="${C.hull}" stroke="${OUT}" stroke-width="4"/>`,
);
for (const y of exitsY) {
  o.push(
    `<path d="M${f(gx - 40)} ${f(y)} H${W}" stroke="${pal.team.cyan}" stroke-width="3" stroke-dasharray="10 10" opacity="0.85"/>`,
  );
  o.push(
    `<rect x="${f(gx - 54)}" y="${f(y - 26)}" width="30" height="52" rx="8" fill="${pal.team.white}" stroke="${OUT}" stroke-width="4"/>`,
  );
  o.push(
    `<circle cx="${f(gx - 39)}" cy="${f(y)}" r="9" fill="${pal.team.cyan}" stroke="${OUT}" stroke-width="3"/>`,
  );
}
o.push(
  `<circle cx="${W - 20}" cy="${f(midY)}" r="56" fill="${C.lamp}" stroke="${OUT}" stroke-width="5"/>`,
);
o.push(
  `<circle cx="${W - 20}" cy="${f(midY)}" r="44" fill="${pal.team.white}" stroke="${OUT}" stroke-width="4"/>`,
);
o.push(
  `<circle cx="${W - 20}" cy="${f(midY)}" r="20" fill="${pal.team.cyan}" stroke="${OUT}" stroke-width="4"/>`,
);
o.push(`<circle cx="${W - 24}" cy="${f(midY - 4)}" r="5" fill="#fff"/>`);
grade(o, W, H, '#bfe3ff', '#ffcfa0');
void H;

writeSvg(o, 'assets/svg/maps/bg-rimeholm-colony.svg');
