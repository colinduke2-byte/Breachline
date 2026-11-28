/**
 * Pure helpers for tools/build-atlas.ts (P4-02): the shelf packer and the input hash. No sharp,
 * no fs: tests/assets/atlas.test.ts imports these to check the committed atlas is current.
 */
import { createHash } from 'node:crypto';

/** Page edge in px. 2048 keeps each page at 16 MB of GPU memory and fits every WebGL device. */
export const ATLAS_PAGE = 2048;
/** Transparent gap around every frame (px), so linear filtering never bleeds a neighbour in. */
export const ATLAS_PAD = 2;
/** Bump when the packing or raster pipeline changes (invalidates the hash). */
export const ATLAS_PACKER_VERSION = 1;

export interface PackItem {
  key: string;
  w: number;
  h: number;
}

export interface PackRect extends PackItem {
  x: number;
  y: number;
}

export interface PackPage {
  width: number;
  height: number;
  rects: PackRect[];
}

/**
 * Shelf packing: items sorted by height (then width, then key, so the result is deterministic),
 * placed left to right on shelves, a new shelf when a row is full, a new page when the page is.
 * The last page is cropped to its used height. Throws if an item is larger than a page.
 */
export function packShelves(
  items: readonly PackItem[],
  page = ATLAS_PAGE,
  pad = ATLAS_PAD,
): PackPage[] {
  const sorted = [...items].sort((a, b) => b.h - a.h || b.w - a.w || (a.key < b.key ? -1 : 1));
  const pages: PackPage[] = [];
  let cur: PackPage | null = null;
  let x = 0;
  let y = 0;
  let shelfH = 0;
  for (const it of sorted) {
    const w = it.w + pad * 2;
    const h = it.h + pad * 2;
    if (w > page || h > page) throw new Error(`atlas: ${it.key} (${it.w}x${it.h}) exceeds page`);
    if (cur && x + w > page) {
      x = 0;
      y += shelfH;
      shelfH = 0;
    }
    if (!cur || y + h > page) {
      cur = { width: page, height: page, rects: [] };
      pages.push(cur);
      x = 0;
      y = 0;
      shelfH = 0;
    }
    cur.rects.push({ key: it.key, w: it.w, h: it.h, x: x + pad, y: y + pad });
    x += w;
    shelfH = Math.max(shelfH, h);
  }
  const last = pages[pages.length - 1];
  if (last) last.height = Math.max(...last.rects.map((r) => r.y + r.h + pad));
  return pages;
}

/** Hash of everything the atlas depends on (key, logical size, SVG bytes, scale, packer). */
export function atlasInputHash(
  entries: readonly { key: string; width: number; height: number }[],
  svgs: readonly Uint8Array[],
  scale: number,
): string {
  const h = createHash('sha256');
  h.update(`packer:${ATLAS_PACKER_VERSION};page:${ATLAS_PAGE};pad:${ATLAS_PAD};scale:${scale}\n`);
  entries.forEach((m, i) => {
    h.update(`${m.key}:${m.width}x${m.height}\n`);
    h.update(svgs[i] as Uint8Array);
    h.update('\n');
  });
  return h.digest('hex').slice(0, 16);
}
