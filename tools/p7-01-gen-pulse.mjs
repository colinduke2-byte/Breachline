/**
 * P7-01: generates the Pulse Turret art set (assets/svg/towers/pulse-*.svg) in the STYLE-v2 look:
 * 3-tone shading (clip-path crescent trick, no gradients), dark outline, hardware detail and a
 * `<g id="glow">` group for the bloom pass. Run: node tools/p7-01-gen-pulse.mjs
 */
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = resolve(dirname(fileURLToPath(import.meta.url)), '../assets/svg/towers');
const OL = '#141a2b';
const CY = '#4fd8ff';
const GOLD = '#ffd54a';
// palettes: b base, s shadow (darker, blue-shifted), h rim highlight. Non-glow stays below 85% brightness.
const STEEL = { b: '#9bb0cb', s: '#60769b', h: '#cddaec' };
const PAD = { b: '#c9d3ea', s: '#9aa6c4', h: '#f1f5ff' };
const LIP = { b: '#8c99bb', s: '#5f6c92', h: '#b4c0dc' };
const SHELL = { b: '#3bb8e2', s: '#2579ab', h: '#8fe3f6' };
const PLATE = { b: '#b1c3da', s: '#7288ad', h: '#d6e2f1' };
const DARK = { b: '#4a5b80', s: '#2c3858', h: '#7489ae' };
const NAVY = { b: '#323f60', s: '#1f2840', h: '#566a96' };
const ORANGE = { b: '#d6762f', s: '#96472a', h: '#e29a58' };
const GREEN = { b: '#3e9f4d', s: '#256a39', h: '#7ccb88' };
const TEAL = { b: '#3a9ac0', s: '#25658d', h: '#7ac6e2' };
const BRASS = { b: '#d0a937', s: '#966f24', h: '#e6cc6e' };

const f = (n) => +n.toFixed(2);
let uid = 0;
const rect = (x, y, w, h, rx = 0) => (a) => `<rect x="${x}" y="${y}" width="${w}" height="${h}"${rx ? ` rx="${rx}"` : ''} ${a}/>`;
const circ = (cx, cy, r) => (a) => `<circle cx="${cx}" cy="${cy}" r="${r}" ${a}/>`;
const poly = (pts) => (a) => `<polygon points="${pts}" ${a}/>`;
const path = (d) => (a) => `<path d="${d}" ${a}/>`;
const P = (arr) => arr.map(([x, y]) => `${f(x)},${f(y)}`).join(' ');
const rotPts = (arr, deg) => {
  const t = (deg * Math.PI) / 180;
  return arr.map(([x, y]) => [
    48 + (x - 48) * Math.cos(t) - (y - 48) * Math.sin(t),
    48 + (x - 48) * Math.sin(t) + (y - 48) * Math.cos(t),
  ]);
};
const octPts = (apothem, cx = 48, cy = 48) => {
  const R = apothem / Math.cos(Math.PI / 8);
  return P(Array.from({ length: 8 }, (_, k) => {
    const t = Math.PI / 8 + (k * Math.PI) / 4;
    return [cx + R * Math.cos(t), cy + R * Math.sin(t)];
  }));
};

