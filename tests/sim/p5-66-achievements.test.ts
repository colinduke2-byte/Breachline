/**
 * P5-66: achievements tracker. Pure evaluation of every condition kind, the extras migration (v1 ->
 * v2), unlock bookkeeping (date + shards) and MatchSession integration on a real 3-round match.
 */
import { describe, expect, it } from 'vitest';
import { achievements } from '@data/progression';
import { standardContent } from '@data/standard';
import { buildMatchContent, worldConfigFor, type MatchConfig } from '@game/matchContent';
import {
  achievementProgress,
  applyUnlocks,
  evaluateAchievements,
  unlockAfterClaim,
  type AchievementMatch,
} from '@meta/achievements';
import {
  EXTRAS_KEY,
  emptyExtras,
  loadExtras,
  migrateExtras,
  recordMatchStats,
  saveExtras,
} from '@meta/extras';
import {
  MatchSession,
  defaultProfile,
  worldInputsFor,
  type ExtrasStorage,
  type MatchSave,
  type MetaHost,
  type MetaWorldInputs,
  type Profile,
} from '@meta/index';
import { createWorld } from '@sim/world';
import { matchEndRows } from '@game/ui/matchEnd/model';

const def = (id: string) => achievements.find((a) => a.id === id)!;
const win = (over: Partial<AchievementMatch> = {}): AchievementMatch => ({
  mapId: 'dustfall-mine',
  difficultyId: 'medium',
  mode: 'standard',
  result: 'won',
  towersUsed: ['pulse-turret'],
  ...over,
});
const ids = (l: readonly { id: string }[]) => l.map((d) => d.id);

describe('evaluateAchievements', () => {
  it('mapWin: only a Standard win on that map', () => {
    const ex = emptyExtras();
    expect(ids(evaluateAchievements(ex, win({ mapId: 'cinder-rift' }), {}))).toEqual([
      'rift-walker',
    ]);
    expect(
      ids(evaluateAchievements(ex, win({ mapId: 'orbit-nine', difficultyId: 'hard' }), {})),
    ).toEqual(['orbital-defender']);
    expect(evaluateAchievements(ex, win({ mapId: 'cinder-rift', result: 'lost' }), {})).toEqual([]);
    expect(evaluateAchievements(ex, win({ mapId: 'cinder-rift', mode: 'sandbox' }), {})).toEqual(
      [],
    );
    expect(evaluateAchievements(ex, null, {})).toEqual([]);
  });

  it('popUnit: reads the lifetime per-unit pops at the threshold', () => {
    let ex = emptyExtras();
    ex = { ...ex, stats: { ...ex.stats, popsByUnit: { phantom: 999, aegis: 500 } } };
    expect(ids(evaluateAchievements(ex, null, {}))).toEqual(['shield-breaker']);
    ex = { ...ex, stats: { ...ex.stats, popsByUnit: { phantom: 1000 } } };
    expect(ids(evaluateAchievements(ex, null, {}))).toEqual(['ghost-hunter']);
    expect(
      achievementProgress(def('ghost-hunter'), {
        ...ex,
        stats: { ...ex.stats, popsByUnit: { phantom: 640 } },
      }),
    ).toEqual({ current: 640, target: 1000 });
  });

  it('towerOnlyWin: only the listed tower types on that difficulty, at least one tower', () => {
    const ex = emptyExtras();
    const only = win({ difficultyId: 'easy', towersUsed: ['gravity-well'] });
    expect(ids(evaluateAchievements(ex, only, {}))).toEqual(['event-horizon']);
    expect(
      evaluateAchievements(ex, { ...only, towersUsed: ['gravity-well', 'pulse-turret'] }, {}),
    ).toEqual([]);
    expect(evaluateAchievements(ex, { ...only, difficultyId: 'medium' }, {})).toEqual([]);
    expect(evaluateAchievements(ex, { ...only, towersUsed: [] }, {})).toEqual([]);
  });

  it('challengeWin: that challenge, won', () => {
    const ex = emptyExtras();
    const m = win({ mode: 'challenge', challengeId: 'boss-rush' });
    expect(ids(evaluateAchievements(ex, m, {}))).toEqual(['rush-hour']);
    expect(evaluateAchievements(ex, { ...m, result: 'lost' }, {})).toEqual([]);
    expect(ids(evaluateAchievements(ex, { ...m, challengeId: 'firewall' }, {}))).toEqual([
      'fireproof',
    ]);
  });

  it('dailyStreak: the crate streak reaches the day count', () => {
    const ex = emptyExtras();
    expect(evaluateAchievements({ ...ex, daily: { ...ex.daily, streak: 6 } }, null, {})).toEqual(
      [],
    );
    expect(
      ids(evaluateAchievements({ ...ex, daily: { ...ex.daily, streak: 7 } }, null, {})),
    ).toEqual(['daily-habit']);
  });

  it('already unlocked ones are skipped (record or set)', () => {
    const ex = emptyExtras();
    const m = win({ mapId: 'cinder-rift' });
    expect(evaluateAchievements(ex, m, { 'rift-walker': '2026-11-29' })).toEqual([]);
    expect(evaluateAchievements(ex, m, new Set(['rift-walker']))).toEqual([]);
  });
});

