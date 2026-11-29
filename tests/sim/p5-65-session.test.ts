/**
 * P5-65: MatchSession feeds the extras (stats, seen units, boss kills, play time) and applies the
 * daily crate's XP boost token. Real worlds on Dustfall Mine, a 3-round game.
 */
import { describe, expect, it } from 'vitest';
import { standardContent } from '@data/standard';
import { buildMatchContent, worldConfigFor, type MatchConfig } from '@game/matchContent';
import { createWorld, type World } from '@sim/world';
import {
  MatchSession,
  defaultProfile,
  loadExtras,
  saveExtras,
  emptyExtras,
  worldInputsFor,
  type ExtrasStorage,
  type MatchSave,
  type MetaHost,
  type MetaWorldInputs,
  type Profile,
} from '@meta/index';

const content = buildMatchContent(standardContent, { finalRound: 3 });
const SPOTS = [
  { x: 1000, y: 265 },
  { x: 300, y: 495 },
  { x: 1000, y: 705 },
];

class FakeHost implements MetaHost {
  profile: Profile = defaultProfile();
  commit(p: Profile): void {
    this.profile = p;
  }
  saveMatch(_s: MatchSave): void {}
  clearMatch(): void {}
  now(): number {
    return 100;
  }
}

const mem = (): ExtrasStorage & { data: Record<string, string> } => {
  const data: Record<string, string> = {};
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v) };
};

const cfg: MatchConfig = { mapId: 'dustfall-mine', difficultyId: 'medium', mode: 'standard' };

function setup(storage: ExtrasStorage | null, config: MatchConfig = cfg, c = content) {
  const host = new FakeHost();
  const inputs: MetaWorldInputs = worldInputsFor(host.profile, c, config.mode, {
    unlockAll: false,
  });
  const world: World = createWorld(worldConfigFor(c, config, inputs), 77);
  const session = new MatchSession(host, { config, inputs, extrasStorage: storage });
  session.attach(world);
  return { host, world, session };
}

function playRound(w: World): void {
  w.enqueue({ type: 'startRound' });
  w.tick();
  let guard = 0;
  while (w.state.phase === 'round' && guard++ < 60 * 300) w.tick();
}

function placePulses(w: World): void {
  for (const s of SPOTS) w.enqueue({ type: 'placeTower', towerType: 'pulse-turret', ...s });
  w.tick();
}

describe('stats from a finished match', () => {
  it('a win records pops, placements, result, units seen and play time', () => {
    const st = mem();
    const { world, session } = setup(st);
    placePulses(world);
    for (let r = 0; r < 3 && !world.isOver; r++) playRound(world);
    expect(session.summary?.result).toBe('won');
    const ex = loadExtras(st);
    expect(ex.stats.results['dustfall-mine/medium']).toEqual({ won: 1, lost: 0, bestRound: 3 });
    expect(ex.stats.popsByTower['pulse-turret']).toBeGreaterThan(0);
    expect(ex.stats.placedByTower['pulse-turret']).toBe(3);
    expect(ex.seenUnits).toContain('spark');
    expect(ex.stats.playSeconds).toBeGreaterThan(30);
    expect(ex.stats.playSeconds).toBeCloseTo(world.state.tick / 60, 5);
  });

  it('play time is not counted twice across a round-end flush and the award', () => {
    const st = mem();
    const { world } = setup(st);
    placePulses(world);
    for (let r = 0; r < 3 && !world.isOver; r++) playRound(world);
    expect(loadExtras(st).stats.playSeconds).toBeCloseTo(world.state.tick / 60, 5);
  });

  it('a loss counts a loss, not a win', () => {
    const st = mem();
    const lossy = { ...cfg, difficultyId: 'hard' };
    const { world, session } = setup(
      st,
      lossy,
      buildMatchContent(standardContent, { finalRound: 40 }),
    );
    // no towers: every unit leaks until the game is lost
    let guard = 0;
    while (!session.summary && guard++ < 45) playRound(world);
    expect(session.summary?.result).toBe('lost');
    const rec = loadExtras(st).stats.results['dustfall-mine/hard'];
    expect(rec).toMatchObject({ won: 0, lost: 1 });
  });

  it('abandon keeps pops and time but adds no result', () => {
    const st = mem();
    const { world, session } = setup(st);
    placePulses(world);
    playRound(world);
    session.abandon();
    const ex = loadExtras(st);
    expect(ex.stats.results).toEqual({});
    expect(ex.stats.popsByTower['pulse-turret']).toBeGreaterThan(0);
    expect(ex.stats.playSeconds).toBeGreaterThan(0);
  });

  it('sandbox matches record play time only', () => {
    const st = mem();
    const { world } = setup(st, { ...cfg, mode: 'sandbox' });
    placePulses(world);
    playRound(world);
    const ex = loadExtras(st);
    expect(ex.stats.popsByTower).toEqual({});
    expect(ex.stats.placedByTower).toEqual({});
  });

  it('extrasStorage null records nothing and does not throw', () => {
    const { world, session } = setup(null);
    placePulses(world);
    for (let r = 0; r < 3 && !world.isOver; r++) playRound(world);
    expect(session.summary?.awarded).toBe(true);
  });
});

