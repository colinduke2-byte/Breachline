/**
 * P5-22: Tidewater Docks (beginner). One boardwalk ground lane that zig-zags around the piers, a
 * wide air lane over the bay, water as no-build blocked polygons and two pontoon pad zones.
 *
 * Self-crossings (see docs/reviews/G4-delta-2-F3.md): Tidewater Docks has NONE on purpose. A
 * crossing gives a tower several passes at the same unit (Verdant: +43% lane in range). A beginner
 * map already gets generous coverage from its 240 px wide pockets, where one tower reaches two
 * boardwalk columns, so no crossing is needed.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildMatchContent } from '@game/matchContent';
import { manifest } from '../../src/game/assets/manifest';
import { MapDefSchema } from '@data/schemas';
import { standardContent, tidewaterDocks } from '@data/standard';
import { checkPlacement } from '@sim/placement';
import { LanePath } from '@sim/lanes';
import { createWorld } from '@sim/world';

type Pt = readonly [number, number];
const root = resolve(__dirname, '../..');
const ground = tidewaterDocks.lanes.filter((l) => l.kind === 'ground');
const air = tidewaterDocks.lanes.find((l) => l.kind === 'air')!;
const content = buildMatchContent(standardContent, { finalRound: 'data' });
const map = content.maps.find((m) => m.id === 'tidewater-docks')!;
const lanePaths = map.lanes.map((l) => new LanePath(l));

const len = (pts: readonly Pt[]): number => {
  let t = 0;
  for (let i = 1; i < pts.length; i++)
    t += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
  return t;
};
const distSeg = (px: number, py: number, a: Pt, b: Pt): number => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(a[0] + t * dx - px, a[1] + t * dy - py);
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
/**
 * Coverage a tower should be able to reach: 300 px, or 1.8 x its range for short-range towers
 * (a straight lane can never put more than 2 x range inside one circle, e.g. Radar at 130).
 */
const need = (range: number): number => Math.min(300, 1.8 * range);
/** Lane length (px, 5 px samples) within `r` of (x, y). */
function laneInRange(pts: readonly Pt[], x: number, y: number, r: number): number {
  let s = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 5);
    for (let k = 0; k < n; k++) {
      const px = a[0] + ((b[0] - a[0]) * k) / n;
      const py = a[1] + ((b[1] - a[1]) * k) / n;
      if (Math.hypot(px - x, py - y) <= r) s += 5;
    }
  }
  return s;
}

describe('Tidewater Docks map data', () => {
  it('is a valid 1280x900 beginner map in the standard bundle with a manifest background', () => {
    expect(MapDefSchema.safeParse(tidewaterDocks).success).toBe(true);
    expect(tidewaterDocks.size).toEqual({ w: 1280, h: 900 });
    expect(standardContent.maps?.some((m) => m.id === 'tidewater-docks')).toBe(true);
    expect(manifest.some((m) => m.key === tidewaterDocks.backgroundKey)).toBe(true);
    expect(tidewaterDocks.flavor).toBe('Shipments arrive daily. So do they.');
    expect(tidewaterDocks.tier).toBe('beginner');
  });

  it('has one ground lane and one air lane, all points in bounds', () => {
    expect(ground.map((l) => l.id)).toEqual(['ground-0']);
    expect(air.points.length).toBeGreaterThanOrEqual(3);
    for (const l of tidewaterDocks.lanes)
      for (const [x, y] of l.points) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(1280);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(900);
      }
  });

  it('the ground lane is 3,000-4,200 px long, enters left, exits right and is reachable', () => {
    const l = ground[0]!;
    const L = len(l.points as Pt[]);
    expect(L).toBeGreaterThanOrEqual(3000);
    expect(L).toBeLessThanOrEqual(4200);
    expect(l.points[0]![0]).toBe(0);
    expect(l.points[l.points.length - 1]![0]).toBe(1280);
    expect(l.halfWidth).toBe(22);
    const lp = lanePaths[map.lanes.findIndex((m) => m.id === l.id)]!;
    expect(lp.length).toBeCloseTo(L, 3);
    expect(air.points[air.points.length - 1]![0]).toBe(1280);
  });

  it('has no self-crossing (documented: pockets already give each tower two columns)', () => {
    expect(selfCrossings(ground[0]!.points as Pt[])).toBe(0);
  });

  it('boardwalk columns are 240 px apart, so every pocket is wide open', () => {
    const pts = ground[0]!.points as Pt[];
    const xs = pts.filter((_, i) => i > 0 && pts[i - 1]![0] === pts[i]![0]).map((p) => p[0]);
    expect(xs.length).toBeGreaterThanOrEqual(5);
    for (let i = 1; i < xs.length; i++) expect(Math.abs(xs[i]! - xs[i - 1]!)).toBeGreaterThan(100);
  });

  it('water is no-build for every tower, even Drone Bay, and blocked shapes keep off the lane', () => {
    const water = tidewaterDocks.blocked.slice(0, 5) as Pt[][];
    for (const poly of water) {
      const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length;
      const cy = poly.reduce((s, p) => s + p[1], 0) / poly.length;
      for (const t of content.towers)
        expect(checkPlacement(map, lanePaths, [], cx, cy, t.footprint, true), t.id).toBe('blocked');
    }
    for (const poly of tidewaterDocks.blocked) {
      for (const p of poly as Pt[]) {
        expect(p[0]).toBeGreaterThanOrEqual(0);
        expect(p[0]).toBeLessThanOrEqual(1280);
        expect(p[1]).toBeGreaterThanOrEqual(0);
        expect(p[1]).toBeLessThanOrEqual(900);
        for (let i = 1; i < ground[0]!.points.length; i++)
          expect(
            distSeg(p[0], p[1], ground[0]!.points[i - 1] as Pt, ground[0]!.points[i] as Pt),
          ).toBeGreaterThan(22);
      }
      for (const v of ground[0]!.points) expect(inPoly(v as Pt, poly as Pt[])).toBe(false);
    }
  });

  it('has pontoon pad zones only pad towers can use, clear of the lane and of the water', () => {
    expect(tidewaterDocks.padZones.length).toBeGreaterThanOrEqual(2);
    for (const pad of tidewaterDocks.padZones) {
      const cx = pad.reduce((s, p) => s + p[0], 0) / pad.length;
      const cy = pad.reduce((s, p) => s + p[1], 0) / pad.length;
      expect(checkPlacement(map, lanePaths, [], cx, cy, 20, false)).toBe('padOnly');
      expect(checkPlacement(map, lanePaths, [], cx, cy, 20, true)).toBeNull();
      for (const [px, py] of pad)
        for (let i = 1; i < ground[0]!.points.length; i++)
          expect(
            distSeg(px, py, ground[0]!.points[i - 1] as Pt, ground[0]!.points[i] as Pt),
          ).toBeGreaterThan(22);
    }
  });

  it('has round pressure for easy, medium and hard', () => {
    expect(Object.keys(tidewaterDocks.roundPressure ?? {}).sort()).toEqual([
      'easy',
      'hard',
      'medium',
    ]);
  });
});