describe('unlock bookkeeping', () => {
  it('applyUnlocks stores the date and pays the shards once', () => {
    const ex = emptyExtras();
    const p = defaultProfile(0);
    const r = applyUnlocks(p, ex, [def('rift-walker'), def('ghost-hunter')], '2026-11-29', 5);
    expect(r.extras.achievements).toEqual({
      'rift-walker': '2026-11-29',
      'ghost-hunter': '2026-11-29',
    });
    expect(r.profile.shards).toBe(p.shards + 40 + 60);
    expect(applyUnlocks(p, ex, [], 'x', 5)).toEqual({ profile: p, extras: ex });
  });

  it('a crate claim that reaches a 7-day streak unlocks Daily Habit', () => {
    const ex = { ...emptyExtras(), daily: { lastClaim: '2026-11-29', streak: 7, boostMatches: 0 } };
    const r = unlockAfterClaim(defaultProfile(0), ex, '2026-11-29', 9);
    expect(ids(r.unlocked)).toEqual(['daily-habit']);
    expect(r.extras.achievements['daily-habit']).toBe('2026-11-29');
    expect(r.profile.shards).toBe(defaultProfile(0).shards + 120);
    expect(ids(unlockAfterClaim(r.profile, r.extras, '2026-11-30', 10).unlocked)).toEqual([]);
  });
});

describe('extras v2 migration', () => {
  it('a v1 record gains empty popsByUnit and achievements, keeping the rest', () => {
    const ex = migrateExtras({
      version: 1,
      stats: { popsByTower: { pulse: 12 }, bossKills: 2 },
      seenUnits: ['spark'],
      daily: { lastClaim: '2026-11-01', streak: 3, boostMatches: 1 },
    });
    expect(ex.version).toBe(2);
    expect(ex.stats.popsByUnit).toEqual({});
    expect(ex.achievements).toEqual({});
    expect(ex.stats.popsByTower).toEqual({ pulse: 12 });
    expect(ex.daily.streak).toBe(3);
  });

  it('reads garbage leniently and round-trips', () => {
    const ex = migrateExtras({
      version: 2,
      stats: { popsByUnit: { phantom: 7.8, bad: -1 } },
      achievements: { a: '2026-11-29', b: 5 },
    });
    expect(ex.stats.popsByUnit).toEqual({ phantom: 7 });
    expect(ex.achievements).toEqual({ a: '2026-11-29' });
    const data: Record<string, string> = {};
    const st: ExtrasStorage = {
      getItem: (k) => data[k] ?? null,
      setItem: (k, v) => void (data[k] = v),
    };
    saveExtras(ex, st);
    expect(loadExtras(st)).toEqual(ex);
    expect(data[EXTRAS_KEY]).toBeDefined();
  });

  it('recordMatchStats adds unit pops (not for sandbox)', () => {
    const base = {
      mapId: 'm',
      difficultyId: 'd',
      result: null,
      round: 1,
      towerPops: {},
      placed: {},
      bossKills: 0,
      seconds: 1,
      countHero: false,
      unitPops: { phantom: 3 },
    } as const;
    expect(recordMatchStats(emptyExtras(), { ...base, mode: 'standard' }).stats.popsByUnit).toEqual(
      { phantom: 3 },
    );
    expect(recordMatchStats(emptyExtras(), { ...base, mode: 'sandbox' }).stats.popsByUnit).toEqual(
      {},
    );
  });
});

// -- MatchSession integration ---------------------------------------------------------------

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
    return Date.UTC(2026, 10, 29);
  }
}
const mem = (): ExtrasStorage & { data: Record<string, string> } => {
  const data: Record<string, string> = {};
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v) };
};
const cfg: MatchConfig = { mapId: 'dustfall-mine', difficultyId: 'medium', mode: 'standard' };

function playMatch(storage: ExtrasStorage | null, host = new FakeHost()) {
  const inputs: MetaWorldInputs = worldInputsFor(host.profile, content, cfg.mode, {
    unlockAll: false,
  });
  const world = createWorld(worldConfigFor(content, cfg, inputs), 77);
  const session = new MatchSession(host, { config: cfg, inputs, extrasStorage: storage });
  session.attach(world);
  for (const s of SPOTS) world.enqueue({ type: 'placeTower', towerType: 'pulse-turret', ...s });
  world.tick();
  for (let r = 0; r < 3 && !world.isOver; r++) {
    world.enqueue({ type: 'startRound' });
    world.tick();
    let guard = 0;
    while (world.state.phase === 'round' && guard++ < 60 * 300) world.tick();
  }
  return { host, session };
}

describe('MatchSession awards achievements', () => {
  it('counts unit pops and unlocks a met achievement with its shards, date and match-end line', () => {
    const st = mem();
    saveExtras(
      { ...emptyExtras(), daily: { lastClaim: '2026-11-28', streak: 7, boostMatches: 0 } },
      st,
    );
    const host = new FakeHost();
    const before = host.profile.shards;
    const { session } = playMatch(st, host);
    expect(session.summary?.result).toBe('won');
    const ex = loadExtras(st);
    expect(Object.values(ex.stats.popsByUnit).reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
    expect(ex.achievements).toEqual({ 'daily-habit': '2026-11-29' });
    const got = (session.summary as { achievements?: { id: string }[] }).achievements;
    expect(ids(got ?? [])).toEqual(['daily-habit']);
    expect(host.profile.shards).toBeGreaterThanOrEqual(before + 120);
    expect(matchEndRows(session.summary!).achievements).toEqual([
      'Achievement unlocked: Daily Habit',
    ]);
  });

  it('unlocks only once, and with extras disabled nothing is read or written', () => {
    const st = mem();
    saveExtras(
      { ...emptyExtras(), daily: { lastClaim: '2026-11-28', streak: 7, boostMatches: 0 } },
      st,
    );
    playMatch(st);
    const second = playMatch(st);
    expect((second.session.summary as { achievements?: unknown[] }).achievements).toBeUndefined();
    const off = playMatch(null);
    expect((off.session.summary as { achievements?: unknown[] }).achievements).toBeUndefined();
  });
});