describe('boss kills', () => {
  it('counts a destroyed boss once, and not a leaked one', () => {
    const st = mem();
    const { world, session } = setup(st);
    const w = world as unknown as { events: World['events'] };
    // the session listens to unitSpawned / unitRemoved: feed it the real events through the bus
    const spawned = w.events.push('unitSpawned');
    spawned.unitId = 9001;
    spawned.unitType = 'titan';
    spawned.lane = 'ground-0';
    spawned.modifiers = 0;
    spawned.parentId = -1;
    const gone = w.events.push('unitRemoved');
    gone.unitId = 9001;
    gone.reason = 'destroyed';
    const leaked = w.events.push('unitSpawned');
    leaked.unitId = 9002;
    leaked.unitType = 'titan';
    leaked.lane = 'ground-0';
    leaked.modifiers = 0;
    leaked.parentId = -1;
    const left = w.events.push('unitRemoved');
    left.unitId = 9002;
    left.reason = 'leaked';
    const plain = w.events.push('unitSpawned');
    plain.unitId = 9003;
    plain.unitType = 'spark';
    plain.lane = 'ground-0';
    plain.modifiers = 0;
    plain.parentId = -1;
    const plainGone = w.events.push('unitRemoved');
    plainGone.unitId = 9003;
    plainGone.reason = 'destroyed';
    w.events.flush();
    session.abandon(); // flushes the extras
    const ex = loadExtras(st);
    expect(ex.stats.bossKills).toBe(1);
    expect(ex.seenUnits).toEqual(expect.arrayContaining(['titan', 'spark']));
  });
});

describe('daily XP boost token', () => {
  it('multiplies the match XP once per awarded match and is used up', () => {
    const plain = mem();
    const a = setup(plain);
    placePulses(a.world);
    for (let r = 0; r < 3 && !a.world.isOver; r++) playRound(a.world);
    const base = a.session.summary!.xp.gained;

    const boosted = mem();
    saveExtras(
      { ...emptyExtras(), daily: { lastClaim: '2026-11-01', streak: 1, boostMatches: 2 } },
      boosted,
    );
    const b = setup(boosted);
    placePulses(b.world);
    for (let r = 0; r < 3 && !b.world.isOver; r++) playRound(b.world);
    const gained = b.session.summary!.xp.gained;
    expect(gained).toBe(Math.round(base * 1.5));
    expect(b.host.profile.xp).toBe(gained);
    expect(loadExtras(boosted).daily.boostMatches).toBe(1);
  });

  it('a sandbox match neither earns nor uses the boost', () => {
    const st = mem();
    saveExtras(
      { ...emptyExtras(), daily: { lastClaim: '2026-11-01', streak: 1, boostMatches: 1 } },
      st,
    );
    const { world } = setup(st, { ...cfg, mode: 'sandbox' });
    placePulses(world);
    playRound(world);
    expect(loadExtras(st).daily.boostMatches).toBe(1);
  });
});
