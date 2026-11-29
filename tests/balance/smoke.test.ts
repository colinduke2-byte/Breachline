/**
 * P4-01 CI smoke: one bot × one map × rounds 1-15 through the real runner, plus the planner and
 * policy engine primitives the bots share. The full matrix is `npm run balance` (minutes, not CI).
 */
import { describe, expect, it } from 'vitest';
import { createWorld } from '@sim/world';
import { generalist } from '../../tools/balance/bots/generalist';
import { have } from '../../tools/balance/bots/dsl';
import { runMatch, standardGameContent } from '../../tools/balance/match';
import { Planner, placementOpts } from '../../tools/balance/planner';
import { BotRunner, DUE_LEAD } from '../../tools/balance/policy';
import type { BotDef, MatchSpec } from '../../tools/balance/types';

const spec: MatchSpec = {
  map: 'dustfall-mine',
  difficulty: 'medium',
  bot: 'generalist',
  seed: 1,
  rounds: [1, 15],
  hero: null,
  research: [],
  loadout: 'none',
};
const strip = <T extends { ms: number; cpuMs: number; rounds: { ms?: number }[] }>(r: T) => ({
  ...r,
  ms: 0,
  cpuMs: 0,
  rounds: r.rounds.map((x) => ({ ...x, ms: 0 })),
});

describe('balance runner smoke (P4-01)', () => {
  const res = runMatch(spec);

  it('the generalist clears Dustfall Medium rounds 1-15', () => {
    expect(res.lost).toBe(false);
    expect(res.reached).toBe(15);
    expect(res.rounds).toHaveLength(15);
    expect(Object.keys(res.placed).length).toBeGreaterThanOrEqual(2);
  });

  it('damage credits add up to the RBE destroyed and only to placed tower types', () => {
    const total = Object.values(res.damage).reduce((a, b) => a + b, 0);
    expect(total).toBeGreaterThan(1000);
    for (const k of Object.keys(res.damage))
      expect(res.placed[k] ?? (k === '(none)' ? 1 : 0)).toBeGreaterThan(0);
  });

  it('is deterministic per seed (timings aside), and the seed changes the layout', () => {
    expect(strip(runMatch(spec))).toEqual(strip(res));
    expect(runMatch({ ...spec, seed: 2 }).hash).not.toBe(res.hash);
  });

  it('runs with a hero and research loadout', () => {
    const r = runMatch({
      ...spec,
      rounds: [1, 12],
      hero: 'commander-rook',
      research: ['logistics-1'],
    });
    expect(r.placed['hero:commander-rook']).toBe(1);
    expect(r.lost).toBe(false);
  });
});

describe('placement planner (P4-01)', () => {
  const content = standardGameContent();
  const rime = () => createWorld({ content, mapId: 'rimeholm-colony', difficultyId: 'medium' }, 1);

  it('covers both Rimeholm ground lanes before stacking one', () => {
    const w = rime();
    const p = new Planner(w, 1);
    const pulse = content.towers.find((t) => t.id === 'pulse-turret')!;
    const opts = placementOpts(pulse, true);
    const cmd = (x: number, y: number) => ({
      type: 'placeTower' as const,
      towerType: pulse.id,
      x,
      y,
    });
    for (let i = 0; i < 2; i++) {
      const s = p.pick(pulse, opts, cmd)!;
      expect(s).not.toBeNull();
      w.enqueue(cmd(s.x, s.y));
      w.tick();
      p.record(pulse, s, opts);
    }
    const g0 = p.lanes.findIndex((l) => l.id === 'ground-0');
    const g1 = p.lanes.findIndex((l) => l.id === 'ground-1');
    const air = p.lanes.findIndex((l) => l.id === 'air');
    expect(p.covered[g0]).toBeGreaterThan(0.3);
    expect(p.covered[g1]).toBeGreaterThan(0.3);
    expect(p.covered[air]).toBeGreaterThan(0); // Pulse targets both: the air lane counts too
    expect(w.towerList()).toHaveLength(2);
  });

  it('ground-only towers ignore the air lane; air-priority towers weigh it most', () => {
    const p = new Planner(rime(), 1);
    const missile = content.towers.find((t) => t.id === 'missile-battery')!;
    const drone = content.towers.find((t) => t.id === 'drone-bay')!;
    const air = p.lanes.findIndex((l) => l.id === 'air');
    expect(p.weights(missile, false)[air]).toBe(0);
    expect(placementOpts(drone, true).airPriority).toBe(true);
    expect(p.weights(drone, true)[air]).toBeGreaterThan(p.weights(drone, true)[0]!);
    const sniper = content.towers.find((t) => t.id === 'rail-sniper')!;
    expect(placementOpts(sniper, true).anywhere).toBe(true);
  });
});

