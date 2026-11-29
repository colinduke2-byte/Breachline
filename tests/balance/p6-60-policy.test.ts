/**
 * P6-60: the balance bots on 3 paths × 5 tiers. Policy primitives (`minRound` ultimates and their
 * income bank, copies on another path skipped instead of upgraded into a rejection) and the bot
 * roster's coverage: every non-control bot plans a T5, and every tower's path C is in some plan.
 */
import { describe, expect, it } from 'vitest';
import { pathShape } from '@data/patch';
import { createWorld, type World } from '@sim/world';
import { BOTS } from '../../tools/balance/bots';
import { generalist } from '../../tools/balance/bots/generalist';
import { have } from '../../tools/balance/bots/dsl';
import { standardGameContent } from '../../tools/balance/match';
import { Planner } from '../../tools/balance/planner';
import { BotRunner, ULTIMATE_SAVE_SHARE } from '../../tools/balance/policy';
import type { BotDef, Goal } from '../../tools/balance/types';

const content = standardGameContent();
const world = (): World =>
  createWorld({ content, mapId: 'dustfall-mine', difficultyId: 'easy' }, 1);
const P = 'pulse-turret';
const M = 'missile-battery';
const bot = (goals: Goal[], repeat: Goal[] = []): BotDef => ({ ...generalist, goals, repeat });
const of = (w: World, type: string) =>
  w.towerList().filter((t) => !t.state.hero && t.state.type === type);
const give = (w: World, cash: number) => {
  (w.state as { cash: number }).cash = cash;
};

describe('P6-60 buy policy: 3 paths and ultimates', () => {
  it('a copy built on path C is skipped by a 2-2-0 goal: the bot buys a fresh copy', () => {
    const w = world();
    give(w, 20000);
    const r = new BotRunner(
      w,
      bot([have(M, 1, [0, 2, 3]), have(M, 2, [2, 2])]),
      null,
      new Planner(w, 1),
    );
    r.build(1);
    const ms = of(w, M).map((t) => t.state.tiers.join('-'));
    expect(ms).toEqual(['0-2-3', '2-2-0', '2-2-0']);
    expect(r.notes).toEqual([]);
  });

  it('a target that breaks the crosspath rule is dropped, not bought forever', () => {
    const w = world();
    give(w, 20000);
    const r = new BotRunner(w, bot([have(P, 1, [2, 2, 2]), have(P, 1)]), null, new Planner(w, 1));
    r.build(1);
    expect(of(w, P)).toHaveLength(1);
    expect(r.notes.some((n) => n.includes('2/2/2') && n.includes('pathCapped'))).toBe(true);
  });

  it('an ultimate waits for its minRound, then the bot banks part of its income for it', () => {
    const w = world();
    const goals = [have(P, 1, [4, 2, 0]), have(P, 1, [5, 2, 0], { minRound: 5, tag: 't5' })];
    const r = new BotRunner(w, bot(goals, [have(M, 1, [4, 2, 0])]), null, new Planner(w, 1));
    give(w, 20000);
    r.build(1); // before r5: the ultimate is skipped, the repeat block spends
    expect(of(w, P)[0]!.state.tiers).toEqual([4, 2, 0]);
    expect(of(w, M).length).toBeGreaterThanOrEqual(1);
    give(w, 0);
    r.build(2);
    // From r5 on: the T5 is unaffordable, so half of the income is banked and only the rest
    // goes to the repeat block
    const income = 4000;
    give(w, income);
    r.build(5);
    expect(ULTIMATE_SAVE_SHARE).toBe(0.5);
    expect(w.state.cash).toBeGreaterThanOrEqual(income / 2);
    expect(w.state.cash).toBeLessThan(income); // the other half was spent
    expect(of(w, P)[0]!.state.tiers).toEqual([4, 2, 0]);
    expect(r.milestones.t5).toBe(0);
    give(w, 1_000_000);
    r.build(6);
    expect(of(w, P)[0]!.state.tiers).toEqual([5, 2, 0]);
    expect(r.milestones.t5).toBe(6);
  });

  it('nothing is banked after a round that leaked', () => {
    const w = world();
    const goals = [have(P, 1), have(P, 1, [5, 2, 0], { minRound: 1 })];
    const r = new BotRunner(w, bot(goals, [have(P, 1, [1, 0])]), null, new Planner(w, 1));
    r.build(1);
    w.events.push('unitLeaked'); // a leak during the round (listeners run on flush)
    w.events.flush();
    give(w, w.state.cash + 3000);
    r.build(2);
    // the whole purse went to the repeat block (Pulses at $200+), so less than one Pulse is left
    expect(w.state.cash).toBeLessThan(400);
  });
});

describe('P6-60 bot roster on paths v2', () => {
  const goalsOf = (b: BotDef) => [...b.goals, ...b.repeat].filter((g) => g.kind === 'have');

  it('every non-control bot plans a T5 ultimate as a minRound goal', () => {
    for (const b of BOTS) {
      const t5 = goalsOf(b).filter(
        (g) => g.kind === 'have' && (g.tiers ?? []).some((t) => t === 5),
      );
      expect(t5.length, b.id).toBeGreaterThanOrEqual(1);
      for (const g of t5) expect(g.kind === 'have' && g.minRound, b.id).toBeGreaterThan(0);
    }
  });

  it("every 3-path tower's path C is planned by some bot", () => {
    const withC = new Set<string>();
    for (const b of BOTS)
      for (const g of goalsOf(b))
        if (g.kind === 'have' && (g.tiers?.[2] ?? 0) > 0) withC.add(g.tower);
    const threePath = content.towers.filter((t) => pathShape(t).length === 3).map((t) => t.id);
    expect(threePath.length).toBeGreaterThanOrEqual(12);
    expect(threePath.filter((id) => !withC.has(id))).toEqual([]);
  });

  it('includes the path C bots', () => {
    expect(BOTS.map((b) => b.id)).toEqual(expect.arrayContaining(['uplink', 'napalm']));
  });
});