/** 3-tone shape: shadow fill, base shifted up-left (leaves a bottom-right crescent), rim line top-left, outline. */
function shade(el, pal, { sw = 3, d = 4, hl = true } = {}) {
  const id = `c${uid++}`;
  return (
    `<clipPath id="${id}">${el('')}</clipPath>` +
    el(`fill="${pal.s}"`) +
    `<g clip-path="url(#${id})">` +
    el(`fill="${pal.b}" transform="translate(${-d} ${-d})"`) +
    (hl ? el(`fill="none" stroke="${pal.h}" stroke-width="2" transform="translate(2.5 2.5)"`) : '') +
    `</g>` +
    el(`fill="none" stroke="${OL}" stroke-width="${sw}" stroke-linejoin="round"`)
  );
}
const bolt = (x, y, r = 2.2) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="#a9bad2" stroke="${OL}" stroke-width="1.5"/><circle cx="${f(x - r * 0.3)}" cy="${f(y - r * 0.3)}" r="${f(r * 0.35)}" fill="#d3deed"/>`;
const line = (d, c, w = 2) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
/** glow node: halo + coloured body + white core */
const node = (x, y, r, c = CY) =>
  `<circle cx="${x}" cy="${y}" r="${f(r * 1.9)}" fill="${c}" opacity="0.28"/><circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/><circle cx="${f(x - r * 0.2)}" cy="${f(y - r * 0.2)}" r="${f(r * 0.45)}" fill="#ffffff"/>`;
const lens = (x, y, r, c = CY) =>
  `<circle cx="${x}" cy="${y}" r="${f(r * 1.7)}" fill="${c}" opacity="0.25"/><circle cx="${x}" cy="${y}" r="${r}" fill="${c}" stroke="${OL}" stroke-width="2"/><circle cx="${f(x - r * 0.25)}" cy="${f(y - r * 0.25)}" r="${f(r * 0.4)}" fill="#ffffff"/>`;
const glow = (s) => `<g id="glow">${s}</g>`;
const svg = (body, w = 96, h = 96) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">\n${body}\n</svg>\n`;
const write = (name, s) => writeFileSync(resolve(out, name), s);
const aura = () =>
  `<g id="aura" class="glow"><circle cx="48" cy="48" r="46" fill="${GOLD}" opacity="0.14"/><circle cx="48" cy="48" r="44.5" fill="none" stroke="${GOLD}" stroke-width="2.5" opacity="0.7" stroke-dasharray="10 5"/><circle cx="48" cy="48" r="41" fill="none" stroke="${CY}" stroke-width="2" opacity="0.55"/></g>`;
// ---------------------------------------------------------------- base: quiet light pad
function base(t2) {
  let s = shade(poly(octPts(36)), LIP, { d: 5 });
  s += shade(poly(octPts(30)), PAD, { d: 4 });
  // one inset per side
  for (const a of [0, 90, 180, 270]) s += shade(poly(P(rotPts([[66, 42], [73, 44], [73, 52], [66, 54]], a))), PAD, { d: 2, sw: 2.5 });
  for (const a of [45, 135, 225, 315]) s += bolt(f(48 + 33 * Math.cos((a * Math.PI) / 180)), f(48 + 33 * Math.sin((a * Math.PI) / 180)), 3);
  s += shade(circ(48, 48, 22), NAVY, { d: 3 });
  if (t2) for (const a of [45, 135, 225, 315]) s += shade(poly(P(rotPts([[66, 40], [81, 43], [81, 53], [66, 56]], a))), PLATE, { d: 2.5, sw: 2.5 });
  let g = `<circle cx="48" cy="48" r="20.5" fill="none" stroke="${CY}" stroke-width="3"/><circle cx="48" cy="48" r="16" fill="${CY}" opacity="0.3"/>`;
  if (t2) g += `<polygon points="${octPts(30)}" fill="none" stroke="${CY}" stroke-width="3" opacity="0.9"/>`;
  return svg(s + glow(g));
}
write('pulse-base.svg', base(false));
write('pulse-base-t2.svg', base(true));

// ---------------------------------------------------------------- heads (point +x, pivot 48,48)
const hub = (r = 19) => shade(circ(48, 48, r), SHELL, { d: 5 }) + shade(circ(48, 48, r - 8), NAVY, { d: 3, sw: 2.5 });
const barrel = (x1, x2, yc, th, pal = STEEL, brakePal = NAVY, bw = 3) => {
  const y = yc - th / 2;
  return shade(rect(x1, y, x2 - x1, th, 3), pal, { d: 3 }) + shade(rect(x2 - 8, y - 2, 8 + bw, th + 4, 3), brakePal, { d: 2.5, sw: 2.5 });
};
const tip = (x, yc, c = CY, r = 3) => node(x, yc, r, c);
const shellP = (x1, x2, y1, y2, c = 8) => poly(P([[x1, y1 + c], [x1 + c, y1], [x2 - c, y1], [x2, y1 + c], [x2, y2 - c], [x2 - c, y2], [x1 + c, y2], [x1, y2 - c]]));

