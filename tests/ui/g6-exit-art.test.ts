import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  EXIT_CORE_R,
  EXIT_MARGIN,
  exitCoreX,
  exitGateBounds,
  exitGateLeft,
} from '../../tools/gen-common-bg';

const root = resolve(__dirname, '../..');
const MAPS = [
  ['dustfall-mine', 'dustfall-mine'],
  ['verdant-hollow', 'verdant-hollow'],
  ['rimeholm-colony', 'rimeholm-colony'],
  ['cinder-rift', 'cinder-rift'],
  ['orbit-nine', 'orbit-nine'],
  ['tidewater-docks', 'tidewater-docks'],
  ['crystal-caverns', 'crystal-caverns'],
] as const;

describe('G6 exit art (Colin: gate and core clipped)', () => {
  const W = 1280;
  it('core ring sits inside the housing and inside the play area', () => {
    const cx = exitCoreX(W);
    expect(cx + EXIT_CORE_R).toBeLessThanOrEqual(W - EXIT_MARGIN);
    // clear of the pods (pods reach L + 22)
    expect(cx - EXIT_CORE_R).toBeGreaterThan(exitGateLeft(W) + 22 + 8);
  });
  it('gate bounds stay inside the play area with a margin', () => {
    const b = exitGateBounds(W, [450]);
    expect(b.x1).toBeLessThanOrEqual(W - EXIT_MARGIN);
  });
  for (const [id, file] of MAPS) {
    it(`${id}: background has no exit art past the play-area margin`, () => {
      const svg = readFileSync(resolve(root, `assets/svg/maps/bg-${file}.svg`), 'utf8');
      // the old oversized core ring (r 56 on the edge) must be gone
      expect(svg).not.toMatch(/<circle cx="1260"[^>]*r="56"/);
      expect(svg).not.toMatch(/<circle cx="1225"[^>]*r="(46|36)"/);
      // the housing rect ends at W - margin
      const m = [
        ...svg.matchAll(
          /<rect x="([\d.]+)" y="[\d.]+" width="([\d.]+)" height="[\d.]+" rx="14"[^>]*stroke-width="4"/g,
        ),
      ];
      const ends = m.map((r) => Number(r[1]) + Number(r[2]));
      expect(ends.some((e) => Math.abs(e - (W - EXIT_MARGIN)) < 0.6)).toBe(true);
    });
  }
});
