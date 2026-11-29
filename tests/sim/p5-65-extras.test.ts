import { describe, expect, it } from 'vitest';
import {
  EXTRAS_KEY,
  emptyExtras,
  favouriteHero,
  favouriteTower,
  loadExtras,
  markSeen,
  migrateExtras,
  recordMatchStats,
  saveExtras,
  statKey,
  updateExtras,
  type ExtrasStorage,
  type MatchStatsInput,
} from '../../src/meta/extras';

const mem = (): ExtrasStorage & { data: Record<string, string> } => {
  const data: Record<string, string> = {};
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => void (data[k] = v),
  };
};

const base: MatchStatsInput = {
  mapId: 'dustfall-mine',
  difficultyId: 'medium',
  mode: 'standard',
  heroId: 'vega',
  result: 'won',
  round: 40,
  towerPops: { 'pulse-turret': 500, 'rail-sniper': 120 },
  placed: { 'pulse-turret': 4, 'rail-sniper': 1 },
  bossKills: 2,
  seconds: 600,
  countHero: true,
};

describe('recordMatchStats', () => {
  it('folds a win into pops, results, hero, play time and boss kills', () => {
    const ex = recordMatchStats(emptyExtras(), base);
    expect(ex.stats.popsByTower['pulse-turret']).toBe(500);
    expect(ex.stats.placedByTower['pulse-turret']).toBe(4);
    expect(ex.stats.results[statKey('dustfall-mine', 'medium')]).toEqual({
      won: 1,
      lost: 0,
      bestRound: 40,
    });
    expect(ex.stats.heroMatches).toEqual({ vega: 1 });
    expect(ex.stats.playSeconds).toBe(600);
    expect(ex.stats.bossKills).toBe(2);
  });

  it('accumulates, keeps the best round, and counts a loss', () => {
    let ex = recordMatchStats(emptyExtras(), base);
    ex = recordMatchStats(ex, { ...base, result: 'lost', round: 25, countHero: true });
    ex = recordMatchStats(ex, {
      ...base,
      difficultyId: 'hard',
      result: 'lost',
      round: 12,
      towerPops: {},
    });
    expect(ex.stats.results['dustfall-mine/medium']).toEqual({ won: 1, lost: 1, bestRound: 40 });
    expect(ex.stats.results['dustfall-mine/hard']).toEqual({ won: 0, lost: 1, bestRound: 12 });
    expect(ex.stats.popsByTower['pulse-turret']).toBe(1000);
    expect(ex.stats.heroMatches.vega).toBe(3);
  });

  it('a mid-match flush (result null) adds time and kills but no result', () => {
    const ex = recordMatchStats(emptyExtras(), {
      ...base,
      result: null,
      towerPops: {},
      countHero: false,
    });
    expect(ex.stats.results).toEqual({});
    expect(ex.stats.playSeconds).toBe(600);
    expect(ex.stats.heroMatches).toEqual({});
  });

  it('freeplayEnd raises only the best round', () => {
    let ex = recordMatchStats(emptyExtras(), base);
    ex = recordMatchStats(ex, {
      ...base,
      result: 'freeplayEnd',
      round: 55,
      towerPops: {},
      countHero: false,
    });
    expect(ex.stats.results['dustfall-mine/medium']).toEqual({ won: 1, lost: 0, bestRound: 55 });
  });

  it('sandbox matches count for play time only', () => {
    const ex = recordMatchStats(emptyExtras(), { ...base, mode: 'sandbox' });
    expect(ex.stats.playSeconds).toBe(600);
    expect(ex.stats.popsByTower).toEqual({});
    expect(ex.stats.results).toEqual({});
    expect(ex.stats.bossKills).toBe(0);
    expect(ex.stats.heroMatches).toEqual({});
  });

  it('favourites: the tower with most pops, the hero with most matches', () => {
    const ex = recordMatchStats(emptyExtras(), base);
    expect(favouriteTower(ex.stats)).toBe('pulse-turret');
    expect(favouriteHero(ex.stats)).toBe('vega');
    expect(favouriteTower(emptyExtras().stats)).toBeNull();
    expect(favouriteHero(emptyExtras().stats)).toBeNull();
    const placedOnly = recordMatchStats(emptyExtras(), {
      ...base,
      towerPops: {},
      placed: { 'arc-coil': 3 },
    });
    expect(favouriteTower(placedOnly.stats)).toBe('arc-coil');
  });
});

describe('markSeen', () => {
  it('adds new ids once and returns the same object when nothing is new', () => {
    const a = markSeen(emptyExtras(), ['spark', 'drone', 'spark']);
    expect(a.seenUnits).toEqual(['spark', 'drone']);
    expect(markSeen(a, ['drone'])).toBe(a);
    expect(markSeen(a, new Set(['titan'])).seenUnits).toEqual(['spark', 'drone', 'titan']);
  });
});

describe('storage and migration', () => {
  it('round-trips through storage', () => {
    const s = mem();
    const ex = markSeen(recordMatchStats(emptyExtras(), base), ['spark']);
    expect(saveExtras(ex, s)).toBe(true);
    expect(loadExtras(s)).toEqual(ex);
    expect(s.data[EXTRAS_KEY]).toBeTruthy();
  });

  it('updateExtras loads, changes and saves', () => {
    const s = mem();
    updateExtras((e) => markSeen(e, ['spark']), s);
    updateExtras((e) => markSeen(e, ['drone']), s);
    expect(loadExtras(s).seenUnits).toEqual(['spark', 'drone']);
  });

  it('missing, garbage, wrong-version and absent storage all give an empty record', () => {
    expect(loadExtras(mem())).toEqual(emptyExtras());
    const s = mem();
    s.data[EXTRAS_KEY] = '{not json';
    expect(loadExtras(s)).toEqual(emptyExtras());
    expect(migrateExtras(null)).toEqual(emptyExtras());
    expect(migrateExtras({ version: 99, stats: { bossKills: 5 } })).toEqual(emptyExtras());
    expect(migrateExtras({ stats: { bossKills: 5 } })).toEqual(emptyExtras()); // no version
    expect(loadExtras(null)).toEqual(emptyExtras());
    expect(saveExtras(emptyExtras(), null)).toBe(false);
  });

  it('reads leniently: bad numbers become 0, unknown keys are dropped', () => {
    const ex = migrateExtras({
      version: 1,
      junk: true,
      stats: {
        popsByTower: { pulse: 12.9, bad: -4, worse: 'x' },
        results: { 'a/b': { won: 2, lost: 'x', bestRound: -1 }, 'c/d': 5 },
        playSeconds: -5,
        bossKills: 3.7,
      },
      seenUnits: ['spark', 7, 'spark'],
      daily: { lastClaim: 4, streak: -2, boostMatches: 2 },
    });
    expect(ex.stats.popsByTower).toEqual({ pulse: 12 });
    expect(ex.stats.results).toEqual({ 'a/b': { won: 2, lost: 0, bestRound: 0 } });
    expect(ex.stats.playSeconds).toBe(0);
    expect(ex.stats.bossKills).toBe(3);
    expect(ex.seenUnits).toEqual(['spark']);
    expect(ex.daily).toEqual({ lastClaim: '', streak: 0, boostMatches: 2 });
    expect('junk' in ex).toBe(false);
  });

  it('a write failure is reported, not thrown', () => {
    const bad: ExtrasStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(saveExtras(emptyExtras(), bad)).toBe(false);
  });
});