write('pulse-head-base.svg', svg(
  shade(rect(24, 38, 22, 20, 5), DARK, { d: 3 }) +
  barrel(50, 88, 40, 11) + barrel(50, 88, 56, 11) + hub(20) +
  glow(lens(48, 48, 6) + tip(94, 40) + tip(94, 56))
));

// A: power / size
write('pulse-head-a3.svg', svg(
  shade(rect(22, 36, 22, 24, 5), DARK, { d: 3 }) +
  barrel(54, 86, 39, 14, PLATE, ORANGE) + barrel(54, 86, 57, 14, PLATE, ORANGE) +
  shade(shellP(34, 70, 26, 70, 9), SHELL, { d: 5 }) + hub(20) +
  glow(lens(48, 48, 6.5) + tip(92, 39) + tip(92, 57))
));
write('pulse-head-a4.svg', svg(
  shade(rect(18, 34, 24, 28, 6), DARK, { d: 3 }) +
  barrel(56, 82, 22, 10, PLATE, ORANGE) + barrel(56, 82, 74, 10, PLATE, ORANGE) +
  barrel(52, 88, 38, 15, PLATE, ORANGE) + barrel(52, 88, 58, 15, PLATE, ORANGE) +
  shade(shellP(30, 70, 20, 76, 10), SHELL, { d: 5 }) + hub(22) +
  glow(`<rect x="38" y="24" width="14" height="5" rx="2" fill="${CY}"/><rect x="38" y="67" width="14" height="5" rx="2" fill="${CY}"/>` + lens(48, 48, 7.5) + tip(94, 38) + tip(94, 58) + tip(87, 22) + tip(87, 74))
));
const spike = (a, r0, r1, w) => {
  const t = (a * Math.PI) / 180, c = [Math.cos(t), Math.sin(t)], n = [-Math.sin(t), Math.cos(t)];
  return shade(poly(P([[48 + c[0] * r0 + n[0] * w, 48 + c[1] * r0 + n[1] * w], [48 + c[0] * r1, 48 + c[1] * r1], [48 + c[0] * r0 - n[0] * w, 48 + c[1] * r0 - n[1] * w]])), BRASS, { d: 2.5, sw: 2.5 });
};
write('pulse-head-a5.svg', svg(
  aura() + spike(180, 20, 44, 9) + spike(145, 20, 42, 8) + spike(215, 20, 42, 8) + spike(110, 22, 38, 7) + spike(250, 22, 38, 7) +
  shade(rect(16, 33, 26, 30, 6), DARK, { d: 3 }) +
  barrel(56, 84, 21, 11, PLATE, BRASS) + barrel(56, 84, 75, 11, PLATE, BRASS) +
  barrel(52, 90, 37.5, 16, PLATE, BRASS) + barrel(52, 90, 58.5, 16, PLATE, BRASS) +
  shade(shellP(28, 72, 18, 78, 11), SHELL, { d: 5 }) + hub(24) + `<circle cx="48" cy="48" r="27" fill="none" stroke="${BRASS.b}" stroke-width="3"/>` +
  glow(`<rect x="36" y="22" width="16" height="5" rx="2" fill="${GOLD}"/><rect x="36" y="69" width="16" height="5" rx="2" fill="${GOLD}"/>` +
    `<circle cx="48" cy="48" r="16" fill="${CY}" opacity="0.3"/>` + lens(48, 48, 8, GOLD) + tip(95, 37.5, GOLD) + tip(95, 58.5, GOLD) + tip(89, 21) + tip(89, 75))
));

