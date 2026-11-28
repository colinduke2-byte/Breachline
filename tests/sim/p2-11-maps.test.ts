import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MapDefSchema } from '@data/schemas';
import { rimeholmColony, standardContent, verdantHollow } from '@data/standard';
import { manifest } from '../../src/game/assets/manifest';

type Pt = readonly [number, number];
const root = resolve(__dirname, '../..');

const len = (pts: readonly Pt[]): number => {
  let t = 0;
  for (let i = 1; i < pts.length; i++)
    t += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
  return t;
};
const inPoly = (p: Pt, poly: readonly Pt[]): boolean => {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!;
    const [xj, yj] = poly[j]!;
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi)
      inside = !inside;
  }
  return inside;
};
const distSeg = (p: Pt, a: Pt, b: Pt): number => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = Math.max(
    0,
    Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)),
  );
  return Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]);
};
/** Proper interior crossings between non-adjacent segments of one polyline. */
function selfCrossings(pts: readonly Pt[]): number {
  let n = 0;
  const ccw = (a: Pt, b: Pt, c: Pt): number =>
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  for (let i = 0; i + 1 < pts.length; i++)
    for (let j = i + 2; j + 1 < pts.length; j++) {
      const [a, b, c, d] = [pts[i]!, pts[i + 1]!, pts[j]!, pts[j + 1]!];
      if (ccw(a, b, c) * ccw(a, b, d) < 0 && ccw(c, d, a) * ccw(c, d, b) < 0) n++;
    }
  return n;
}

const maps = [
  { map: verdantHollow, file: 'verdant-hollow', tier: 'intermediate', min: 3000, max: 3600 },
  { map: rimeholmColony, file: 'rimeholm-colony', tier: 'advanced', min: 2200, max: 2800 },
] as const;

describe.each(maps)('$map.name', ({ map, file, tier, min, max }) => {
  const { w, h } = map.size;
  const ground = map.lanes.filter((l) => l.kind === 'ground');

  it('is a valid 1280x900 map of the right tier with a manifest background', () => {
    expect(MapDefSchema.safeParse(map).success).toBe(true);
    expect(map.size).toEqual({ w: 1280, h: 900 });
    expect(map.tier).toBe(tier);
    expect(manifest.some((m) => m.key === map.backgroundKey)).toBe(true);
    expect(standardContent.maps?.some((m) => m.id === map.id)).toBe(true);
  });

  it('has an air lane and every lane point is in bounds', () => {
    expect(map.lanes.some((l) => l.kind === 'air')).toBe(true);
    for (const l of map.lanes)
      for (const [x, y] of l.points) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(w);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(h);
      }
  });

  it(`each ground lane is ${min}-${max} px long and enters from the left edge`, () => {
    for (const l of ground) {
      expect(len(l.points as Pt[])).toBeGreaterThanOrEqual(min);
      expect(len(l.points as Pt[])).toBeLessThanOrEqual(max);
      expect(l.points[0]![0]).toBe(0);
      expect(l.halfWidth).toBe(22);
    }
  });

  it('spawns are clear and blocked polygons stay off the lanes and inside the map', () => {
    for (const l of map.lanes)
      for (const poly of map.blocked) expect(inPoly(l.points[0] as Pt, poly as Pt[])).toBe(false);
    for (const poly of map.blocked) {
      for (const p of poly as Pt[]) {
        expect(p[0]).toBeGreaterThanOrEqual(0);
        expect(p[0]).toBeLessThanOrEqual(w);
        expect(p[1]).toBeGreaterThanOrEqual(0);
        expect(p[1]).toBeLessThanOrEqual(h);
        for (const l of ground)
          for (let i = 1; i < l.points.length; i++)
            expect(distSeg(p, l.points[i - 1] as Pt, l.points[i] as Pt)).toBeGreaterThan(
              l.halfWidth,
            );
      }
      for (const l of ground)
        for (const v of l.points) expect(inPoly(v as Pt, poly as Pt[])).toBe(false);
    }
  });

  describe('background', () => {
    const svg = readFileSync(resolve(root, `assets/svg/maps/bg-${file}.svg`), 'utf8');
    it('is in sync with the map JSON', () => {
      expect(svg).toContain(`viewBox="0 0 ${w} ${h}"`);
      for (const l of ground) {
        const d = `M${l.points.map(([x, y]) => `${x} ${y}`).join(' L')}`;
        expect(svg).toContain(`d="${d}"`);
        const widths = [
          ...svg.matchAll(new RegExp(`d="${d}"[^>]*stroke-width="([\\d.]+)"`, 'g')),
        ].map((m) => Number(m[1]));
        expect(Math.max(...widths)).toBeGreaterThanOrEqual(2 * l.halfWidth + 8);
      }
      for (const poly of map.blocked)
        expect(svg).toContain(`points="${poly.map(([x, y]) => `${x},${y}`).join(' ')}"`);
    });
  });
});

describe('Verdant Hollow specifics', () => {
  const g = verdantHollow.lanes.find((l) => l.id === 'ground-0')!;
  it('the ground path crosses itself exactly once (G4 F1 removed the final hook)', () => {
    expect(selfCrossings(g.points as Pt[])).toBe(1);
  });
  it('the giant tree is a blocked zone in the middle of the map', () => {
    const tree = verdantHollow.blocked[0] as Pt[];
    expect(inPoly([640, 470], tree)).toBe(true);
  });
  it('the air lane is a diagonal', () => {
    const a = verdantHollow.lanes.find((l) => l.kind === 'air')!;
    const [p, q] = [a.points[0]!, a.points[a.points.length - 1]!];
    expect(Math.abs(q[0] - p[0])).toBeGreaterThan(400);
    expect(Math.abs(q[1] - p[1])).toBeGreaterThan(400);
  });
  it('has the plan flavor line', () => {
    expect(verdantHollow.flavor).toBe('The jungle grew back overnight. So did they.');
  });
});

describe('Rimeholm Colony specifics', () => {
  it('has exactly two ground lanes, ground-0 and ground-1, that never cross', () => {
    const ids = rimeholmColony.lanes.filter((l) => l.kind === 'ground').map((l) => l.id);
    expect(ids).toEqual(['ground-0', 'ground-1']);
    const [a, b] = rimeholmColony.lanes.filter((l) => l.kind === 'ground');
    for (const p of a!.points)
      for (let i = 1; i < b!.points.length; i++)
        expect(distSeg(p as Pt, b!.points[i - 1] as Pt, b!.points[i] as Pt)).toBeGreaterThan(44);
  });
  it('has the plan flavor line', () => {
    expect(rimeholmColony.flavor).toBe('Last outpost before the dark side. Hold it.');
  });
});