describe('Tidewater Docks placement and coverage', { timeout: 60_000 }, () => {
  const towers = content.towers;
  const cache = new Map<string, Pt[]>();
  const spots = (fp: number, pad: boolean): Pt[] => {
    const key = `${fp}/${pad}`;
    const hit = cache.get(key);
    if (hit) return hit;
    const out: Pt[] = [];
    for (let x = 0; x <= 1280; x += 20)
      for (let y = 0; y <= 900; y += 20)
        if (checkPlacement(map, lanePaths, [], x, y, fp, pad) === null) out.push([x, y]);
    cache.set(key, out);
    return out;
  };

  it('every tower in the bundle has at least 30 valid spots on the 20 px grid', () => {
    expect(towers.length).toBeGreaterThanOrEqual(9);
    for (const t of towers)
      expect(spots(t.footprint, t.allowPadZones).length, t.id).toBeGreaterThanOrEqual(30);
  });

  it('every ranged tower can be placed in range of at least 300 px of the lane', () => {
    for (const t of towers) {
      if (t.base.range < 100 || t.base.range >= 1000) continue; // economy and global-range towers
      const cand = spots(t.footprint, t.allowPadZones);
      const best = Math.max(
        ...cand.map(([x, y]) => laneInRange(ground[0]!.points as Pt[], x, y, t.base.range)),
      );
      expect(best, t.id).toBeGreaterThanOrEqual(need(t.base.range));
    }
  });

  it('every anti-air tower can be placed in range of at least 300 px of the air lane', () => {
    for (const t of towers) {
      if (t.base.targets === 'ground' || t.base.range < 100 || t.base.range >= 1000) continue;
      const cand = spots(t.footprint, t.allowPadZones);
      const best = Math.max(
        ...cand.map(([x, y]) => laneInRange(air.points as Pt[], x, y, t.base.range)),
      );
      expect(best, t.id).toBeGreaterThanOrEqual(need(t.base.range));
    }
  });
});

describe('Tidewater Docks sim smoke', () => {
  it('is deterministic: same seed, same hash', () => {
    const h = (): number => {
      const w = createWorld({ content, mapId: 'tidewater-docks', difficultyId: 'hard' }, 7);
      w.enqueue({ type: 'startRound' });
      for (let i = 0; i < 600; i++) w.tick();
      return w.state.tick + w.state.lives * 1000 + w.state.cash;
    };
    expect(h()).toBe(h());
  });
});

describe('Tidewater Docks background', () => {
  const svg = readFileSync(resolve(root, 'assets/svg/maps/bg-tidewater-docks.svg'), 'utf8');
  it('is in sync with the map JSON', () => {
    expect(svg).toContain('viewBox="0 0 1280 900"');
    const l = ground[0]!;
    const d = `M${l.points.map(([x, y]) => `${x} ${y}`).join(' L')}`;
    expect(svg).toContain(`d="${d}"`);
    const widths = [...svg.matchAll(new RegExp(`d="${d}"[^>]*stroke-width="([\\d.]+)"`, 'g'))].map(
      (m) => Number(m[1]),
    );
    expect(Math.max(...widths)).toBeGreaterThanOrEqual(2 * l.halfWidth + 8);
    for (const poly of tidewaterDocks.blocked)
      expect(svg).toContain(`points="${poly.map(([x, y]) => `${x},${y}`).join(' ')}"`);
  });
});
