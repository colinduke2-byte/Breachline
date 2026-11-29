import { describe, expect, it } from 'vitest';
import { standardContent } from '../../src/data/standard';
import { MIN_TOUCH_TARGET } from '../../src/game/layout';
import { STATS_UI } from '../../src/game/ui/stats/config';
import {
  dailyView,
  fmtInt,
  fmtPlayTime,
  lifetimeRows,
  resultsGrid,
  towerPopRows,
  type StatsContent,
} from '../../src/game/ui/stats/view';
import { emptyExtras, recordMatchStats, type Extras } from '../../src/meta/extras';
import { defaultProfile } from '../../src/meta/profile';

const content: StatsContent = {
  towers: standardContent.towers ?? [],
  heroes: standardContent.heroes ?? [],
  maps: standardContent.maps ?? [],
  difficulties: standardContent.difficulties ?? [],
};

const played: Extras = [
  { mapId: 'dustfall-mine', difficultyId: 'medium', result: 'won' as const, round: 40, pops: 900 },
  { mapId: 'dustfall-mine', difficultyId: 'medium', result: 'lost' as const, round: 22, pops: 300 },
  { mapId: 'verdant-hollow', difficultyId: 'hard', result: 'lost' as const, round: 31, pops: 100 },
].reduce(
  (ex, m) =>
    recordMatchStats(ex, {
      mapId: m.mapId,
      difficultyId: m.difficultyId,
      mode: 'standard',
      heroId: 'juno',
      result: m.result,
      round: m.round,
      towerPops: { 'pulse-turret': m.pops, 'rail-sniper': m.pops / 2 },
      placed: { 'pulse-turret': 3 },
      bossKills: 1,
      seconds: 1500,
      countHero: true,
    }),
  emptyExtras(),
);

describe('formatting', () => {
  it('fmtInt and fmtPlayTime', () => {
    expect(fmtInt(1234567)).toBe('1,234,567');
    expect(fmtPlayTime(0)).toBe('0s');
    expect(fmtPlayTime(59.9)).toBe('59s');
    expect(fmtPlayTime(600)).toBe('10m');
    expect(fmtPlayTime(3600 * 3 + 300)).toBe('3h 05m');
  });
});

describe('lifetimeRows', () => {
  it('shows pops, matches, W/L, best round, play time, boss kills and the favourites', () => {
    const profile = defaultProfile(0);
    profile.stats = {
      ...profile.stats,
      pops: 12345,
      matches: 9,
      wins: 5,
      losses: 4,
      bestRound: 61,
    };
    const rows = Object.fromEntries(lifetimeRows(profile, played, content));
    expect(rows['Swarm popped']).toBe('12,345');
    expect(rows['Matches']).toBe('9');
    expect(rows['Won / lost']).toBe('5 / 4');
    expect(rows['Best round']).toBe('61');
    expect(rows['Play time']).toBe('1h 15m');
    expect(rows['Boss kills']).toBe('3');
    expect(rows['Favourite tower']).toBe('Pulse Turret');
    expect(rows['Favourite hero']).toBe('Juno');
  });

  it('a fresh profile shows dashes for favourites and zeros', () => {
    const rows = Object.fromEntries(lifetimeRows(defaultProfile(0), emptyExtras(), content));
    expect(rows['Favourite tower']).toBe('-');
    expect(rows['Favourite hero']).toBe('-');
    expect(rows['Boss kills']).toBe('0');
  });
});

describe('towerPopRows', () => {
  it('sorts by pops, scales the bars to the top row, skips towers with none', () => {
    const rows = towerPopRows(played, content.towers);
    expect(rows.map((r) => r.id)).toEqual(['pulse-turret', 'rail-sniper']);
    expect(rows[0]!.frac).toBe(1);
    expect(rows[1]!.frac).toBeCloseTo(0.5, 5);
    expect(rows[0]!.iconKey).toBe('tower-pulse');
  });
  it('respects the limit and an empty record', () => {
    expect(towerPopRows(played, content.towers, 1)).toHaveLength(1);
    expect(towerPopRows(emptyExtras(), content.towers)).toEqual([]);
  });
});

describe('resultsGrid', () => {
  it('has a row per map and shows W/L and best round per difficulty', () => {
    const g = resultsGrid(played, content);
    expect(g.rows.map((r) => r.mapId)).toEqual(content.maps.map((m) => m.id));
    const dust = g.rows.find((r) => r.mapId === 'dustfall-mine')!;
    const medium = dust.cells[g.columns.findIndex((c) => c.id === 'medium')]!;
    expect(medium).toMatchObject({ text: '1W 1L', bestRound: 40, played: true });
    const easy = dust.cells[g.columns.findIndex((c) => c.id === 'easy')]!;
    expect(easy).toMatchObject({ text: '-', played: false });
    const hollow = g.rows.find((r) => r.mapId === 'verdant-hollow')!;
    expect(hollow.cells[g.columns.findIndex((c) => c.id === 'hard')]!.text).toBe('0W 1L');
  });

  it('shows the first three difficulties always, extra ones only once played', () => {
    const g = resultsGrid(emptyExtras(), content);
    expect(g.columns.map((c) => c.id)).toEqual(content.difficulties.slice(0, 3).map((d) => d.id));
    const extra = content.difficulties[3];
    if (!extra) return;
    const ex = recordMatchStats(emptyExtras(), {
      mapId: content.maps[0]!.id,
      difficultyId: extra.id,
      mode: 'standard',
      result: 'won',
      round: 10,
      towerPops: {},
      placed: {},
      bossKills: 0,
      seconds: 1,
      countHero: false,
    });
    expect(resultsGrid(ex, content).columns.map((c) => c.id)).toContain(extra.id);
  });
});

describe('dailyView', () => {
  const NOW = Date.UTC(2026, 10, 10, 8);
  it('offers the crate when unclaimed and shows the streak day it will be', () => {
    const v = dailyView(emptyExtras(), NOW);
    expect(v.claimable).toBe(true);
    expect(v.text).toContain('day 1 of 14');
    const three = dailyView(
      { daily: { lastClaim: '2026-11-09', streak: 2, boostMatches: 0 } },
      NOW,
    );
    expect(three.text).toContain('streak bonus');
  });
  it('once claimed shows the streak and the boost', () => {
    const v = dailyView({ daily: { lastClaim: '2026-11-10', streak: 4, boostMatches: 2 } }, NOW);
    expect(v.claimable).toBe(false);
    expect(v.text).toContain('4 days');
    expect(v.boost).toContain('+50%');
    expect(v.boost).toContain('2 matches');
  });
});

describe('layout', () => {
  it('every button is at least a touch target and the panels fit 1600x900', () => {
    for (const b of [STATS_UI.back, STATS_UI.crateBtn]) {
      expect(b.w).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
      expect(b.h).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
      expect(b.x + b.w).toBeLessThanOrEqual(1600);
      expect(b.y + b.h).toBeLessThanOrEqual(900);
    }
    expect(STATS_UI.left.x + STATS_UI.left.w).toBeLessThanOrEqual(STATS_UI.mid.x);
    expect(STATS_UI.mid.x + STATS_UI.mid.w).toBeLessThanOrEqual(STATS_UI.right.x);
    expect(STATS_UI.right.x + STATS_UI.right.w).toBeLessThanOrEqual(1600);
  });
});
