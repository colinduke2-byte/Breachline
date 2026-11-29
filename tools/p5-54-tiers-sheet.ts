/**
 * P5-54 screenshot sheets: every tower at 0/0 1/0 2/0 3/0 4/0 0/1 0/2 4/2 2/4, composited from the
 * same layer keys the renderer uses (`resolveTowerLayers`). Writes docs/screens/p5-54-tiers-*.png.
 * Run: npx vite-node tools/p5-54-tiers-sheet.ts (node cannot resolve the extensionless data imports)
 */
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp, { type OverlayOptions } from 'sharp';
import { manifest } from '../src/game/assets/entries.ts';
import { resolveTowerLayers } from '../src/game/input/placement.ts';
import { standardContent } from '../src/data/standard.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const COMBOS: [number, number][] = [
  [0, 0],
  [1, 0],
  [2, 0],
  [3, 0],
  [4, 0],
  [0, 1],
  [0, 2],
  [4, 2],
  [2, 4],
];
const IDS = ['pulse', 'scatter', 'sniper', 'missile', 'cryo'];
const paths = new Map(manifest.map((m) => [m.key, resolve(root, m.path)]));

async function sheet(cell: number, out: string): Promise<void> {
  const pad = 8;
  const w = COMBOS.length * (cell + pad) + pad;
  const h = IDS.length * (cell + pad) + pad;
  const layers: OverlayOptions[] = [];
  for (let r = 0; r < IDS.length; r++) {
    const def = (standardContent.towers ?? []).find((t) => t.visualKey === `tower-${IDS[r]}`)!;
    for (let c = 0; c < COMBOS.length; c++) {
      const l = resolveTowerLayers(def.visualKey, def.paths, COMBOS[c]!, (k) => paths.has(k));
      const left = pad + c * (cell + pad);
      const top = pad + r * (cell + pad);
      for (const key of [l.base, l.head, ...l.mods]) {
        const png = await sharp(readFileSync(paths.get(key)!), {
          density: 72 * Math.ceil(cell / 96),
        })
          .resize(cell, cell)
          .png()
          .toBuffer();
        layers.push({ input: png, left, top });
      }
    }
  }
  mkdirSync(resolve(root, 'docs/screens'), { recursive: true });
  await sharp({ create: { width: w, height: h, channels: 4, background: '#5d8a4a' } })
    .composite(layers)
    .png()
    .toFile(resolve(root, out));
}

await sheet(128, 'docs/screens/p5-54-tiers-sheet.png');
await sheet(32, 'docs/screens/p5-54-tiers-small.png');
console.log('wrote p5-54 tier sheets');
