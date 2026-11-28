/**
 * G2b F1: PLAN §1.3 "rounds 1-14 beatable by any single tower type", as a headless rule.
 * Orchestrator definition: on Easy and Medium every tower that costs <= starting cash must clear
 * rounds 1-14 alone with a reasonable bot (buy it, then spend all cash on more copies of it and
 * its tier 1-2 upgrades). Drone Bay (850), Laser Lance (750), Ore Extractor (1000) and Hard are
 * exempt. Dustfall Mine only; Rimeholm needs a two-lane bot.
 */
import { describe, expect, it } from 'vitest';
import { loadContent } from '@data/validate';
import { standardContent } from '@data/standard';
import type { Command } from '@sim/commands';
import { priceOf } from '@sim/economy';
import { createWorld, type World } from '@sim/world';
import { copyJson, playRounds, candidateSpots } from './standard-harness';

const TOWERS = [
  'pulse-turret',
  'scatter-node',
  'rail-sniper',
  'missile-battery',
  'cryo-emitter',
  'arc-coil',
] as const;
const DIFFS = ['easy', 'medium'] as const;
const ROUNDS = 14;

const content = loadContent(copyJson(standardContent), { partial: true });
const dustfall = content.maps.find((m) => m.id === 'dustfall-mine')!;
const lane = dustfall.lanes.find((l) => l.kind === 'ground')!;

/** Sampled path points (10 px apart) used to rank build spots by covered path length. */
const samples: { x: number; y: number }[] = [];
for (let i = 0; i + 1 < lane.points.length; i++) {
  const [ax, ay] = lane.points[i]!;
  const [bx, by] = lane.points[i + 1]!;
  const n = Math.max(1, Math.floor(Math.hypot(bx - ax, by - ay) / 10));
  for (let k = 0; k < n; k++)
    samples.push({ x: ax + ((bx - ax) * k) / n, y: ay + ((by - ay) * k) / n });
}

function coverage(x: number, y: number, range: number): number {
  let c = 0;
  for (const s of samples) if (Math.hypot(s.x - x, s.y - y) <= range) c++;
  return c;
}

interface BotResult {
  tower: string;
  difficulty: string;
  lost: boolean;
  lives: number;
  startLives: number;
  rounds: number;
  towers: number;
}

function runBot(towerType: string, difficultyId: string): BotResult {
  const w: World = createWorld({ content, mapId: 'dustfall-mine', difficultyId }, 2026);
  const def = content.towers.find((t) => t.id === towerType)!;
  const range = Math.min(def.base.range, 400);
  const spots = candidateSpots()
    .map((p) => ({ ...p, c: coverage(p.x, p.y, range) }))
    .sort((a, b) => b.c - a.c);
  const startLives = w.state.lives;
  const taken: { x: number; y: number }[] = [];
  const tierPlan: [0 | 1, number][] = [
    [0, 0],
    [0, 1],
    [1, 0],
    [1, 1],
  ];

  const price = (cost: number): number =>
    priceOf(
      cost,
      content.difficulties.find((d) => d.id === difficultyId)!.priceMultiplier,
      content.rules,
    );

  /** One build phase: copies first until 3, then tier 1-2 upgrades, then more copies. */
  const before = (world: World): Command[] => {
    const cmds: Command[] = [];
    let cash = world.state.cash;
    // Planned tiers, so one phase never buys the same tier twice (check() sees current state).
    const planned = new Map<number, [number, number]>();
    for (const t of world.towerList())
      if (t.state.type === towerType)
        planned.set(t.state.id, [t.state.tiers[0] ?? 0, t.state.tiers[1] ?? 0]);
    let copies = planned.size;
    const copyCost = price(def.cost);
    const tryCopy = (): boolean => {
      if (cash < copyCost) return false;
      for (const p of spots) {
        if (taken.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 40)) continue;
        const cmd: Command = { type: 'placeTower', towerType, x: p.x, y: p.y };
        if (!world.check(cmd).ok) continue;
        taken.push({ x: p.x, y: p.y });
        cmds.push(cmd);
        cash -= copyCost;
        copies++;
        return true;
      }
      return false;
    };
    const tryUpgrade = (): boolean => {
      for (const [path, idx] of tierPlan)
        for (const [id, tiers] of planned) {
          if (tiers[path] !== idx) continue;
          const cmd: Command = { type: 'upgradeTower', towerId: id, path };
          // check() validates the path rule against current state, which matches `planned`
          // for towers that did not change this phase.
          if (!world.check(cmd).ok) continue;
          const cost = price(def.paths[path]!.tiers[idx]!.cost);
          if (cost > cash) continue;
          cmds.push(cmd);
          cash -= cost;
          tiers[path] = idx + 1;
          return true;
        }
      return false;
    };
    for (let guard = 0; guard < 40; guard++) {
      const acted = copies < 3 ? tryCopy() : tryUpgrade() || tryCopy();
      if (!acted) break;
    }
    return cmds;
  };

  const res = playRounds(w, ROUNDS, (world) => before(world));
  return {
    tower: towerType,
    difficulty: difficultyId,
    lost: res.lost,
    lives: res.lives,
    startLives,
    rounds: res.rows.length,
    towers: w.towerList().length,
  };
}

describe('G2b F1: every tower costing <= start cash clears rounds 1-14 alone (Dustfall)', () => {
  const results: BotResult[] = [];
  for (const d of DIFFS)
    for (const t of TOWERS)
      it(`${t} on ${d}`, () => {
        const r = runBot(t, d);
        results.push(r);
        console.info(
          `single-tower ${d} ${t}: lives ${r.lives}/${r.startLives} rounds ${r.rounds} towers ${r.towers}`,
        );
        expect(r.lost).toBe(false);
        expect(r.rounds).toBe(ROUNDS);
        // Margin: not a photo finish; at least 40% of the starting lives are left.
        expect(r.lives).toBeGreaterThanOrEqual(r.startLives * 0.4);
      });

  it('is deterministic', () => {
    expect(runBot('missile-battery', 'medium')).toEqual(runBot('missile-battery', 'medium'));
  });
});
