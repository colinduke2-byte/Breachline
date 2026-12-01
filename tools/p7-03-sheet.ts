/**
 * P7-03 contact sheet: Cryo Emitter old (main) vs new art, composited with the renderer's layer keys.
 * Writes docs/screens/p7-03-sheet.png. Run: npx vite-node tools/p7-03-sheet.ts
 */
import { readFileSync, mkdirSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp, { type OverlayOptions } from 'sharp';
import { manifest } from '../src/game/assets/entries.ts';
import { resolveTowerLayers } from '../src/game/input/placement.ts';
import { standardContent } from '../src/data/standard.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const COMBOS: number[][] = [[0, 0, 0], [1, 0, 0], [2, 0, 0], [3, 0, 0], [4, 0, 0], [5, 0, 0], [0, 1, 0], [0, 2, 0], [0, 3, 0], [0, 4, 0], [0, 5, 0], [0, 0, 1], [0, 0, 2], [0, 0, 3], [0, 0, 4], [0, 0, 5], [5, 2, 0], [2, 0, 5]];
const paths = new Map(manifest.map((m) => [m.key, m.path]));
const def = (standardContent.towers ?? []).find((t) => t.visualKey === 'tower-cryo')!;
const cell = 144;
const pad = 6;
const small = ['proj-cryo', 'proj-cryo-lance', 'proj-cryo-mine', 'ability-cold-snap', 'ability-ice-age'];

function load(p: string, old: boolean): Buffer {
  return old ? execSync(`git show main:${p}`, { cwd: root, maxBuffer: 1 << 24 }) : readFileSync(resolve(root, p));
}
async function png(p: string, old: boolean, size: number): Promise<Buffer> {
  return sharp(load(p, old), { density: 72 * Math.ceil(size / 48) }).resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
}
const rows = 2;
const w = COMBOS.length * (cell + pad) + pad;
const h = rows * (cell + pad) + pad + (cell + pad);
const layers: OverlayOptions[] = [];
for (let r = 0; r < rows; r++) {
  for (let c = 0; c < COMBOS.length; c++) {
    const l = resolveTowerLayers(def.visualKey, def.paths, COMBOS[c]!, (k) => paths.has(k));
    for (const key of [l.base, l.head, ...l.mods]) {
      layers.push({ input: await png(paths.get(key)!, r === 0, cell), left: pad + c * (cell + pad), top: pad + r * (cell + pad) });
    }
  }
}
let x = pad;
for (const [i, key] of small.entries()) {
  const p = paths.get(key);
  if (!p) continue;
  for (const old of [true, false]) {
    layers.push({ input: await png(p, old, 96), left: x, top: pad + 2 * (cell + pad) + (i < 0 ? 0 : 0) });
    x += 96 + pad;
  }
}
mkdirSync(resolve(root, 'docs/screens'), { recursive: true });
await sharp({ create: { width: w, height: h, channels: 4, background: '#5d8a4a' } }).composite(layers).png().toFile(resolve(root, 'docs/screens/p7-03-sheet.png'));
console.log('wrote p7-03 sheet', w, h);
