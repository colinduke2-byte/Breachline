/**
 * P5-23: Crystal Caverns (advanced). Two ground lanes weave between crystal pillars and briefly
 * run parallel, a narrow air lane through the skylight, small build pockets and crystal clusters.
 *
 * Self-crossings (see docs/reviews/G4-delta-2-F3.md): neither lane crosses ITSELF (a self-crossing
 * gives one tower several passes at the same unit). The two lanes cross EACH OTHER three times, on
 * purpose: a tower at a crossing covers both lanes, so the weave rewards spreading over the map
 * while keeping one pass per lane per tower.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildMatchContent } from '@game/matchContent';
import { manifest } from '../../src/game/assets/manifest';
import { MapDefSchema } from '@data/schemas';
import { crystalCaverns, standardContent } from '@data/standard';
import { checkPlacement } from '@sim/placement';
import { LanePath } from '@sim/lanes';
import { internals } from '@sim/testing';
import { createWorld } from '@sim/world';
import { collect } from './combat-helpers';

type Pt = readonly [number, number];
const root = resolve(__dirname, '../..');
const ground = crystalCaverns.lanes.filter((l) => l.kind === 'ground');
const air = crystalCaverns.lanes.find((l) => l.kind === 'air')!;
const content = buildMatchContent(standardContent, { finalRound: 'data' });
const map = content.maps.find((m) => m.id === 'crystal-caverns')!;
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

describe('Crystal Caverns map data', () => {
  it('is a valid 1280x900 map in the standard bundle with a manifest background', () => {
    expect(MapDefSchema.safeParse(crystalCaverns).success).toBe(true);
    expect(crystalCaverns.size).toEqual({ w: 1280, h: 900 });
    expect(standardContent.maps?.some((m) => m.id === 'crystal-caverns')).toBe(true);
    expect(manifest.some((m) => m.key === crystalCaverns.backgroundKey)).toBe(true);
    expect(crystalCaverns.flavor).toBe('The crystals hum when they come.');
    // `expert` is not a schema tier; it ships as the hardest tier there is (docs/requests.md).
    expect(crystalCaverns.tier).toBe('advanced');
  });

  it('has ground-0, ground-1 and an air lane, all points in bounds', () => {
    expect(ground.map((l) => l.id)).toEqual(['ground-0', 'ground-1']);
    expect(air.points.length).toBeGreaterThanOrEqual(2);
    for (const l of crystalCaverns.lanes)
      for (const [x, y] of l.points) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(1280);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(900);
      }
  });

  it('each ground lane is 3,000-4,200 px long, enters from the left edge and exits at the right edge', () => {
    for (const l of ground) {
      const L = len(l.points as Pt[]);
      expect(L, l.id).toBeGreaterThanOrEqual(3000);
      expect(L, l.id).toBeLessThanOrEqual(4200);
      expect(l.points[0]![0]).toBe(0);
      expect(l.points[l.points.length - 1]![0]).toBe(1280);
      expect(l.halfWidth).toBe(22);
    }
  });

  it('lane points are reachable: LanePath total length matches and every lane ends at the one core exit', () => {
    for (const l of ground) {
      const lp = lanePaths[map.lanes.findIndex((m) => m.id === l.id)]!;
      expect(lp.length).toBeCloseTo(len(l.points as Pt[]), 3);
    }
    for (const l of ground) expect(l.points[l.points.length - 1]).toEqual([1280, 450]);
    const a = air.points[air.points.length - 1]!;
    expect(a[0]).toBe(1280);
  });

  it('has no self-crossing ground lane (documented: coverage comes from the weave)', () => {
    for (const l of ground) expect(selfCrossings(l.points as Pt[]), l.id).toBe(0);
  });

  it('the two lanes cross each other exactly three times (intentional, documented)', () => {
    const A = ground[0]!.points as Pt[];
    const B = ground[1]!.points as Pt[];
    const ccw = (a: Pt, b: Pt, c: Pt): number =>
      (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    let n = 0;
    for (let i = 0; i + 1 < A.length; i++)
      for (let j = 0; j + 1 < B.length; j++) {
        const [a, b, c, d] = [A[i]!, A[i + 1]!, B[j]!, B[j + 1]!];
        if (ccw(a, b, c) * ccw(a, b, d) < 0 && ccw(c, d, a) * ccw(c, d, b) < 0) n++;
      }
    expect(n).toBe(3);
  });

  it('the lanes run parallel for 300+ px (60 px apart) before the weave takes them apart', () => {
    const A = ground[0]!.points as Pt[];
    const B = ground[1]!.points as Pt[];
    let run = 0;
    for (let i = 1; i < A.length; i++) {
      const a = A[i - 1]!;
      const b = A[i]!;
      if (a[1] !== b[1]) continue; // horizontal legs only
      const n = Math.ceil(Math.abs(b[0] - a[0]) / 5);
      for (let k = 0; k < n; k++) {
        const x = a[0] + ((b[0] - a[0]) * k) / n;
        const d = Math.min(...B.slice(1).map((q, j) => distSeg(x, a[1], B[j]!, q)));
        if (d > 44 && d <= 70) run += 5;
      }
    }
    expect(run).toBeGreaterThanOrEqual(300);
    // never closer than two lane half-widths except where they cross or share the exit tail
    for (const p of A)
      if (p[0] < 1100)
        for (let k = 1; k < B.length; k++) {
          const d = distSeg(p[0], p[1], B[k - 1]!, B[k]!);
          if (d < 44) expect(d, `${p}`).toBeLessThan(1e-6); // only at a crossing point on a vertex
        }
  });

  it('both lanes share the last 120 px to the one core exit', () => {
    expect(ground[0]!.points.slice(-2)).toEqual([
      [1100, 450],
      [1280, 450],
    ]);
    expect(ground[1]!.points.slice(-2)).toEqual([
      [1160, 450],
      [1280, 450],
    ]);
  });

  it('crystal clusters are irregular no-build zones; the skylight air lane crosses the cave centre', () => {
    expect(crystalCaverns.blocked.length).toBeGreaterThanOrEqual(5);
    for (const t of content.towers) {
      const poly = crystalCaverns.blocked[0] as Pt[];
      const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length;
      const cy = poly.reduce((s, p) => s + p[1], 0) / poly.length;
      expect(checkPlacement(map, lanePaths, [], cx, cy, t.footprint, true)).toBe('blocked');
    }
    const [p, q, r] = air.points as Pt[];
    expect(p![0]).toBe(0);
    expect(q![0]).toBe(640);
    expect(r![0]).toBe(1280);
  });

  it('blocked plates stay off the lanes and inside the map', () => {
    for (const poly of crystalCaverns.blocked) {
      for (const p of poly as Pt[]) {
        expect(p[0]).toBeGreaterThanOrEqual(0);
        expect(p[0]).toBeLessThanOrEqual(1280);
        expect(p[1]).toBeGreaterThanOrEqual(0);
        expect(p[1]).toBeLessThanOrEqual(900);
        for (const l of ground)
          for (let i = 1; i < l.points.length; i++)
            expect(distSeg(p[0], p[1], l.points[i - 1] as Pt, l.points[i] as Pt)).toBeGreaterThan(
              22,
            );
      }
      for (const l of ground)
        for (const v of l.points) expect(inPoly(v as Pt, poly as Pt[])).toBe(false);
    }
  });

  it('has a pad zone only pad towers can use, clear of every lane', () => {
    expect(crystalCaverns.padZones.length).toBeGreaterThanOrEqual(1);
    for (const pad of crystalCaverns.padZones) {
      const cx = pad.reduce((s, p) => s + p[0], 0) / pad.length;
      const cy = pad.reduce((s, p) => s + p[1], 0) / pad.length;
      expect(checkPlacement(map, lanePaths, [], cx, cy, 20, false)).toBe('padOnly');
      expect(checkPlacement(map, lanePaths, [], cx, cy, 20, true)).toBeNull();
      for (const [px, py] of pad)
        for (const l of ground)
          for (let i = 1; i < l.points.length; i++)
            expect(distSeg(px, py, l.points[i - 1] as Pt, l.points[i] as Pt)).toBeGreaterThan(22);
    }
  });

  it('has round pressure for easy, medium and hard', () => {
    expect(Object.keys(crystalCaverns.roundPressure ?? {}).sort()).toEqual([
      'easy',
      'hard',
      'medium',
    ]);
  });
});

describe('Crystal Caverns placement and coverage', { timeout: 60_000 }, () => {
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

  it('every tower in the bundle has at least 10 valid spots (20 px grid) (tight, but never a dead map)', () => {
    expect(towers.length).toBeGreaterThanOrEqual(9);
    for (const t of towers) {
      const n = spots(t.footprint, t.allowPadZones).length;
      expect(n, t.id).toBeGreaterThanOrEqual(10);
    }
  });

  it('build space is scattered pockets: 10-40% of the 20 px grid is buildable for the widest footprint', () => {
    const widest = Math.max(...towers.map((t) => t.footprint));
    const total = 65 * 46;
    const share = spots(widest, false).length / total;
    expect(share).toBeLessThan(0.4);
    expect(share).toBeGreaterThan(0.1);
  });

  it('every ranged tower can be placed in range of at least 300 px of EACH ground lane (hard-counter answers reach both lanes)', () => {
    for (const t of towers) {
      if (t.base.range < 100 || t.base.range >= 1000) continue; // economy and global-range towers
      const cand = spots(t.footprint, t.allowPadZones);
      for (const l of ground) {
        const best = Math.max(
          ...cand.map(([x, y]) => laneInRange(l.points as Pt[], x, y, t.base.range)),
        );
        expect(best, `${t.id} vs ${l.id}`).toBeGreaterThanOrEqual(300);
      }
    }
  });

  it('every anti-air tower can be placed in range of at least 300 px of the air lane', () => {
    for (const t of towers) {
      if (t.base.targets === 'ground' || t.base.range < 100 || t.base.range >= 1000) continue;
      const cand = spots(t.footprint, t.allowPadZones);
      const best = Math.max(
        ...cand.map(([x, y]) => laneInRange(air.points as Pt[], x, y, t.base.range)),
      );
      // a short-range support dish (radar, 130) can cover at most ~2x its range of a straight lane
      expect(best, t.id).toBeGreaterThanOrEqual(Math.min(300, 1.6 * t.base.range));
    }
  });
});

describe('Crystal Caverns lane alternation and rounds', () => {
  it('both ground lanes get ground units on every round 1-20', () => {
    const w = createWorld({ content, mapId: 'crystal-caverns', difficultyId: 'medium' }, 42);
    const idx = ground.map((g) => map.lanes.findIndex((l) => l.id === g.id));
    const spawned = collect(w, 'unitSpawned');
    for (let round = 1; round <= 20; round++) {
      const start = spawned.length;
      internals(w).state.lives = 1_000_000;
      internals(w).state.cash = 0;
      w.enqueue({ type: 'startRound' });
      w.tick();
      let guard = 0;
      while (w.state.phase !== 'build' && guard++ < 60 * 400) w.tick();
      const mine = spawned.slice(start).filter((e) => e.parentId === -1);
      const lane = (e: Record<string, unknown>) => e.lane as unknown;
      const counts = ground.map(
        (g, i) => mine.filter((e) => lane(e) === g.id || lane(e) === idx[i]).length,
      );
      const total = counts.reduce((a, b) => a + b, 0);
      if (total >= 2) for (const c of counts) expect(c, `round ${round}`).toBeGreaterThan(0);
      if (total >= 6) {
        const mean = total / 2;
        for (const c of counts)
          expect(Math.abs(c - mean), `round ${round} split`).toBeLessThanOrEqual(1 + total * 0.2);
      }
    }
  });

  it('is deterministic: same seed, same hash', () => {
    const h = (): number => {
      const w = createWorld({ content, mapId: 'crystal-caverns', difficultyId: 'hard' }, 7);
      w.enqueue({ type: 'startRound' });
      for (let i = 0; i < 600; i++) w.tick();
      return w.state.tick + w.state.lives * 1000 + w.state.cash;
    };
    expect(h()).toBe(h());
  });
});

describe('Crystal Caverns background', () => {
  const svg = readFileSync(resolve(root, 'assets/svg/maps/bg-crystal-caverns.svg'), 'utf8');
  it('is in sync with the map JSON', () => {
    expect(svg).toContain('viewBox="0 0 1280 900"');
    for (const l of ground) {
      const d = `M${l.points.map(([x, y]) => `${x} ${y}`).join(' L')}`;
      expect(svg).toContain(`d="${d}"`);
      const widths = [
        ...svg.matchAll(new RegExp(`d="${d}"[^>]*stroke-width="([\\d.]+)"`, 'g')),
      ].map((m) => Number(m[1]));
      expect(Math.max(...widths)).toBeGreaterThanOrEqual(2 * l.halfWidth + 8);
    }
    for (const poly of crystalCaverns.blocked)
      expect(svg).toContain(`points="${poly.map(([x, y]) => `${x},${y}`).join(' ')}"`);
  });
});
