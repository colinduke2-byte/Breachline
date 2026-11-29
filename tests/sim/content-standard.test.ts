import { describe, expect, it } from 'vitest';
import { computeRbe } from '@data/rbe';
import { MapDefSchema, TowerDefSchema, UnitDefSchema } from '@data/schemas';
import { resolveLoadout } from '@data/patch';
import { dustfallMine, pulseTurret, standardContent, standardRounds, units } from '@data/standard';
import { validateAll } from '@data/validate';
import { exec } from './helpers';
import { playRounds, printTable, SPOTS, standardWorld } from './standard-harness';

type Pt = readonly [number, number];

const lane = (id: string) => dustfallMine.lanes.find((l) => l.id === id)!;
const groundPts = lane('ground-0').points as Pt[];

function pathLength(pts: readonly Pt[]): number {
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i]![0] - pts[i - 1]![0];
    const dy = pts[i]![1] - pts[i - 1]![1];
    total += Math.sqrt(dx * dx + dy * dy);
  }
  return total;
}

function pointInPolygon(p: Pt, poly: readonly Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!;
    const [xj, yj] = poly[j]!;
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = a[0] + t * dx - p[0];
  const cy = a[1] + t * dy - p[1];
  return Math.sqrt(cx * cx + cy * cy);
}

describe('standard content bundle', () => {
  it('validateAll passes (partial)', () => {
    const r = validateAll(standardContent, { partial: true });
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
  });

  it('validateAll passes in full (rounds 1-80 cover every difficulty)', () => {
    const r = validateAll(standardContent, { partial: false });
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
  });

  it('each piece parses against its schema', () => {
    expect(TowerDefSchema.safeParse(pulseTurret).success).toBe(true);
    for (const u of units) expect(UnitDefSchema.safeParse(u).success).toBe(true);
    expect(MapDefSchema.safeParse(dustfallMine).success).toBe(true);
  });
});

describe('units', () => {
  it('spark/drone/striker use the PLAN 1.3 speeds, colors and RBE', () => {
    const parsed = units.map((u) => UnitDefSchema.parse(u));
    expect(parsed.slice(0, 3).map((u) => [u.id, u.speed, u.layerColor])).toEqual([
      ['spark', 1, '#e8413c'],
      ['drone', 1.4, '#2f7de1'],
      ['striker', 1.8, '#38b34a'],
    ]);
    expect(Object.fromEntries(computeRbe(parsed))).toMatchObject({
      spark: 1,
      drone: 2,
      striker: 3,
    });
  });
});

describe('Pulse Turret (PLAN 1.4)', () => {
  const tower = TowerDefSchema.parse(pulseTurret);
  const main = (a: number, b: number) =>
    resolveLoadout(tower, [a, b]).behaviors.find((x) => x.id === 'main')! as unknown as {
      interval: number;
      count?: number;
      projectile: {
        pierce: number;
        speed: number;
        damage: { amount: number; bypassImmunity?: string[] };
      };
    };

  it('has the planned base stats', () => {
    expect(tower.cost).toBe(200);
    expect(tower.base.targets).toBe('both');
    const m = main(0, 0);
    expect(tower.base.range).toBe(160);
    expect(m.interval).toBe(0.95);
    expect(m.projectile.damage).toMatchObject({ amount: 1, type: 'kinetic' });
    expect(m.projectile.pierce).toBe(2);
    expect(m.projectile.speed).toBe(900);
  });

  it('path A T1 is -20% interval, T2 adds a projectile; path B T2 adds pierce and bypasses kinetic immunity', () => {
    expect(main(1, 0).interval).toBeCloseTo(0.95 * 0.8, 10);
    expect(main(2, 0).count).toBe(2);
    expect(main(0, 2).projectile.pierce).toBe(3);
    expect(main(0, 2).projectile.damage.bypassImmunity).toEqual(['kinetic']);
  });

  it('Hyperrail sets pierce to exactly 100 whatever B2/B3 added', () => {
    expect(main(0, 3).projectile.pierce).toBe(7);
    expect(main(0, 4).projectile.pierce).toBe(100);
  });

  it('Storm Gatling grants the storm ability', () => {
    expect(resolveLoadout(tower, [4, 0]).abilities.map((a) => a.id)).toEqual(['storm']);
  });

  it('descriptions are qualitative (no digits)', () => {
    for (const p of tower.paths) {
      for (const t of p.tiers) {
        expect(t.description).not.toMatch(/\d/);
        expect(t.name).not.toMatch(/\d/);
      }
    }
    expect(tower.flavor).toBe('Cheap, reliable, everywhere. The backbone of every colony defense.');
  });
});

