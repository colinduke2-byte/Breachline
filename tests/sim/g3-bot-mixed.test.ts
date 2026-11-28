/**
 * P3-00 / G2b delta N1: a mixed-tower bot plays Dustfall Mine on Medium, rounds 1-40, with camo
 * detection (Sniper A2, Arc B1) prioritised by round 22. Acceptance: no single round costs more
 * than 30 lives and the bot survives round 40. The bot is deliberately plain (fixed buy order,
 * then cheapest-upgrade / more-copies fallback); it is a regression guard on round difficulty,
 * not a balance result.
 */
import { describe, expect, it } from 'vitest';
import { loadContent } from '@data/validate';
import { standardContent } from '@data/standard';
import type { Command } from '@sim/commands';
import { priceOf } from '@sim/economy';
import { createWorld, type World } from '@sim/world';
import { copyJson, playRounds, candidateSpots, type RoundRow } from './standard-harness';

const DIFFICULTY = 'medium';
const ROUNDS = 40;
/** Acceptance: most lives any single round may cost. */
const MAX_LIVES_LOST_PER_ROUND = 30;
/** Detection must be bought by this round (it is the start of the camo rounds). */
const DETECTION_BY_ROUND = 22;

const content = loadContent(copyJson(standardContent), { partial: true });
const dustfall = content.maps.find((m) => m.id === 'dustfall-mine')!;
const lane = dustfall.lanes.find((l) => l.kind === 'ground')!;
const price = (cost: number): number =>
  priceOf(
    cost,
    content.difficulties.find((d) => d.id === DIFFICULTY)!.priceMultiplier,
    content.rules,
  );

const samples: { x: number; y: number }[] = [];
for (let i = 0; i + 1 < lane.points.length; i++) {
  const [ax, ay] = lane.points[i]!;
  const [bx, by] = lane.points[i + 1]!;
  const n = Math.max(1, Math.floor(Math.hypot(bx - ax, by - ay) / 10));
  for (let k = 0; k < n; k++)
    samples.push({ x: ax + ((bx - ax) * k) / n, y: ay + ((by - ay) * k) / n });
}
const coverage = (x: number, y: number, range: number): number =>
  samples.reduce((c, s) => c + (Math.hypot(s.x - x, s.y - y) <= range ? 1 : 0), 0);

type Step = { buy: string; tag: string } | { up: string; nth: number; path: 0 | 1; tag: string };

/** Fixed buy order. `nth` = which copy of that tower type (0-based, in purchase order). */
const PLAN: Step[] = [
  { buy: 'pulse-turret', tag: 'pulse0' },
  { buy: 'pulse-turret', tag: 'pulse1' },
  { buy: 'rail-sniper', tag: 'sniper0' },
  { up: 'pulse-turret', nth: 0, path: 0, tag: 'p0 overclock' },
  { up: 'pulse-turret', nth: 1, path: 0, tag: 'p1 overclock' },
  { buy: 'pulse-turret', tag: 'pulse2' },
  { up: 'pulse-turret', nth: 0, path: 0, tag: 'p0 twin barrels' },
  { up: 'pulse-turret', nth: 1, path: 0, tag: 'p1 twin barrels' },
  { up: 'rail-sniper', nth: 0, path: 0, tag: 'sniper Full Metal' },
  { up: 'rail-sniper', nth: 0, path: 0, tag: 'sniper Thermal Scope (detection)' },
  { buy: 'missile-battery', tag: 'missile0' },
  { buy: 'arc-coil', tag: 'arc0' },
  { up: 'arc-coil', nth: 0, path: 1, tag: 'arc Signal Scanner (detection)' },
  { buy: 'cryo-emitter', tag: 'cryo0' },
  { up: 'missile-battery', nth: 0, path: 0, tag: 'missile bigger warheads' },
  { up: 'missile-battery', nth: 0, path: 0, tag: 'missile cluster' },
  { up: 'cryo-emitter', nth: 0, path: 0, tag: 'cryo longer freeze' },
  { up: 'arc-coil', nth: 0, path: 0, tag: 'arc longer chains' },
  { up: 'rail-sniper', nth: 0, path: 1, tag: 'sniper quick bolt' },
  { up: 'arc-coil', nth: 0, path: 1, tag: 'arc ionize' },
  { buy: 'arc-coil', tag: 'arc1' },
  { up: 'arc-coil', nth: 1, path: 1, tag: 'arc1 Signal Scanner' },
];
/** After the plan: rotate through these when buying more copies. */
const COPY_ORDER = ['missile-battery', 'pulse-turret', 'arc-coil', 'cryo-emitter', 'rail-sniper'];

interface BotResult {
  rows: RoundRow[];
  worstRound: { round: number; lost: number };
  lives: number;
  startLives: number;
  lost: boolean;
  detectionRound: number;
  towers: number;
  hash: string;
}