// B: speed / multiples
const drum = (cx, cy, r) => shade(circ(cx, cy, r), SHELL, { d: 3 }) + `<circle cx="${cx}" cy="${cy}" r="${f(r - 4.5)}" fill="${OL}"/>`;
const drumGlow = (cx, cy, r, c = CY) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${c}"/><circle cx="${cx - 1}" cy="${cy - 1}" r="${f(r / 3)}" fill="#fff"/>`;
write('pulse-head-b3.svg', svg(
  shade(rect(26, 36, 20, 24, 5), DARK, { d: 3 }) +
  barrel(52, 86, 35, 9, STEEL, TEAL) + barrel(52, 86, 48, 9, STEEL, TEAL) + barrel(52, 86, 61, 9, STEEL, TEAL) +
  shade(rect(70, 28, 9, 40, 3), PLATE, { d: 2.5, sw: 2.5 }) + drum(38, 22, 10) + hub(19) +
  glow(drumGlow(38, 22, 4.5) + lens(48, 48, 6) + tip(91, 35) + tip(91, 48) + tip(91, 61))
));
write('pulse-head-b4.svg', svg(
  shade(rect(24, 34, 22, 28, 5), DARK, { d: 3 }) +
  barrel(50, 86, 28, 9, STEEL, TEAL) + barrel(50, 86, 41, 9, STEEL, TEAL) + barrel(50, 86, 55, 9, STEEL, TEAL) + barrel(50, 86, 68, 9, STEEL, TEAL) +
  shade(rect(70, 22, 10, 52, 3), PLATE, { d: 2.5, sw: 2.5 }) + drum(36, 17, 10) + drum(36, 79, 10) + hub(21) +
  glow(drumGlow(36, 17, 4.5) + drumGlow(36, 79, 4.5) + lens(48, 48, 7) + tip(91, 28) + tip(91, 41) + tip(91, 55) + tip(91, 68))
));
const fan = (angles, x1, x2, th) => angles.map((a) => `<g transform="rotate(${a} 48 48)">${shade(rect(x1, 48 - th / 2, x2 - x1, th, 3), STEEL, { d: 2.5 })}</g>`).join('');
write('pulse-head-b5.svg', svg(
  aura() + shade(poly(P([[26, 10], [52, 18], [36, 30]])), BRASS, { d: 2.5, sw: 2.5 }) + shade(poly(P([[26, 86], [52, 78], [36, 66]])), BRASS, { d: 2.5, sw: 2.5 }) +
  fan([-24, -12, 0, 12, 24], 50, 88, 9) +
  shade(path('M70 20 Q82 48 70 76 L78 76 Q92 48 78 20 Z'), BRASS, { d: 3, sw: 2.5 }) +
  shade(rect(24, 34, 20, 28, 5), DARK, { d: 3 }) + drum(36, 20, 11) + drum(36, 76, 11) + hub(23) + `<circle cx="48" cy="48" r="26" fill="none" stroke="${BRASS.b}" stroke-width="3"/>` +
  glow(drumGlow(36, 20, 5, GOLD) + drumGlow(36, 76, 5, GOLD) + `<circle cx="48" cy="48" r="15" fill="${CY}" opacity="0.3"/>` + lens(48, 48, 7.5, GOLD) +
    [-24, -12, 0, 12, 24].map((a) => { const t = (a * Math.PI) / 180; return tip(f(48 + 43 * Math.cos(t)), f(48 + 43 * Math.sin(t)), CY, 3); }).join(''))
));

// C: utility / tech
const mast = (x1, y1, x2, y2) => line(`M${x1} ${y1} L${x2} ${y2}`, OL, 7) + line(`M${x1} ${y1} L${x2} ${y2}`, '#9fb2cc', 3);
const dish = (cx, cy, r, rot, pal = PLATE) => `<g transform="rotate(${rot} ${cx} ${cy})">${shade(path(`M${cx - r} ${cy} Q${cx} ${cy + r * 1.1} ${cx + r} ${cy} Q${cx} ${cy + r * 0.45} ${cx - r} ${cy} Z`), pal, { d: 2.5, sw: 3 })}</g>`;
const GRN = '#7dff9a';
const headC = (tier) => {
  const ext = tier > 3 ? 4 : 0;
  let s = tier === 5 ? aura() : '';
  if (tier === 5) s += shade(path('M26 16 Q2 48 26 80 Q36 48 26 16 Z'), BRASS, { d: 3, sw: 3 }) + shade(path('M30 26 Q12 48 30 70 Q38 48 30 26 Z'), PLATE, { d: 3, sw: 3 });
  s += shade(rect(28, 38, 18, 20, 5), DARK, { d: 3 });
  s += barrel(50, 82 + ext, 41, 10, STEEL, GREEN) + barrel(50, 82 + ext, 55, 10, STEEL, GREEN);
  s += mast(40, 34, 40, tier === 5 ? 10 : 14);
  if (tier === 5) s += mast(58, 34, 58, 12);
  if (tier >= 4) s += mast(56, 62, 56, 80) + dish(56, 82, 13, 0, tier === 5 ? BRASS : PLATE);
  s += hub(19);
  let g = lens(48, 48, 6, tier === 5 ? GOLD : CY) + tip(88 + ext, 41) + tip(88 + ext, 55);
  g += node(40, tier === 5 ? 9 : 13, 5, GRN) + `<path d="M28 ${tier === 5 ? 9 : 13} A13 13 0 0 1 52 ${tier === 5 ? 9 : 13}" fill="none" stroke="${GRN}" stroke-width="3" stroke-linecap="round"/>`;
  if (tier >= 4) g += node(56, 80, 4, GRN);
  if (tier === 5) g += node(58, 11, 3.5, GOLD) + `<circle cx="48" cy="48" r="15" fill="${GOLD}" opacity="0.3"/>`;
  return svg(s + glow(g));
};
write('pulse-head-c3.svg', headC(3));
write('pulse-head-c4.svg', headC(4));
write('pulse-head-c5.svg', headC(5));