describe('Dustfall Mine', () => {
  const { w, h } = dustfallMine.size;

  it('is a 1280x900 beginner map with the plan flavor', () => {
    expect(dustfallMine.size).toEqual({ w: 1280, h: 900 });
    expect(dustfallMine.tier).toBe('beginner');
    expect(dustfallMine.flavor).toBe(
      'The first ore shipment never left. Something came up the shaft.',
    );
  });

  it('every lane point is inside the play area', () => {
    for (const l of dustfallMine.lanes) {
      for (const [x, y] of l.points) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(w);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(h);
      }
    }
  });

  it('ground lane: halfWidth 22, enters at the left edge, exits right/bottom, 6-9 bends', () => {
    const g = lane('ground-0');
    expect(g.halfWidth).toBe(22);
    expect(groundPts[0]![0]).toBe(0);
    const last = groundPts[groundPts.length - 1]!;
    expect(last[0] === w || last[1] === h).toBe(true);
    const bends = groundPts.length - 2;
    expect(bends).toBeGreaterThanOrEqual(6);
    expect(bends).toBeLessThanOrEqual(9);
  });

  it('ground path length is 3,500-4,500 px', () => {
    const len = pathLength(groundPts);
    expect(len).toBeGreaterThanOrEqual(3500);
    expect(len).toBeLessThanOrEqual(4500);
  });

  it('has an air lane and 2-3 decorative blocked polygons (plus the gate keep-out)', () => {
    expect(lane('air').kind).toBe('air');
    expect(dustfallMine.blocked.length).toBeGreaterThanOrEqual(2);
    // 2-3 decorative polygons; G6 appends the exit-gate no-build rectangles after them (max 8)
    expect(dustfallMine.blocked.length).toBeLessThanOrEqual(3 + 8);
  });

  it('no blocked polygon covers a lane spawn point', () => {
    for (const l of dustfallMine.lanes) {
      const start = l.points[0] as Pt;
      for (const poly of dustfallMine.blocked) {
        expect(pointInPolygon(start, poly as Pt[])).toBe(false);
      }
    }
  });

  it('blocked polygons stay clear of the ground track and inside the play area', () => {
    const g = lane('ground-0');
    for (const poly of dustfallMine.blocked) {
      const pts = poly as Pt[];
      for (const p of pts) {
        expect(p[0]).toBeGreaterThanOrEqual(0);
        expect(p[0]).toBeLessThanOrEqual(w);
        expect(p[1]).toBeGreaterThanOrEqual(0);
        expect(p[1]).toBeLessThanOrEqual(h);
        for (let i = 1; i < groundPts.length; i++) {
          expect(distToSegment(p, groundPts[i - 1]!, groundPts[i]!)).toBeGreaterThan(g.halfWidth);
        }
      }
      // Lane vertices must not sit inside a polygon either.
      for (const v of groundPts) expect(pointInPolygon(v, pts)).toBe(false);
    }
  });
});