function runBot(): BotResult {
  const w: World = createWorld({ content, mapId: 'dustfall-mine', difficultyId: DIFFICULTY }, 2026);
  const startLives = w.state.lives;
  const taken: { x: number; y: number }[] = [];
  const ranked = new Map<string, { x: number; y: number }[]>();
  const spotsFor = (type: string): { x: number; y: number }[] => {
    let s = ranked.get(type);
    if (!s) {
      const range = Math.min(content.towers.find((t) => t.id === type)!.base.range, 400);
      s = candidateSpots()
        .map((p) => ({ ...p, c: coverage(p.x, p.y, range) }))
        .sort((a, b) => b.c - a.c);
      ranked.set(type, s);
    }
    return s;
  };
  let planIdx = 0;
  let copyIdx = 0;
  let detectionRound = 0;
  const detectionTags = new Set([
    'sniper Thermal Scope (detection)',
    'arc Signal Scanner (detection)',
  ]);
  const detectionDone = new Set<string>();

  const before = (world: World, round: number): Command[] => {
    const cmds: Command[] = [];
    let cash = world.state.cash;
    const planned = new Map<number, { type: string; tiers: [number, number] }>();
    for (const t of world.towerList())
      planned.set(t.state.id, {
        type: t.state.type,
        tiers: [t.state.tiers[0] ?? 0, t.state.tiers[1] ?? 0],
      });
    const byType = (type: string): number[] =>
      [...planned].filter(([, v]) => v.type === type).map(([id]) => id);

    const tryBuy = (type: string): boolean => {
      const cost = price(content.towers.find((t) => t.id === type)!.cost);
      if (cash < cost) return false;
      for (const p of spotsFor(type)) {
        if (taken.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 40)) continue;
        const cmd: Command = { type: 'placeTower', towerType: type, x: p.x, y: p.y };
        if (!world.check(cmd).ok) continue;
        taken.push({ x: p.x, y: p.y });
        cmds.push(cmd);
        cash -= cost;
        // Reserve a pseudo id so later steps in this phase can find the new tower.
        planned.set(-cmds.length, { type, tiers: [0, 0] });
        return true;
      }
      return false;
    };
    const tryUp = (id: number, path: 0 | 1): boolean => {
      const rec = planned.get(id)!;
      if (id < 0) return false; // placed this phase; upgrade next phase
      const def = content.towers.find((t) => t.id === rec.type)!;
      const tier = def.paths[path]!.tiers[rec.tiers[path]];
      if (!tier) return false;
      const cmd: Command = { type: 'upgradeTower', towerId: id, path };
      if (!world.check(cmd).ok) return false;
      const cost = price(tier.cost);
      if (cost > cash) return false;
      cmds.push(cmd);
      cash -= cost;
      rec.tiers[path] += 1;
      return true;
    };

    for (let guard = 0; guard < 60; guard++) {
      const step = PLAN[planIdx];
      if (step) {
        let ok: boolean;
        if ('buy' in step) ok = tryBuy(step.buy);
        else {
          const id = byType(step.up)[step.nth];
          ok = id !== undefined && tryUp(id, step.path);
          // Waiting on a tower bought this phase: stop here and retry next phase.
          if (id === undefined || id < 0) break;
        }
        if (!ok) break; // save up for the planned step
        if (detectionTags.has(step.tag)) {
          detectionDone.add(step.tag);
          if (detectionDone.size === detectionTags.size) detectionRound = round;
        }
        planIdx++;
        continue;
      }
      // Fallback: cheapest affordable upgrade anywhere, else another copy.
      let best: { id: number; path: 0 | 1; cost: number } | undefined;
      for (const [id, rec] of planned) {
        if (id < 0) continue;
        const def = content.towers.find((t) => t.id === rec.type)!;
        for (const path of [0, 1] as const) {
          const tier = def.paths[path]!.tiers[rec.tiers[path]];
          if (!tier) continue;
          const cost = price(tier.cost);
          if (cost > cash) continue;
          if (!world.check({ type: 'upgradeTower', towerId: id, path }).ok) continue;
          if (!best || cost < best.cost) best = { id, path, cost };
        }
      }
      if (best && tryUp(best.id, best.path)) continue;
      let bought = false;
      for (let i = 0; i < COPY_ORDER.length && !bought; i++) {
        const type = COPY_ORDER[(copyIdx + i) % COPY_ORDER.length]!;
        if (tryBuy(type)) {
          copyIdx += i + 1;
          bought = true;
        }
      }
      if (!bought) break;
    }
    return cmds;
  };

  const res = playRounds(w, ROUNDS, before);
  let worst = { round: 0, lost: 0 };
  let prev = startLives;
  for (const row of res.rows) {
    const lost = prev - row.lives;
    if (lost > worst.lost) worst = { round: row.round, lost };
    prev = row.lives;
  }
  return {
    rows: res.rows,
    worstRound: worst,
    lives: res.lives,
    startLives,
    lost: res.lost,
    detectionRound,
    towers: w.towerList().length,
    hash: res.hash,
  };
}

describe('P3-00 N1: mixed-tower bot, Dustfall Medium rounds 1-40', () => {
  const result = runBot();

  it('prints the per-round table', () => {
    const lines = result.rows.map(
      (r, i) =>
        `r${r.round}: lives ${r.lives} (-${(i === 0 ? result.startLives : result.rows[i - 1]!.lives) - r.lives}) cash ${r.cash}`,
    );
    console.info(
      `mixed bot: final lives ${result.lives}/${result.startLives}, detection by r${result.detectionRound}, ${result.towers} towers, worst round r${result.worstRound.round} -${result.worstRound.lost}\n${lines.join('\n')}`,
    );
    expect(result.rows.length).toBeGreaterThan(0);
  });

  it(`buys both camo detectors by round ${DETECTION_BY_ROUND}`, () => {
    expect(result.detectionRound).toBeGreaterThan(0);
    expect(result.detectionRound).toBeLessThanOrEqual(DETECTION_BY_ROUND);
  });

  it('survives round 40', () => {
    expect(result.lost).toBe(false);
    expect(result.rows).toHaveLength(ROUNDS);
  });

  it(`loses at most ${MAX_LIVES_LOST_PER_ROUND} lives in any single round`, () => {
    expect(result.worstRound.lost).toBeLessThanOrEqual(MAX_LIVES_LOST_PER_ROUND);
  });

  it('is deterministic', () => {
    expect(runBot().hash).toBe(result.hash);
  });
});