// ---------------------------------------------------------------- mods
write('pulse-mod-a1.svg', svg(
  shade(rect(30, 8, 34, 18, 4), SHELL, { d: 3 }) + glow(`<rect x="35" y="13" width="7" height="8" rx="2" fill="#fff"/><rect x="45" y="13" width="7" height="8" rx="2" fill="${CY}"/><rect x="54" y="13" width="5" height="8" rx="2" fill="${CY}"/>`)
));
write('pulse-mod-a2.svg', svg(
  shade(rect(52, 60, 28, 13, 3), STEEL, { d: 2.5 }) + shade(rect(76, 57, 14, 19, 4), ORANGE, { d: 3 }) + glow(tip(88, 66.5))
));
write('pulse-mod-b1.svg', svg(
  shade(rect(52, 42, 34, 12, 3), STEEL, { d: 2.5 }) + shade(rect(82, 38, 11, 20, 3), TEAL, { d: 2.5 }) + glow(`<rect x="58" y="46" width="22" height="4" rx="2" fill="${CY}"/>` + tip(89, 48))
));
write('pulse-mod-b2.svg', svg(
  shade(path('M10 34 L17 20 L26 34 Z'), ORANGE, { d: 2, sw: 2.5 }) + shade(path('M10 62 L17 76 L26 62 Z'), ORANGE, { d: 2, sw: 2.5 }) +
  shade(circ(18, 48, 13), NAVY, { d: 3 }) + glow(`<circle cx="18" cy="48" r="8" fill="none" stroke="#ff7a4a" stroke-width="3.5"/>` + node(18, 48, 3.5, '#ffb070'))
));
write('pulse-mod-c1.svg', svg(
  shade(circ(64, 70, 6), DARK, { d: 2, sw: 2.5 }) + mast(64, 70, 64, 84) +
  glow(node(64, 85, 5, GRN) + `<path d="M54 90 A13 13 0 0 1 74 90" fill="none" stroke="${GRN}" stroke-width="3" stroke-linecap="round"/>`)
));
write('pulse-mod-c2.svg', svg(
  mast(62, 66, 62, 80) + dish(62, 82, 14, 180) + glow(node(62, 74, 3.5, GRN))
));

// ---------------------------------------------------------------- projectile (32x16, points +x)
write('pulse-projectile.svg', svg(
  `<path d="M1 8 L9 4 L9 12 Z" fill="${CY}" opacity="0.55"/>` +
  `<path d="M4 8 L11 3.5 H25 A4.5 4.5 0 0 1 25 12.5 H11 Z" fill="#27a9d8" stroke="${OL}" stroke-width="2.2" stroke-linejoin="round"/>` +
  glow(`<ellipse cx="18" cy="8" rx="13" ry="7" fill="${CY}" opacity="0.3"/><path d="M12 8 H27" stroke="#ffffff" stroke-width="3.6" stroke-linecap="round"/><circle cx="26" cy="8" r="2.2" fill="#e6fbff"/>`)
, 32, 16));
