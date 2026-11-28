/**
 * P4-02 texture atlas: the committed atlas (assets/atlas/) must match the SVGs and the manifest.
 * If this fails after adding or changing art, run `npm run atlas` and commit the output.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { inAtlas, manifest, SVG_RASTER_SCALE } from '@game/assets/entries';
import { atlas, atlasKeys, singleSvgEntries } from '@game/assets/manifest';
import { atlasInputHash, packShelves, ATLAS_PAD } from '../../tools/atlas-pack';

const root = resolve(__dirname, '../..');

/** Width/height from a PNG's IHDR chunk. */
function pngSize(path: string): { w: number; h: number } {
  const b = readFileSync(path);
  expect(b.subarray(1, 4).toString('ascii')).toBe('PNG');
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

describe('committed atlas (run `npm run atlas` if this fails)', () => {
  const entries = manifest.filter(inAtlas);

  it('hash matches the current SVGs, sizes and packer', () => {
    const svgs = entries.map((m) => readFileSync(resolve(root, m.path)));
    expect(atlas.hash).toBe(atlasInputHash(entries, svgs, SVG_RASTER_SCALE));
    expect(atlas.scale).toBe(SVG_RASTER_SCALE);
  });

  it('holds every atlas entry once, at 2x size, and nothing else', () => {
    const seen = new Map<string, { w: number; h: number }>();
    for (const p of atlas.pages)
      for (const [k, f] of Object.entries(p.frames)) {
        expect(seen.has(k)).toBe(false);
        seen.set(k, { w: f.frame.w, h: f.frame.h });
      }
    expect([...seen.keys()].sort()).toEqual(entries.map((m) => m.key).sort());
    for (const m of entries)
      expect(seen.get(m.key)).toEqual({
        w: m.width * SVG_RASTER_SCALE,
        h: m.height * SVG_RASTER_SCALE,
      });
  });

  it('page PNGs exist with the declared sizes and frames inside them', () => {
    for (const p of atlas.pages) {
      expect(pngSize(resolve(root, 'assets/atlas', p.image))).toEqual({ w: p.width, h: p.height });
      for (const f of Object.values(p.frames)) {
        expect(f.frame.x).toBeGreaterThanOrEqual(0);
        expect(f.frame.y).toBeGreaterThanOrEqual(0);
        expect(f.frame.x + f.frame.w).toBeLessThanOrEqual(p.width);
        expect(f.frame.y + f.frame.h).toBeLessThanOrEqual(p.height);
      }
    }
  });

  it('only the map backgrounds load as single SVGs', () => {
    expect(singleSvgEntries().map((m) => m.key)).toEqual(
      manifest.filter((m) => m.key.startsWith('bg-')).map((m) => m.key),
    );
  });
});

describe('singleSvgEntries', () => {
  it('falls back to single SVGs for atlas entries a stale atlas lacks', () => {
    const keys = atlasKeys();
    const missing = manifest.find((m) => inAtlas(m))!;
    keys.delete(missing.key);
    expect(singleSvgEntries(manifest, keys).map((m) => m.key)).toContain(missing.key);
  });
});

describe('packShelves', () => {
  const items = [
    { key: 'a', w: 100, h: 50 },
    { key: 'b', w: 60, h: 60 },
    { key: 'c', w: 30, h: 30 },
    { key: 'd', w: 90, h: 40 },
    { key: 'e', w: 120, h: 20 },
  ];

  it('places every item once, padded, without overlap, inside the page', () => {
    const pages = packShelves(items, 128, ATLAS_PAD);
    const rects = pages.flatMap((p, i) => p.rects.map((r) => ({ ...r, page: i, ph: p.height })));
    expect(rects.map((r) => r.key).sort()).toEqual(['a', 'b', 'c', 'd', 'e']);
    for (const r of rects) {
      expect(r.x).toBeGreaterThanOrEqual(ATLAS_PAD);
      expect(r.y).toBeGreaterThanOrEqual(ATLAS_PAD);
      expect(r.x + r.w + ATLAS_PAD).toBeLessThanOrEqual(128);
      expect(r.y + r.h + ATLAS_PAD).toBeLessThanOrEqual(r.ph);
    }
    for (const a of rects)
      for (const b of rects) {
        if (a === b || a.page !== b.page) continue;
        const apart =
          a.x + a.w + ATLAS_PAD * 2 <= b.x ||
          b.x + b.w + ATLAS_PAD * 2 <= a.x ||
          a.y + a.h + ATLAS_PAD * 2 <= b.y ||
          b.y + b.h + ATLAS_PAD * 2 <= a.y;
        expect(apart).toBe(true);
      }
  });

  it('is deterministic and crops the last page', () => {
    const a = packShelves(items, 128);
    expect(packShelves([...items].reverse(), 128)).toEqual(a);
    expect(a[a.length - 1]!.height).toBeLessThanOrEqual(128);
  });

  it('rejects an item larger than a page', () => {
    expect(() => packShelves([{ key: 'big', w: 200, h: 10 }], 128)).toThrow(/exceeds/);
  });
});
