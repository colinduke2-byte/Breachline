/**
 * P5-56: live tower XP in the sim. XP earned this match counts toward the `upgradeTower` gate at
 * once, `towerUpgradeUnlocked` fires once per crossed tier, and the counters live in the
 * snapshot. Gates are read from the data, so the tests survive retuning.
 */
import { describe, expect, it } from 'vitest';
import { standardContent } from '@data/standard';
import { buildMatchContent, worldConfigFor, type MatchConfig } from '@game/matchContent';
import { createWorld, type Unlocks, type World } from '@sim/world';
import { nextXpGate, towerXpFrom } from '@sim/towerXp';
import type { SimEventMap } from '@sim/events';

const content = buildMatchContent(standardContent, { finalRound: 6 });
// cash is not what these tests are about
for (const d of content.difficulties) d.startCash = 100_000;
const cfg: MatchConfig = { mapId: 'dustfall-mine', difficultyId: 'medium', mode: 'standard' };
const SPOT = { x: 1000, y: 265 };
const PULSE = 'pulse-turret';
const pulseDef = content.towers.find((t) => t.id === PULSE)!;
const T3 = pulseDef.paths[0].tiers[2]!;
const T4 = pulseDef.paths[0].tiers[3]!;

/** Fast rates: every pop is worth `T3.xpRequired / 20` XP, so T3 opens after ~20 pops. */
const fast = { perPop: T3.xpRequired / 20, perCash: 0, maxPerMatch: 1_000_000 };

function makeWorld(unlocks: Partial<Unlocks>, seed = 5): World {
  return createWorld(
    worldConfigFor(content, cfg, {
      unlocks: { unlockAll: false, playerLevel: 10, towerXp: {}, ...unlocks },
    }),
    seed,
  );
}

function exec(w: World, cmd: Parameters<World['enqueue']>[0]): boolean {
  const seq = w.enqueue(cmd);
  let ok = false;
  const off = w.events.on('commandResult', (e) => {
    if (e.seq === seq) ok = e.ok;
  });
  w.tick();
  off();
  return ok;
}

function playRound(w: World): void {
  w.enqueue({ type: 'startRound' });
  w.tick();
  let guard = 0;
  while (w.state.phase === 'round' && guard++ < 60 * 300) w.tick();
}

type Unlock = SimEventMap['towerUpgradeUnlocked'];
const collect = (w: World): Unlock[] => {
  const out: Unlock[] = [];
  w.events.on('towerUpgradeUnlocked', (e) => out.push({ ...e }));
  return out;
};

/** A Pulse at T2/0. */
function pulseAtT2(w: World): number {
  const id = w.state.nextTowerId;
  expect(exec(w, { type: 'placeTower', towerType: PULSE, ...SPOT })).toBe(true);
  expect(exec(w, { type: 'upgradeTower', towerId: id, path: 0 })).toBe(true);
  expect(exec(w, { type: 'upgradeTower', towerId: id, path: 0 })).toBe(true);
  return id;
}

describe('P5-56 towerXp helpers', () => {
  it('towerXpFrom floors and caps; nextXpGate finds the next gate above', () => {
    const r = { perPop: 0.2, perCash: 0.1, maxPerMatch: 50 };
    expect(towerXpFrom(14, 0, r)).toBe(2);
    expect(towerXpFrom(10, 15, r)).toBe(3);
    expect(towerXpFrom(1e6, 0, r)).toBe(50);
    expect(nextXpGate(pulseDef, 0)).toBe(
      Math.min(T3.xpRequired, pulseDef.paths[1].tiers[2]!.xpRequired),
    );
    expect(nextXpGate(pulseDef, 1e9)).toBe(Infinity);
  });
});

