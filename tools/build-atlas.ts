/**
 * Texture atlas builder (P4-02): `npm run atlas`.
 *
 * Rasterises every atlas entry of `src/game/assets/entries.ts` (everything except the map
 * backgrounds, see `inAtlas`) at `SVG_RASTER_SCALE` (2x) with sharp and shelf-packs the images
 * into 2048x2048 pages (the last page is cropped to its used height). Output, committed:
 *   assets/atlas/atlas.json   { version, scale, hash, pages: [{ image, width, height, frames }] }
 *   assets/atlas/atlas-<n>.png
 * Pages are palette PNGs (see below). `frames` is Phaser's JSON-hash frame format, so a page loads with `load.atlas(key, png, {frames})`.
 *
 * `hash` covers the packer version, the scale, and every entry's key, size and SVG bytes;
 * tests/assets/atlas.test.ts recomputes it, so a changed or added SVG fails `npm run check` until
 * the atlas is rebuilt. Deterministic: same inputs, same layout.
 *
 * Run: `npm run atlas` (= `node tools/build-atlas.ts`, Node >= 22.18 strips the types).
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { manifest, inAtlas, SVG_RASTER_SCALE } from '../src/game/assets/entries.ts';
import { atlasInputHash, packShelves, ATLAS_PAGE, type PackItem } from './atlas-pack.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'assets/atlas');

interface FrameJson {
  frame: { x: number; y: number; w: number; h: number };
  rotated: false;
  trimmed: false;
  spriteSourceSize: { x: 0; y: 0; w: number; h: number };
  sourceSize: { w: number; h: number };
}

async function main(): Promise<void> {
  const entries = manifest.filter(inAtlas);
  const svgs = entries.map((m) => readFileSync(resolve(root, m.path)));
  const items: PackItem[] = entries.map((m) => ({
    key: m.key,
    w: m.width * SVG_RASTER_SCALE,
    h: m.height * SVG_RASTER_SCALE,
  }));
  const pages = packShelves(items);

  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  const rasters = new Map<string, Buffer>();
  await Promise.all(
    entries.map(async (m, i) => {
      const w = m.width * SVG_RASTER_SCALE;
      const h = m.height * SVG_RASTER_SCALE;
      const png = await sharp(svgs[i] as Buffer, { density: 72 * SVG_RASTER_SCALE })
        .resize(w, h, { fit: 'fill' })
        .png()
        .toBuffer();
      rasters.set(m.key, png);
    }),
  );

  const pageJson = [];
  for (let p = 0; p < pages.length; p++) {
    const page = pages[p]!;
    const image = `atlas-${p}.png`;
    const frames: Record<string, FrameJson> = {};
    for (const r of page.rects) {
      frames[r.key] = {
        frame: { x: r.x, y: r.y, w: r.w, h: r.h },
        rotated: false,
        trimmed: false,
        spriteSourceSize: { x: 0, y: 0, w: r.w, h: r.h },
        sourceSize: { w: r.w, h: r.h },
      };
    }
    await sharp({
      create: {
        width: page.width,
        height: page.height,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      },
    })
      .composite(page.rects.map((r) => ({ input: rasters.get(r.key)!, left: r.x, top: r.y })))
      // Palette PNG (libimagequant, quality 95): ~1/3 the bytes of truecolor for this flat art,
      // no visible banding (checked against the truecolor pages in P4-02).
      .png({ palette: true, quality: 95, effort: 10, compressionLevel: 9 })
      .toFile(resolve(outDir, image));
    pageJson.push({ image, width: page.width, height: page.height, frames });
  }

  const json = {
    version: 1,
    scale: SVG_RASTER_SCALE,
    pageSize: ATLAS_PAGE,
    hash: atlasInputHash(entries, svgs, SVG_RASTER_SCALE),
    pages: pageJson,
  };
  writeFileSync(resolve(outDir, 'atlas.json'), JSON.stringify(json) + '\n');
  const used = pages.reduce((a, p) => a + p.width * p.height, 0);
  console.log(
    `atlas: ${entries.length} frames on ${pages.length} page(s) ` +
      `(${pages.map((p) => `${p.width}x${p.height}`).join(', ')}, ${(used / 1e6).toFixed(1)} Mpx)`,
  );
}

await main();
