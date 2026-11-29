/**
 * P6-60 guardrail: no single T5 tower solos Hard r70+. Every 3-path tower, in each of its six T5
 * builds (5-2-0, 5-0-2, 2-5-0, 0-5-2, 2-0-5, 0-2-5), is placed alone on the Dustfall Mine spot
 * that sees the most lane, with infinite cash, and fires every ready ability (as the balance bots
 * do). Played from Hard round 70 on, it must lose by round 74: rounds 70 (Hive Queen + two
 * Dreadnoughts) and 74 (a Dreadnought) end every lone build, and the strongest area T5s (Tesla
 * Dome, Cathedral of Light, Blackout Field) were trimmed in P6-60 because a lone one held r71-73.
 * The full balance (bots, both loadouts, 7 maps) is docs/balance/p6-final.md.
 */
import { describe, expect, it } from 'vitest';
import { pathShape } from '@data/patch';
import { standardContent } from '@data/standard';
import { loadContent } from '@data/validate';
import type { Command } from '@sim/commands';
import { internals } from '@sim/testing';
import { createWorld, type World } from '@sim/world';
import { placeAt } from './combat-helpers';
import { exec } from './helpers';
import { candidateSpots, copyJson } from './standard-harness';

const MAP = 'dustfall-mine';
const FROM = 70;
const LOSE_BY = 74;
const BUILDS: [number, number, number][] = [
  [5, 2, 0],
  [5, 0, 2],
  [2, 5, 0],
  [0, 5, 2],
  [2, 0, 5],
  [0, 2, 5],
];

/** Fire every ready ability; point abilities aim at the unit furthest along its lane. */
function useAbilities(w: World): void {
  const u = w.units;
  if (u.count === 0) return;
  for (const t of w.towerList()) {
    const ab = t.loadout.abilities;
    for (let i = 0; i < ab.length; i++) {
      if ((t.state.abilityCooldowns[i] ?? 0) > 0) continue;
      let cmd: Command = { type: 'useAbility', towerId: t.state.id, abilityId: ab[i]!.id };
      let res = w.check(cmd);
      if (!res.ok && res.reason === 'targetRequired') {
        let far = -1;
        let at = -1;
        for (let k = 0; k < u.count; k++)
          if (u.alive[k] && u.distance[k]! > far) {
            far = u.distance[k]!;
            at = k;
          }
        if (at < 0) continue;
        cmd = { ...cmd, x: u.x[at]!, y: u.y[at]! };
        res = w.check(cmd);
      }
      if (res.ok) w.enqueue(cmd);
    }
  }
}

/** Plays a lone tower from round FROM; returns the last round played and whether it lost. */
function lone(id: string, tiers: [number, number, number]): { last: number; lost: boolean } {
  const content = loadContent(copyJson(standardContent), { partial: true });
  const w = createWorld(
    { content, mapId: MAP, difficultyId: 'hard', rules: { infiniteCash: true } },
    2026,
  );
  const def = content.towers.find((t) => t.id === id)!;
  const map = content.maps.find((m) => m.id === MAP)!;
  const samples: { x: number; y: number }[] = [];
  for (const lane of map.lanes)
    for (let i = 0; i + 1 < lane.points.length; i++) {
      const [ax, ay] = lane.points[i]!;
      const [bx, by] = lane.points[i + 1]!;
      const n = Math.max(1, Math.floor(Math.hypot(bx - ax, by - ay) / 10));
      for (let k = 0; k < n; k++)
        samples.push({ x: ax + ((bx - ax) * k) / n, y: ay + ((by - ay) * k) / n });
    }
  const reach = Math.min(def.base.range, 600);
  const spot = candidateSpots()
    .filter((p) => w.check({ type: 'placeTower', towerType: id, x: p.x, y: p.y }).ok)
    .map((p) => ({
      ...p,
      c: samples.filter((s) => Math.hypot(s.x - p.x, s.y - p.y) <= reach).length,
    }))
    .sort((a, b) => b.c - a.c)[0]!;
  const tid = placeAt(w, id, spot.x, spot.y);
  // largest path first, so the crosspath rule never blocks the build
  const order = [0, 1, 2].sort((a, b) => tiers[b]! - tiers[a]! || a - b) as (0 | 1 | 2)[];
  for (const path of order)
    for (let i = 0; i < tiers[path]!; i++)
      expect(exec(w, { type: 'upgradeTower', towerId: tid, path }).ok).toBe(true);
  internals(w).state.round = FROM - 1;
  let last = FROM - 1;
  for (let r = FROM; r <= 80 && w.state.phase !== 'lost'; r++) {
    w.enqueue({ type: 'startRound' });
    w.tick();
    let guard = 0;
    while (w.state.phase === 'round' && guard++ < 60 * 400) {
      if (guard % 30 === 0) useAbilities(w);
      w.tick();
    }
    last = r;
  }
  return { last, lost: w.state.phase === 'lost' };
}

const TOWERS = standardContent.towers!.filter((t) => pathShape(t).length === 3).map((t) => t.id);

describe('P6-60: no lone T5 tower solos Hard r70+', () => {
  it('covers every 3-path tower', () => {
    expect(TOWERS.length).toBeGreaterThanOrEqual(12);
  });

  it.each(TOWERS)('every T5 build of a lone %s loses by r74', { timeout: 600_000 }, (id) => {
    for (const tiers of BUILDS) {
      const res = lone(id, tiers);
      expect(res.lost, `${id} ${tiers.join('-')} survived to r${res.last}`).toBe(true);
      expect(res.last, `${id} ${tiers.join('-')}`).toBeLessThanOrEqual(LOSE_BY);
    }
  });
});