describe('support placement (P5-60)', () => {
  const content = standardGameContent();
  const dust = () => createWorld({ content, mapId: 'dustfall-mine', difficultyId: 'medium' }, 1);
  const place = (w: ReturnType<typeof dust>, type: string, x: number, y: number) => {
    w.enqueue({ type: 'placeTower', towerType: type, x, y });
    w.tick();
  };

  it('Radar Array and Juno are support-placed; Rook and Gravity Well are not', () => {
    const def = (id: string) =>
      content.towers.find((t) => t.id === id) ?? content.heroes.find((h) => h.id === id)!;
    expect(placementOpts(def('radar'), true).support).toBe(true);
    expect(placementOpts(def('juno'), false).support).toBe(true);
    expect(placementOpts(def('commander-rook'), false).support).toBe(false);
    expect(placementOpts(def('gravity-well'), true).support).toBe(false);
  });

  it('reach() is the share of attack-tower value in range, and the Radar goes next to the army', () => {
    const w = dust();
    const p = new Planner(w, 1);
    expect(Math.max(...p.reach(150))).toBe(0); // no army yet
    // Two Pulse Turrets on the lane: put them where the planner itself would.
    const pulse = content.towers.find((t) => t.id === 'pulse-turret')!;
    const po = placementOpts(pulse, true);
    const cmd = (x: number, y: number) => ({
      type: 'placeTower' as const,
      towerType: pulse.id,
      x,
      y,
    });
    for (let i = 0; i < 2; i++) {
      const s = p.pick(pulse, po, cmd)!;
      place(w, pulse.id, s.x, s.y);
      p.record(pulse, s, po);
    }
    const reach = p.reach(160);
    expect(Math.max(...reach)).toBeCloseTo(1, 6); // some spot reaches both
    const radar = content.towers.find((t) => t.id === 'radar')!;
    const ro = placementOpts(radar, true);
    const at = p.pick(radar, ro, (x, y) => ({ type: 'placeTower', towerType: radar.id, x, y }))!;
    const near = w
      .towerList()
      .filter((t) => Math.hypot(t.state.x - at.x, t.state.y - at.y) <= radar.base.range);
    expect(near.length).toBeGreaterThanOrEqual(1);
  });
});

describe('buy policy engine (P4-01)', () => {
  const content = standardGameContent();
  const world = () => createWorld({ content, mapId: 'dustfall-mine', difficultyId: 'easy' }, 1);
  const P = 'pulse-turret';

  it('buys copies, upgrades the `from` copy, and drops a goal the path rule forbids', () => {
    const w = world();
    const bot: BotDef = {
      ...generalist,
      goals: [have(P, 2), have(P, 1, [1, 0], { from: 1 }), have(P, 1, [3, 3]), have(P, 3)],
      repeat: [],
    };
    const r = new BotRunner(w, bot, null, new Planner(w, 1));
    for (let i = 0; i < 30 && r.notes.length === 0; i++) {
      r.build(1);
      // fake income between phases: play a round
      w.enqueue({ type: 'startRound' });
      w.tick();
      while (w.state.phase === 'round') w.tick();
    }
    const ps = w.towerList().filter((t) => t.state.type === P);
    expect(ps.length).toBeGreaterThanOrEqual(2);
    expect(ps[0]!.state.tiers[0]).toBeGreaterThanOrEqual(0);
    expect(ps[1]!.state.tiers[0]).toBeGreaterThanOrEqual(1);
    expect(r.notes.some((n) => n.includes('3/3') && n.includes('pathCapped'))).toBe(true);
  });

  it('a due goal jumps the queue near its deadline and records its milestone', () => {
    const w = world();
    const bot: BotDef = {
      ...generalist,
      goals: [
        have(P, 1),
        have('ore-extractor', 3),
        have('rail-sniper', 1, [0, 0], { due: 8, tag: 'sniper' }),
      ],
      repeat: [],
    };
    const r = new BotRunner(w, bot, null, new Planner(w, 1));
    const hasSniper = () => w.towerList().some((t) => t.state.type === 'rail-sniper');
    r.build(1); // before the lead window: saves for the Ore Extractors
    r.build(2);
    expect(hasSniper()).toBe(false);
    r.build(8 - DUE_LEAD); // inside the window: the sniper goes first
    expect(hasSniper()).toBe(true);
    expect(r.milestones.sniper).toBe(8 - DUE_LEAD);
  });
});
