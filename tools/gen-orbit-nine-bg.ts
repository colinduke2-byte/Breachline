/**
 * Generates assets/svg/maps/bg-orbit-nine.svg (1280x900) from src/data/maps/orbit-nine.json.
 * Run: `node tools/gen-orbit-nine-bg.ts`. Deterministic (seeded PRNG).
 * Derelict station deck: three docking-arm lanes that merge into one collar, the central reactor
 * (first blocked polygon, an octagon) and hull plates (the other blocked polygons).
 */
import {
  bbox,
  centroid,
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

const map = loadMap('orbit-nine');
const pal = loadPalette();
const OUT = pal.outline;
const { w: W, h: H } = map.size;
const C = {
  deck: '#2b3650',
  deckLight: '#38466a',
  deckDark: '#222b42',
  path: '#7d8aa3',
  pathLight: '#a3b0c8',
  pathBorder: '#161d2e',
  plate: '#566480',
  plateLight: '#7886a3',
  plateDark: '#3a4660',
  hazard: '#f5c518',
  reactor: pal.team.cyan,
  reactorLight: pal.team.cyanLight,
  reactorDark: pal.team.cyanDark,
  lamp: pal.team.orange ?? '#ff9a3c',
  hull: '#6c7a8c',
};
const lanes = groundLanes(map);
const rnd = makeRnd(20261130);
// the three arms merge into one shared docking collar, so there is a single exit
const exitsY = [...new Set(lanes.map((l) => l.points[l.points.length - 1]![1]))];
const midY = (Math.min(...exitsY) + Math.max(...exitsY)) / 2;
const clear = makeClear(
  map,
  (x, y) =>
    (x < 100 && lanes.some((l) => Math.abs(y - l.points[0]![1]) < 110)) ||
    (x > W - 130 && Math.abs(y - midY) < 200),
);

const o: string[] = [svgOpen(map)];
o.push(`<defs>
  <radialGradient id="glow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="${C.reactorLight}" stop-opacity="0.85"/><stop offset="1" stop-color="${C.reactor}" stop-opacity="0"/></radialGradient>
  <radialGradient id="lampglow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ffd9a0" stop-opacity="0.85"/><stop offset="1" stop-color="${C.lamp}" stop-opacity="0"/></radialGradient>
</defs>`);
o.push(`<rect width="${W}" height="${H}" fill="${C.deck}"/>`);

// deck plating grid
for (let x = 0; x <= W; x += 80)
  o.push(
    `<path d="M${x} 0 V${H}" stroke="${C.deckDark}" stroke-width="3" opacity="0.7" fill="none"/>`,
  );
for (let y = 0; y <= H; y += 80)
  o.push(
    `<path d="M0 ${y} H${W}" stroke="${C.deckDark}" stroke-width="3" opacity="0.7" fill="none"/>`,
  );
// lighter and darker panels, rivets
for (let i = 0; i < 46; i++) {
  const x = Math.floor((rnd() * W) / 80) * 80 + 4;
  const y = Math.floor((rnd() * H) / 80) * 80 + 4;
  if (!clear(x + 38, y + 38, 36)) continue;
  o.push(
    `<rect x="${x}" y="${y}" width="72" height="72" rx="6" fill="${rnd() > 0.5 ? C.deckLight : C.deckDark}" opacity="0.55"/>`,
  );
}
for (let i = 0; i < 150; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  if (!clear(x, y, 4)) continue;
  o.push(`<circle cx="${f(x)}" cy="${f(y)}" r="2.5" fill="${C.plateLight}" opacity="0.8"/>`);
}
// scorch marks and debris
for (let i = 0; i < 14; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  const r = 14 + rnd() * 20;
  if (!clear(x, y, r)) continue;
  o.push(
    `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(r * 1.4)}" ry="${f(r)}" fill="#12182a" opacity="0.5"/>`,
  );
  o.push(
    `<path d="M${f(x - r)} ${f(y - 2)} l${f(r * 0.7)} ${f(-r * 0.5)} l${f(r * 0.5)} ${f(r * 0.7)}" fill="none" stroke="${C.hazard}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity="0.6"/>`,
  );
}

for (const l of lanes)
  drawLane(o, l, {
    border: C.pathBorder,
    surface: C.path,
    light: C.pathLight,
    detail: C.pathBorder,
  });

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
        const x = a[0] + ((b[0] - a[0]) * s) / len + nx * 34 * side;
        const y = a[1] + ((b[1] - a[1]) * s) / len + ny * 34 * side;
        if (!clear(x, y, 8)) continue;
        o.push(`<circle cx="${f(x)}" cy="${f(y)}" r="20" fill="url(#lampglow)"/>`);
        o.push(
          `<circle cx="${f(x)}" cy="${f(y)}" r="6" fill="${C.lamp}" stroke="${OUT}" stroke-width="3"/>`,
        );
      }
    }
  }
}