describe('standard rounds 1-10', () => {
  const rbe = computeRbe(units.map((u) => UnitDefSchema.parse(u)));
  const rounds = standardRounds.rounds.slice(0, 10);

  it('has exactly 10 contiguous rounds under the "standard" round set', () => {
    expect(standardRounds.id).toBe('standard');
    expect(rounds.map((r) => r.round)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('only uses spark/drone/striker, no modifiers', () => {
    for (const r of rounds) {
      for (const g of r.groups) {
        expect(['spark', 'drone', 'striker']).toContain(g.unit);
        expect(g.modifiers ?? []).toEqual([]);
      }
    }
  });

  const roundRbe = (i: number): number =>
    rounds[i]!.groups.reduce((s, g) => s + g.count * rbe.get(g.unit)!, 0);
  const roundSpawnSeconds = (i: number): number =>
    Math.max(...rounds[i]!.groups.map((g) => (g.delay ?? 0) + (g.count - 1) * g.spacing));

  it('round 1 is 20 sparks, round 10 mixes ~30 drones and ~10 strikers', () => {
    expect(rounds[0]!.groups).toEqual([{ unit: 'spark', count: 20, spacing: 1 }]);
    const r10 = rounds[9]!.groups;
    expect(r10.find((g) => g.unit === 'drone')!.count).toBe(30);
    expect(r10.find((g) => g.unit === 'striker')!.count).toBe(10);
  });

  it('RBE ramps gently: never more than +40% over the previous round, round 10 is the hardest', () => {
    const totals = rounds.map((_, i) => roundRbe(i));
    expect(totals).toEqual([20, 25, 32, 40, 52, 54, 74, 80, 84, 110]);
    for (let i = 1; i < totals.length; i++)
      expect(totals[i]!).toBeLessThanOrEqual(totals[i - 1]! * 1.4);
    expect(Math.max(...totals)).toBe(totals[9]);
  });

  it('spawn windows are 7-25 seconds (rounds 1-10 last about 15-25s)', () => {
    for (let i = 0; i < rounds.length; i++) {
      expect(roundSpawnSeconds(i)).toBeGreaterThanOrEqual(7);
      expect(roundSpawnSeconds(i)).toBeLessThanOrEqual(25);
    }
  });

  /**
   * Analytic sanity check for "beatable by 2-3 unupgraded Pulse Turrets". Fluid model, deliberately
   * pessimistic: 3 turrets, each covering two serpentine rows (chord ~220 px per row), a hit pops
   * one layer, and an average effective pierce of 1.5 (not the full 2).
   */
  it('every round is within the damage capacity of 3 unupgraded Pulse Turrets (fluid model)', () => {
    const m = TowerDefSchema.parse(pulseTurret).base.behaviors[0] as unknown as {
      interval: number;
      projectile: { damage: { amount: number } };
    };
    const hitsPerSecond = (3 * 1.5 * m.projectile.damage.amount) / m.interval;
    const coveredPx = 3 * 2 * 220;
    const speeds = new Map(units.map((u) => [u.id, u.speed * 60]));
    for (let i = 0; i < rounds.length; i++) {
      const fastest = Math.max(...rounds[i]!.groups.map((g) => speeds.get(g.unit)!));
      const exposure = roundSpawnSeconds(i) + coveredPx / fastest;
      const capacity = hitsPerSecond * exposure;
      // 1.5x headroom so overkill/misses/leaks of a few units still fit.
      expect(capacity).toBeGreaterThanOrEqual(roundRbe(i) * 1.5);
    }
  });

  it('r1-10 produce zero leaks against 3 unupgraded Pulse Turrets in the real sim', () => {
    const w = standardWorld();
    for (const p of SPOTS) {
      const r = exec(w, { type: 'placeTower', towerType: 'pulse-turret', x: p.x, y: p.y });
      expect(r).toEqual({ ok: true, reason: null });
    }
    expect(w.towerList()).toHaveLength(3);
    const res = playRounds(w, 10, () => []);
    printTable('3 unupgraded Pulse Turrets, Dustfall Mine (Medium)', res.rows);
    expect(res.rows).toHaveLength(10);
    expect(res.rows.map((r) => r.leaks)).toEqual(new Array(10).fill(0));
    expect(res.lives).toBe(150);
  });
});
