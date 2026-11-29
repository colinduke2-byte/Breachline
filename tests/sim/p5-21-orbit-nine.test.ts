/**
 * P5-21: Orbit Nine (expert-feel map, schema tier `advanced`). Three docking-arm ground lanes
 * that units alternate between, an air lane through the central atrium, a big no-build reactor,
 * tight hull-plate build space.
 *
 * Self-crossings (see docs/reviews/G4-delta-2-F3.md): Orbit Nine has NONE on purpose. A coil that
 * crosses itself gives one tower several passes at the same unit (Verdant: +43% lane in range for
 * a range-220 tower). The expert map gets its length from three interleaved arms and a serpentine
 * middle lane instead, so towers get one pass per lane and have to be spread over three arms.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildMatchContent } from '@game/matchContent';
import { manifest } from '../../src/game/assets/manifest';
import { MapDefSchema } from '@data/schemas';
import { orbitNine, standardContent } from '@data/standard';
import { checkPlacement } from '@sim/placement';
import { LanePath } from '@sim/lanes';
import { internals } from '@sim/testing';
import { createWorld } from '@sim/world';
import { collect } from './combat-helpers';

type Pt = readonly [number, number];
const root = resolve(__dirname, '../..');
const ground = orbitNine.lanes.filter((l) => l.kind === 'ground');
const air = orbitNine.lanes.find((l) => l.kind === 'air')!;
const content = buildMatchContent(standardContent, { finalRound: 'data' });
const map = content.maps.find((m) => m.id === 'orbit-nine')!;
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

describe('Orbit Nine map data', () => {
  it('is a valid 1280x900 map in the standard bundle with a manifest background', () => {
    expect(MapDefSchema.safeParse(orbitNine).success).toBe(true);
    expect(orbitNine.size).toEqual({ w: 1280, h: 900 });
    expect(standardContent.maps?.some((m) => m.id === 'orbit-nine')).toBe(true);
    expect(manifest.some((m) => m.key === orbitNine.backgroundKey)).toBe(true);
    expect(orbitNine.flavor).toBe("Station Nine stopped answering. Its airlocks didn't.");
    // `expert` is not a schema tier; it ships as the hardest tier there is (docs/requests.md).
    expect(orbitNine.tier).toBe('advanced');
  });

  it('has ground-0, ground-1, ground-2 and an air lane, all points in bounds', () => {
    expect(ground.map((l) => l.id)).toEqual(['ground-0', 'ground-1', 'ground-2']);
    expect(air.points.length).toBeGreaterThanOrEqual(2);
    for (const l of orbitNine.lanes)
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

  it('has no self-crossing ground lane (documented: coverage comes from the three arms)', () => {
    for (const l of ground) expect(selfCrossings(l.points as Pt[]), l.id).toBe(0);
  });

  it('the three arms merge into one shared docking collar (same tail, 600+ px) and never touch before it', () => {
    const tail = (l: (typeof ground)[number]): Pt[] => {
      const i = l.points.findIndex((p) => p[0] === 900 && p[1] === 450);
      expect(i, l.id).toBeGreaterThan(0);
      return l.points.slice(i) as Pt[];
    };
    const t0 = tail(ground[0]!);
    expect(len(t0)).toBeGreaterThanOrEqual(600);
    for (const l of ground) expect(tail(l)).toEqual(t0);
    const arm = (l: (typeof ground)[number]): Pt[] => {
      const i = l.points.findIndex((p) => p[0] === 900 && p[1] === 450);
      return l.points.slice(0, i + 1) as Pt[];
    };
    // before the merge point the arms keep at least 2 halfWidths between their centrelines
    for (let i = 0; i < ground.length; i++)
      for (let j = i + 1; j < ground.length; j++) {
        const A = arm(ground[i]!);
        const B = arm(ground[j]!);
        for (const p of A.slice(0, -1))
          for (let k = 1; k < B.length; k++)
            expect(distSeg(p[0], p[1], B[k - 1]!, B[k]!)).toBeGreaterThan(2 * 22);
      }
  });

  it('the central reactor is a big no-build blocked zone and the air lane passes over it', () => {
    const reactor = orbitNine.blocked[0] as Pt[];
    expect(inPoly([640, 450], reactor)).toBe(true);
    // the atrium: the air lane crosses the reactor's centre column
    const [p, q, r] = air.points as Pt[];
    expect(p![0]).toBe(0);
    expect(q).toEqual([640, 450]);
    expect(r![1]).toBe(450);
    const xs = reactor.map((v) => v[0]);
    const ys = reactor.map((v) => v[1]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThanOrEqual(180);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThanOrEqual(180);
    // not buildable at the centre, any tower
    for (const t of content.towers)
      expect(checkPlacement(map, lanePaths, [], 640, 450, t.footprint, true)).toBe('blocked');
  });

  it('blocked plates stay off the lanes and inside the map', () => {
    for (const poly of orbitNine.blocked) {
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
    expect(orbitNine.padZones.length).toBeGreaterThanOrEqual(1);
    for (const pad of orbitNine.padZones) {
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
    expect(Object.keys(orbitNine.roundPressure ?? {}).sort()).toEqual(['easy', 'hard', 'medium']);
  });
});

describe('Orbit Nine placement and coverage', { timeout: 60_000 }, () => {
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

  it('build space is tight: under 25% of the 20 px grid is buildable for the widest footprint', () => {
    const widest = Math.max(...towers.map((t) => t.footprint));
    const total = 65 * 46;
    expect(spots(widest, false).length / total).toBeLessThan(0.25);
  });

  it('every ranged tower can be placed in range of at least 300 px of EACH ground lane', () => {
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
      if (t.id === 'radar') continue; // support aura, no attack: air-lane reach doesn't apply
      const cand = spots(t.footprint, t.allowPadZones);
      const best = Math.max(
        ...cand.map(([x, y]) => laneInRange(air.points as Pt[], x, y, t.base.range)),
      );
      expect(best, t.id).toBeGreaterThanOrEqual(300);
    }
  });
});

describe('Orbit Nine lane alternation and rounds', () => {
  it('all three ground lanes get ground units on every round 1-20', () => {
    const w = createWorld({ content, mapId: 'orbit-nine', difficultyId: 'medium' }, 42);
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
      if (total >= 3) for (const c of counts) expect(c, `round ${round}`).toBeGreaterThan(0);
      if (total >= 6) {
        const mean = total / 3;
        for (const c of counts)
          expect(Math.abs(c - mean), `round ${round} split`).toBeLessThanOrEqual(1 + total * 0.2);
      }
    }
  });

  it('is deterministic: same seed, same hash', () => {
    const h = (): number => {
      const w = createWorld({ content, mapId: 'orbit-nine', difficultyId: 'hard' }, 7);
      w.enqueue({ type: 'startRound' });
      for (let i = 0; i < 600; i++) w.tick();
      return w.state.tick + w.state.lives * 1000 + w.state.cash;
    };
    expect(h()).toBe(h());
  });
});

describe('Orbit Nine background', () => {
  const svg = readFileSync(resolve(root, 'assets/svg/maps/bg-orbit-nine.svg'), 'utf8');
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
    for (const poly of orbitNine.blocked)
      expect(svg).toContain(`points="${poly.map(([x, y]) => `${x},${y}`).join(' ')}"`);
  });
});