describe('P5-56 live tower XP', () => {
  it('pops earn XP live: T3 is locked, then unlocks mid-match with one event per tier', () => {
    const w = makeWorld({ xpRates: fast });
    const events = collect(w);
    const id = w.state.nextTowerId;
    expect(exec(w, { type: 'placeTower', towerType: PULSE, ...SPOT })).toBe(true);
    expect(w.check({ type: 'upgradeTower', towerId: id, path: 0 }).ok).toBe(true); // T1: no gate
    expect(w.towerXp(PULSE)).toBe(0);
    let guard = 0;
    while (w.towerXp(PULSE) < T3.xpRequired && guard++ < 5) playRound(w);
    expect(w.towerXp(PULSE)).toBeGreaterThanOrEqual(T3.xpRequired);
    expect(w.towerXpEarned(PULSE)).toBe(w.towerXp(PULSE));
    expect(w.state.towerXpPops[PULSE]).toBe(w.getTower(id)!.state.pops);
    const t3s = events.filter((e) => e.tier === 3);
    const pulsePaths = [0, 1, 2].slice(0, w.content.towers.get(PULSE)!.def.paths.length);
    expect(t3s.map((e) => e.path).sort()).toEqual(pulsePaths); // P6-11: Pulse has path C;
    expect(t3s.find((e) => e.path === 0)).toMatchObject({
      towerType: PULSE,
      name: T3.name,
      xpRequired: T3.xpRequired,
    });
    // never twice for the same tier
    const keys = events.map((e) => `${e.towerType}:${e.path}:${e.tier}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('the upgradeTower gate uses live XP (rejected before, accepted after)', () => {
    const w = makeWorld({ xpRates: fast });
    const id = pulseAtT2(w);
    expect(w.check({ type: 'upgradeTower', towerId: id, path: 0 })).toMatchObject({
      ok: false,
      reason: 'upgradeLocked',
    });
    let guard = 0;
    while (w.towerXp(PULSE) < T3.xpRequired && guard++ < 5) playRound(w);
    expect(exec(w, { type: 'upgradeTower', towerId: id, path: 0 })).toBe(true);
    expect(w.getTower(id)!.state.tiers[0]).toBe(3);
  });

  it('start XP counts: tiers already open at match start fire no event', () => {
    const w = makeWorld({ xpRates: fast, towerXp: { [PULSE]: T3.xpRequired } });
    const events = collect(w);
    const id = pulseAtT2(w);
    expect(w.check({ type: 'upgradeTower', towerId: id, path: 0 }).ok).toBe(true);
    playRound(w);
    expect(events.filter((e) => e.tier === 3)).toEqual([]);
  });

  it('"Unlock all": XP is still earned, no events fire', () => {
    const w = makeWorld({ unlockAll: true, xpRates: fast });
    const events = collect(w);
    pulseAtT2(w);
    playRound(w);
    playRound(w);
    expect(w.towerXpEarned(PULSE)).toBeGreaterThan(T3.xpRequired);
    expect(events).toEqual([]);
  });

  it('without xpRates nothing is earned (gates use the start XP only, as before P5-56)', () => {
    const w = makeWorld({});
    const id = pulseAtT2(w);
    playRound(w);
    expect(w.state.towerXpPops[PULSE]).toBeGreaterThan(0);
    expect(w.towerXpEarned(PULSE)).toBe(0);
    expect(w.check({ type: 'upgradeTower', towerId: id, path: 0 }).ok).toBe(false);
  });

  it('a sold tower keeps its XP; heroes earn none', () => {
    const w = makeWorld({ xpRates: fast });
    const id = pulseAtT2(w);
    playRound(w);
    const earned = w.towerXpEarned(PULSE);
    expect(earned).toBeGreaterThan(0);
    expect(exec(w, { type: 'sellTower', towerId: id })).toBe(true);
    expect(w.towerXpEarned(PULSE)).toBe(earned);
    for (const k of Object.keys(w.state.towerXpPops))
      expect(content.heroes.some((h) => h.id === k)).toBe(false);
  });

  it('economy payouts earn XP for the economy tower (Ore Extractor)', () => {
    const w = makeWorld({ xpRates: { perPop: 0, perCash: 1, maxPerMatch: 1_000_000 } });
    const id = w.state.nextTowerId;
    expect(exec(w, { type: 'placeTower', towerType: 'ore-extractor', x: 300, y: 495 })).toBe(true);
    let paid = 0;
    w.events.on('towerCash', (e) => {
      if (e.towerId === id && e.amount > 0) paid += e.amount;
    });
    for (let i = 0; i < 3; i++) {
      playRound(w);
      exec(w, { type: 'collectTower', towerId: id }); // pickups pay through `grantCash`
    }
    expect(paid).toBeGreaterThan(0);
    expect(w.state.towerXpCash['ore-extractor']).toBe(paid);
    expect(w.towerXpEarned('ore-extractor')).toBe(paid);
  });

  it('snapshot/restore keeps live XP and does not replay unlock events', () => {
    const a = makeWorld({ xpRates: fast });
    pulseAtT2(a);
    playRound(a);
    const snap = JSON.parse(JSON.stringify(a.snapshot())) as ReturnType<World['snapshot']>;
    const b = makeWorld({ xpRates: fast });
    b.restore(snap);
    expect(b.towerXp(PULSE)).toBe(a.towerXp(PULSE));
    const ea = collect(a);
    const eb = collect(b);
    playRound(a);
    playRound(b);
    expect(eb).toEqual(ea);
    expect(JSON.stringify(b.snapshot())).toBe(JSON.stringify(a.snapshot()));
  });

  it('a pre-P5-56 snapshot (no counters) restores: pops are seeded from the standing towers', () => {
    const a = makeWorld({ xpRates: fast });
    const id = pulseAtT2(a);
    playRound(a);
    const snap = JSON.parse(JSON.stringify(a.snapshot())) as ReturnType<World['snapshot']>;
    const st = snap.state as Partial<typeof snap.state>;
    delete st.towerXpPops;
    delete st.towerXpCash;
    const b = makeWorld({ xpRates: fast });
    b.restore(snap);
    expect(b.state.towerXpPops[PULSE]).toBe(a.getTower(id)!.state.pops);
    expect(b.state.towerXpCash).toEqual({});
  });

  it('is deterministic (identical event stream and snapshot across runs)', () => {
    const runOnce = (): string => {
      const w = makeWorld({ xpRates: fast });
      const ev = collect(w);
      pulseAtT2(w);
      for (let i = 0; i < 3; i++) playRound(w);
      return JSON.stringify([ev, w.snapshot()]);
    };
    expect(runOnce()).toBe(runOnce());
  });

  it('the T4 gate is crossed later than T3 with real rates (both tiers announced in order)', () => {
    const w = makeWorld({ xpRates: { ...fast, perPop: T4.xpRequired / 40 } });
    const events = collect(w);
    pulseAtT2(w);
    for (let i = 0; i < 4 && w.towerXp(PULSE) < T4.xpRequired; i++) playRound(w);
    const tiers = events.filter((e) => e.path === 0).map((e) => e.tier);
    expect(tiers).toEqual([3, 4]);
  });
});
