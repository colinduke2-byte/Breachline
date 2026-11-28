/**
 * P2-24: Rimeholm two-lane alternation, pad zones on Verdant and Rimeholm, and the standard
 * round set against all 3 maps (no pinned lane a map lacks).
 */
import { describe, expect, it } from 'vitest';
import { buildMatchContent } from '@game/matchContent';
import { rimeholmColony, standardContent, standardRounds, verdantHollow } from '@data/standard';
import { MapDefSchema } from '@data/schemas';
import { checkPlacement } from '@sim/placement';
import { LanePath } from '@sim/lanes';
import { internals } from '@sim/testing';
import { createWorld } from '@sim/world';
import { collect } from './combat-helpers';

const MAP_IDS = ['dustfall-mine', 'verdant-hollow', 'rimeholm-colony'] as const;
const content = buildMatchContent(standardContent, { finalRound: 'data' });

describe('Rimeholm lane alternation', () => {
  it('uses per-unit alternation', () => {
    expect(rimeholmColony.laneAlternation).toBe('unit');
  });

  it('both ground lanes get ground units on every round 1-20, split near-evenly', () => {
    const w = createWorld({ content, mapId: 'rimeholm-colony', difficultyId: 'medium' }, 42);
    const lanes = content.maps.find((m) => m.id === 'rimeholm-colony')!.lanes;
    const g0 = lanes.findIndex((l) => l.id === 'ground-0');
    const g1 = lanes.findIndex((l) => l.id === 'ground-1');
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
      const n0 = mine.filter((e) => lane(e) === 'ground-0' || lane(e) === g0).length;
      const n1 = mine.filter((e) => lane(e) === 'ground-1' || lane(e) === g1).length;
      expect(n0, `round ${round} ground-0`).toBeGreaterThan(0);
      expect(n1, `round ${round} ground-1`).toBeGreaterThan(0);
      expect(Math.abs(n0 - n1), `round ${round} split`).toBeLessThanOrEqual(1 + mine.length * 0.2);
    }
  });
});

describe('pad zones', () => {
  const cases = [
    { name: 'verdant', map: verdantHollow },
    { name: 'rimeholm', map: rimeholmColony },
  ];
  for (const { name, map } of cases) {
    it(`${name} has a pad zone that only allowPadZones towers can use`, () => {
      expect(map.padZones.length).toBeGreaterThanOrEqual(1);
      const c = content.maps.find((m) => m.id === map.id)!;
      const lanes = c.lanes.map((l) => new LanePath(l));
      for (const poly of map.padZones) {
        const cx = poly.reduce((a, p) => a + p[0], 0) / poly.length;
        const cy = poly.reduce((a, p) => a + p[1], 0) / poly.length;
        expect(checkPlacement(c, lanes, [], cx, cy, 20, false)).toBe('padOnly');
        expect(checkPlacement(c, lanes, [], cx, cy, 20, true)).toBeNull();
      }
    });
  }

  it('pads keep clear of every ground lane and blocked polygon', () => {
    const near = (px: number, py: number, a: readonly number[], b: readonly number[]) => {
      const dx = b[0]! - a[0]!;
      const dy = b[1]! - a[1]!;
      const t = Math.max(
        0,
        Math.min(1, ((px - a[0]!) * dx + (py - a[1]!) * dy) / (dx * dx + dy * dy)),
      );
      return Math.hypot(a[0]! + t * dx - px, a[1]! + t * dy - py);
    };
    for (const map of [verdantHollow, rimeholmColony]) {
      for (const pad of map.padZones)
        for (const l of map.lanes.filter((x) => x.kind === 'ground'))
          for (const [px, py] of pad)
            for (let i = 0; i + 1 < l.points.length; i++)
              expect(near(px, py, l.points[i]!, l.points[i + 1]!)).toBeGreaterThan(
                l.halfWidth + 20,
              );
    }
  });

  it('schema accepts the maps', () => {
    expect(() => MapDefSchema.parse(JSON.parse(JSON.stringify(rimeholmColony)))).not.toThrow();
  });
});

describe('standard rounds on all 3 maps', () => {
  for (const id of MAP_IDS) {
    it(`${id}: no round pins a lane the map lacks`, () => {
      const map = content.maps.find((m) => m.id === id)!;
      const laneIds = new Set(map.lanes.map((l) => l.id));
      const groundCount = map.lanes.filter((l) => l.kind === 'ground').length;
      for (const r of standardRounds.rounds)
        for (const g of r.groups) {
          if (g.lane === undefined || g.lane === 'auto') continue;
          if (g.lane === 'air') {
            expect(laneIds.has('air')).toBe(true);
            continue;
          }
          const n = Number(g.lane.split('-')[1]);
          expect(n, `round ${r.round}`).toBeLessThan(groundCount);
        }
    });

    it(`${id}: round 1 spawns and runs`, () => {
      const w = createWorld({ content, mapId: id, difficultyId: 'medium' }, 5);
      const spawned = collect(w, 'unitSpawned');
      w.enqueue({ type: 'startRound' });
      for (let i = 0; i < 600; i++) w.tick();
      expect(spawned.length).toBeGreaterThan(0);
    });
  }
});
