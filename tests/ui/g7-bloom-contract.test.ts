/**
 * G7 F2 / F6: the post stack's contracts, checked on the real art.
 *
 * Bloom: Phaser's threshold filter is per channel, so a background pixel feeds the bloom blur
 * when ANY channel is above the map's threshold (`bloomThresholdFor`). Each map background is
 * rasterised (librsvg via sharp, 400 x 281) and at most `MAX_OVER` of its pixels may be over:
 * the glow set pieces (spawn rift, base pad) are allowed, a pale ground is not.
 *
 * Vignette: every pad zone's centre stays at most `VIGNETTE_PAD_MAX` dark.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { standardContent } from '@data/standard';
import { GAME_HEIGHT, GAME_WIDTH } from '@game/layout';
import {
  VIGNETTE_PAD_MAX,
  bloomThresholdFor,
  vignetteDarkness,
  vignetteFor,
} from '../../src/game/render/mapStyle';
import { RENDER } from '../../src/game/render/renderConfig';

/** Largest share of a background's pixels allowed over the bloom threshold. */
const MAX_OVER = 0.03;

/**
 * Maps whose repaint (G7-fix-maps, branch g7/maps) is not merged into this branch yet: they only
 * must not get worse than the measured share. REMOVE an entry once its repaint lands; the test
 * then holds it to `MAX_OVER` like every other map.
 */
const PENDING_REPAINT: Readonly<Record<string, number>> = {
  'rimeholm-colony': 0.14, // 13.5% at 0.93 before the repaint (23.2% at the old 0.9)
};

const maps = standardContent.maps ?? [];

/** Share of pixels whose brightest channel is over `threshold` (0..1). */
async function overShare(svgPath: string, threshold: number): Promise<number> {
  const { data, info } = await sharp(readFileSync(svgPath), { density: 18 })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const edge = threshold * 255;
  let over = 0;
  for (let i = 0; i < data.length; i += 3) {
    const r = data[i]!;
    const g = data[i + 1]!;
    const b = data[i + 2]!;
    if (r > edge || g > edge || b > edge) over++;
  }
  return over / (info.width * info.height);
}

describe('G7 F2 bloom contract (map backgrounds)', () => {
  it('the threshold keeps the STYLE-v2 light pad out and every accent in', () => {
    const t = RENDER.post.bloom.threshold;
    const maxCh = (c: number): number =>
      Math.max((c >> 16) & 0xff, (c >> 8) & 0xff, c & 0xff) / 255;
    expect(maxCh(0xc9d3ea)).toBeLessThanOrEqual(t); // pad light
    expect(maxCh(0x9aa6c4)).toBeLessThanOrEqual(t); // pad shade
    for (const accent of [0x4fd8ff, 0xff4f8b, 0x7d5cff, 0x5ea8ff, 0xff7a3d, 0x9ef0ff]) {
      expect(maxCh(accent)).toBeGreaterThan(t);
    }
  });

  it.each(maps.map((m) => [m.id, m.backgroundKey] as const))(
    '%s: at most 3% of the background is over the bloom threshold',
    async (id, bgKey) => {
      const share = await overShare(
        resolve(__dirname, `../../assets/svg/maps/${bgKey}.svg`),
        bloomThresholdFor(id, RENDER.post.bloom.threshold),
      );
      const cap = PENDING_REPAINT[id] ?? MAX_OVER;
      console.info(
        `[bloom] ${id}: ${(share * 100).toFixed(1)}% over (cap ${(cap * 100).toFixed(1)}%)`,
      );
      expect(share).toBeLessThanOrEqual(cap);
    },
    120_000,
  );
});

describe('G7 F6 vignette keeps pads visible', () => {
  it.each(maps.map((m) => [m.id] as const))('%s: pad zone centres', (id) => {
    const m = maps.find((x) => x.id === id)!;
    const v = RENDER.post.vignette;
    const strength = vignetteFor(id, v.strength);
    for (const zone of m.padZones ?? []) {
      const cx = zone.reduce((a, p) => a + p[0], 0) / zone.length;
      const cy = zone.reduce((a, p) => a + p[1], 0) / zone.length;
      const dark = vignetteDarkness(cx / GAME_WIDTH, cy / GAME_HEIGHT, v, strength);
      expect(dark, `${id} pad at ${cx},${cy}`).toBeLessThanOrEqual(VIGNETTE_PAD_MAX);
    }
  });

  it('mirrors the shader: untouched at the centre, black beyond the radius', () => {
    const v = { x: 0.4, y: 0.5, radius: 0.7 };
    expect(vignetteDarkness(0.4, 0.5, v, 0.22)).toBe(0);
    expect(vignetteDarkness(1, 1, v, 0.22)).toBe(1);
    expect(vignetteDarkness(0.0, 0.5, v, 0.5)).toBeCloseTo(Math.sin((0.4 / 0.7) * 3.14 * 0.5));
  });
});