// central reactor (first blocked polygon) and hull plates (the rest)
map.blocked.forEach((poly, idx) => {
  o.push(`<polygon points="${pts(scaled(poly, 1, 8, 12))}" fill="#000" opacity="0.25"/>`);
  if (idx === 0) {
    const [cx, cy] = centroid(poly);
    o.push(`<circle cx="${f(cx)}" cy="${f(cy)}" r="150" fill="url(#glow)"/>`);
    o.push(
      `<polygon points="${pts(poly)}" fill="${C.plateDark}" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`,
    );
    o.push(
      `<polygon points="${pts(scaled(poly, 0.86))}" fill="${C.plate}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`,
    );
    o.push(
      `<circle cx="${f(cx)}" cy="${f(cy)}" r="58" fill="${C.reactorDark}" stroke="${OUT}" stroke-width="5"/>`,
    );
    o.push(
      `<circle cx="${f(cx)}" cy="${f(cy)}" r="44" fill="${C.reactor}" stroke="${OUT}" stroke-width="4"/>`,
    );
    o.push(
      `<circle cx="${f(cx)}" cy="${f(cy)}" r="22" fill="${C.reactorLight}" stroke="${OUT}" stroke-width="4"/>`,
    );
    o.push(`<circle cx="${f(cx - 7)}" cy="${f(cy - 8)}" r="6" fill="#fff"/>`);
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4 + Math.PI / 8;
      o.push(
        `<circle cx="${f(cx + Math.cos(a) * 76)}" cy="${f(cy + Math.sin(a) * 76)}" r="6" fill="${C.hazard}" stroke="${OUT}" stroke-width="3"/>`,
      );
    }
    return;
  }
  o.push(
    `<polygon points="${pts(poly)}" fill="${C.plateDark}" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`,
  );
  o.push(
    `<polygon points="${pts(scaled(poly, 0.84))}" fill="${C.plate}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>`,
  );
  const b = bbox(poly);
  const horiz = b.x1 - b.x0 > b.y1 - b.y0;
  for (let k = 1; k <= 3; k++) {
    const t = k / 4;
    o.push(
      horiz
        ? `<path d="M${f(b.x0 + (b.x1 - b.x0) * t)} ${f(b.y0 + 8)} V${f(b.y1 - 8)}" stroke="${OUT}" stroke-width="3" opacity="0.5"/>`
        : `<path d="M${f(b.x0 + 8)} ${f(b.y0 + (b.y1 - b.y0) * t)} H${f(b.x1 - 8)}" stroke="${OUT}" stroke-width="3" opacity="0.5"/>`,
    );
  }
  const [cx, cy] = centroid(poly);
  o.push(
    `<circle cx="${f(cx)}" cy="${f(cy)}" r="7" fill="${C.hazard}" stroke="${OUT}" stroke-width="3"/>`,
  );
});

// docking pad (Drone Bay only zone)
for (const poly of map.padZones ?? [])
  drawPad(o, poly, {
    base: C.plateDark,
    deck: C.plateLight,
    mark: C.hazard,
    light: C.lamp,
    outline: OUT,
  });

// airlock hatches on the left edge, one per ground lane
for (const l of lanes) {
  const sy = l.points[0]![1];
  o.push(
    `<path d="M0 ${f(sy - 70)} A70 70 0 0 1 0 ${f(sy + 70)} Z" fill="${C.plate}" stroke="${OUT}" stroke-width="5" stroke-linejoin="round"/>`,
  );
  o.push(
    `<path d="M0 ${f(sy - 54)} A54 54 0 0 1 0 ${f(sy + 54)} Z" fill="#0b1020" stroke="${C.hazard}" stroke-width="4"/>`,
  );
  o.push(
    `<circle cx="26" cy="${f(sy - 12)}" r="4" fill="#ff4f6a"/><circle cx="26" cy="${f(sy + 12)}" r="4" fill="#ff4f6a"/>`,
  );
}

// command core on the right edge between the lane exits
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

writeSvg(o, 'assets/svg/maps/bg-orbit-nine.svg');
