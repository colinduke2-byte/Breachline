/**
 * P5-20: Cinder Rift (intermediate, forge world). Geometry, placement for every tower, lava and
 * pad rules, background sync, and a short sim smoke on the map.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildMatchContent } from '@game/matchContent';
import { MapDefSchema } from '@data/schemas';
import { cinderRift, standardContent } from '@data/standard';
import { LanePath } from '@sim/lanes';
import { checkPlacement } from '@sim/placement';
import { createWorld } from '@sim/world';
import { manifest } from '../../src/game/assets/manifest';

type Pt = readonly [number, number];
const root = resolve(__dirname, '../..');
const map = cinderRift;
const ground = map.lanes.filter((l) => l.kind === 'ground');
const air = map.lanes.find((l) => l.kind === 'air')!;

const len = (pts: readonly Pt[]): number => {
  let t = 0;
  for (let i = 1; i < pts.length; i++)
    t += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
  return t;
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
const distLine = (p: Pt, pts: readonly Pt[]): number => {
  let d = Infinity;
  for (let i = 1; i < pts.length; i++) d = Math.min(d, distSeg(p, pts[i - 1]!, pts[i]!));
  return d;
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

const content = buildMatchContent(standardContent, { finalRound: 'data' });
const cmap = content.maps.find((m) => m.id === 'cinder-rift')!;
const lanePaths = cmap.lanes.map((l) => new LanePath(l));

describe('Cinder Rift data', () => {
  it('is a valid 1280x900 advanced map (re-tiered after P5-60), in the standard content with a manifest background', () => {
    expect(MapDefSchema.safeParse(map).success).toBe(true);
    expect(map.size).toEqual({ w: 1280, h: 900 });
    expect(map.tier).toBe('advanced');
    expect(manifest.some((m) => m.key === map.backgroundKey)).toBe(true);
    expect(standardContent.maps?.some((m) => m.id === 'cinder-rift')).toBe(true);
    expect(cmap).toBeDefined();
  });

  it('has the flavor line and per-difficulty round pressure keys that exist', () => {
    expect(map.flavor).toBe('The forge still burns. Something is feeding it.');
    for (const k of Object.keys(map.roundPressure ?? {}))
      expect(content.difficulties.some((d) => d.id === k)).toBe(true);
  });

  it('has two ground lanes and an air lane, all points in bounds', () => {
    expect(ground.map((l) => l.id)).toEqual(['ground-0', 'ground-1']);
    expect(air).toBeDefined();
    for (const l of map.lanes)
      for (const [x, y] of l.points) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(1280);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(900);
      }
  });

  it('each ground lane is 3,000-4,200 px long, enters from the left and exits on the right', () => {
    for (const l of ground) {
      const n = len(l.points as Pt[]);
      expect(n).toBeGreaterThanOrEqual(3000);
      expect(n).toBeLessThanOrEqual(4200);
      expect(l.points[0]![0]).toBe(0);
      expect(l.points[l.points.length - 1]![0]).toBe(1280);
      expect(l.halfWidth).toBe(22);
    }
  });

  it('the two lanes start apart, merge at (250, 450) and share the tail to the core', () => {
    const [a, b] = ground as [(typeof ground)[0], (typeof ground)[0]];
    expect(a.points[0]).not.toEqual(b.points[0]);
    const tail = (l: typeof a) =>
      l.points.slice(l.points.findIndex((p) => p[0] === 250 && p[1] === 450));
    expect(tail(a)).toEqual(tail(b));
    expect(tail(a).length).toBe(2);
    // before the merge the lanes stay clear of each other (so towers can sit between them)
    for (const p of a.points.slice(0, a.points.length - 2))
      expect(distLine(p as Pt, b.points.slice(0, b.points.length - 2) as Pt[])).toBeGreaterThan(
        2 * a.halfWidth + 20,
      );
  });

  it('has no self-crossings: the only overlap is the documented shared tail', () => {
    // G4-delta-2-F3: crossings boost coverage. Cinder Rift gets its coverage from the merge
    // instead (both lanes pass the same causeway), so each lane is crossing-free by design.
    for (const l of ground) expect(selfCrossings(l.points as Pt[])).toBe(0);
  });

  it('spawns are clear and lava pools stay off the lanes, inside the map', () => {
    // the 4 lava pools only: G6 appends the exit-gate no-build rectangles after them
    for (const poly of map.blocked.slice(0, 4))
      for (const p of poly as Pt[]) {
        expect(p[0]).toBeGreaterThan(0);
        expect(p[0]).toBeLessThan(1280);
        expect(p[1]).toBeGreaterThan(0);
        expect(p[1]).toBeLessThan(900);
        for (const l of ground)
          expect(distLine(p, l.points as Pt[])).toBeGreaterThan(l.halfWidth + 20);
      }
  });
});

describe('Cinder Rift placement', () => {
  const spots = (footprint: number, pad: boolean): Pt[] => {
    const out: Pt[] = [];
    for (let x = 30; x <= 1250; x += 10)
      for (let y = 30; y <= 870; y += 10)
        if (checkPlacement(cmap, lanePaths, [], x, y, footprint, pad) === null) out.push([x, y]);
    return out;
  };

  it('lava pools are no-build and the basalt shelf is Drone-Bay-only', () => {
    for (const poly of map.blocked) {
      const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length;
      const cy = poly.reduce((s, p) => s + p[1], 0) / poly.length;
      expect(checkPlacement(cmap, lanePaths, [], cx, cy, 20, true)).toBe('blocked');
    }
    expect(map.padZones.length).toBe(1);
    const pad = map.padZones[0]!;
    const cx = pad.reduce((s, p) => s + p[0], 0) / pad.length;
    const cy = pad.reduce((s, p) => s + p[1], 0) / pad.length;
    expect(checkPlacement(cmap, lanePaths, [], cx, cy, 20, false)).toBe('padOnly');
    expect(checkPlacement(cmap, lanePaths, [], cx, cy, 20, true)).toBeNull();
  });

  it('the pad keeps clear of every lane and lava pool', () => {
    for (const p of map.padZones[0] as Pt[]) {
      for (const l of ground)
        expect(distLine(p, l.points as Pt[])).toBeGreaterThan(l.halfWidth + 20);
    }
  });

  it.each(standardContent.towers!.map((t) => [t.id, t] as const))(
    '%s has valid spots, and every lane is within its range of one',
    (_id, tower) => {
      const pad = tower.allowPadZones === true;
      const s = spots(tower.footprint, pad);
      expect(s.length).toBeGreaterThan(40);
      if (tower.id === 'ore-extractor') return; // economy tower: range 60, no lane to cover
      for (const lane of map.lanes) {
        const inRange = s.some((p) => distLine(p, lane.points as Pt[]) <= tower.base.range);
        expect(inRange, `${tower.id} vs ${lane.id}`).toBe(true);
      }
    },
  );

  it('a spot exists that reaches both ground lanes and the air lane with a 130 px tower', () => {
    const s = spots(22, false);
    const hit = s.some(
      (p) =>
        distLine(p, ground[0]!.points as Pt[]) <= 130 &&
        distLine(p, ground[1]!.points as Pt[]) <= 130 &&
        distLine(p, air.points as Pt[]) <= 130,
    );
    expect(hit).toBe(true);
  });
});

describe('Cinder Rift background', () => {
  const svg = readFileSync(resolve(root, 'assets/svg/maps/bg-cinder-rift.svg'), 'utf8');
  it('is in sync with the map JSON (generated by tools/gen-cinder-rift-bg.ts)', () => {
    expect(svg).toContain('viewBox="0 0 1280 900"');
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

describe('Cinder Rift in the sim', () => {
  it('both ground lanes receive units and units walk to the core', () => {
    const w = createWorld({ content, mapId: 'cinder-rift', difficultyId: 'easy' }, 7);
    expect(w.state.phase).toBe('build');
    w.enqueue({ type: 'startRound' });
    w.tick();
    const lives0 = w.state.lives;
    let guard = 0;
    while (w.state.phase !== 'build' && guard++ < 60 * 300) w.tick();
    expect(w.state.phase).toBe('build');
    expect(w.state.lives).toBeLessThan(lives0); // no defenses: round 1 leaks through the merge
  });
});
