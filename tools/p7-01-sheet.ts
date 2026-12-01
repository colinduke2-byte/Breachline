/**
 * P7-01 contact sheet: old (git main) vs new Pulse Turret art, every tier plus a 70 px strip.
 * Run: npx vite-node tools/p7-01-sheet.ts  -> docs/screens/p7-01-sheet.png
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp, { type OverlayOptions } from 'sharp';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dir = 'assets/svg/towers/';
const COMBOS: { label: string; head: string; mods: string[]; t2: boolean }[] = [
  { label: '0-0', head: 'head-base', mods: [], t2: false },
  { label: '1-0', head: 'head-base', mods: ['mod-a1'], t2: false },
  { label: '2-0', head: 'head-base', mods: ['mod-a1', 'mod-a2'], t2: true },
  { label: 'A3', head: 'head-a3', mods: [], t2: true },
  { label: 'A4', head: 'head-a4', mods: [], t2: true },
  { label: 'A5', head: 'head-a5', mods: [], t2: true },
  { label: 'B1', head: 'head-base', mods: ['mod-b1'], t2: false },
  { label: 'B2', head: 'head-base', mods: ['mod-b1', 'mod-b2'], t2: true },
  { label: 'B3', head: 'head-b3', mods: [], t2: true },
  { label: 'B4', head: 'head-b4', mods: [], t2: true },
  { label: 'B5', head: 'head-b5', mods: [], t2: true },
  { label: 'C1', head: 'head-base', mods: ['mod-c1'], t2: false },
  { label: 'C2', head: 'head-base', mods: ['mod-c1', 'mod-c2'], t2: true },
  { label: 'C3', head: 'head-c3', mods: [], t2: true },
  { label: 'C4', head: 'head-c4', mods: [], t2: true },
  { label: 'C5', head: 'head-c5', mods: [], t2: true },
];
const old = (p: string): Buffer => execFileSync('git', ['show', `main:${p}`], { cwd: root });
const cur = (p: string): Buffer => readFileSync(resolve(root, p));
const ras = (b: Buffer, w: number, h: number): Promise<Buffer> =>
  sharp(b, { density: 72 * Math.ceil(w / 96) }).resize(w, h).png().toBuffer();

const cell = 128;
const pad = 8;
const cols = 8;
const rowsPerSet = Math.ceil(COMBOS.length / cols);
const layers: OverlayOptions[] = [];
const BG = '#5d8a4a';
const hOf = (set: number) => pad + set * (rowsPerSet * (cell + pad) + 14);
async function draw(set: number, src: (p: string) => Buffer): Promise<void> {
  for (let i = 0; i < COMBOS.length; i++) {
    const c = COMBOS[i]!;
    const left = pad + (i % cols) * (cell + pad);
    const top = hOf(set) + Math.floor(i / cols) * (cell + pad);
    const keys = [c.t2 ? 'pulse-base-t2' : 'pulse-base', `pulse-${c.head}`, ...c.mods.map((m) => `pulse-${m}`)];
    for (const k of keys) layers.push({ input: await ras(src(`${dir}${k}.svg`), cell, cell), left, top });
  }
}
await draw(0, old);
await draw(1, cur);
// 70 px strip (new) + projectile old/new
const stripTop = hOf(2);
for (let i = 0; i < COMBOS.length; i++) {
  const c = COMBOS[i]!;
  const left = pad + i * 78;
  const keys = [c.t2 ? 'pulse-base-t2' : 'pulse-base', `pulse-${c.head}`, ...c.mods.map((m) => `pulse-${m}`)];
  for (const k of keys) layers.push({ input: await ras(cur(`${dir}${k}.svg`), 70, 70), left, top: stripTop });
}
layers.push({ input: await ras(old(`${dir}pulse-projectile.svg`), 128, 64), left: pad, top: stripTop + 80 });
layers.push({ input: await ras(cur(`${dir}pulse-projectile.svg`), 128, 64), left: pad + 140, top: stripTop + 80 });
const w = cols * (cell + pad) + pad;
const h = stripTop + 160;
mkdirSync(resolve(root, 'docs/screens'), { recursive: true });
await sharp({ create: { width: w, height: h, channels: 4, background: BG } })
  .composite(layers)
  .png()
  .toFile(resolve(root, 'docs/screens/p7-01-sheet.png'));
process.stdout.write(`${['wrote p7-01 sheet', w, h].join(" ")}\n`);
