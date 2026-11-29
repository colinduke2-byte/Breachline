import { describe, expect, it } from 'vitest';
import { crateHeading, crateLines } from '../../src/game/ui/daily/lines';
import type { CrateReward } from '../../src/meta/dailyReward';

const base: CrateReward = {
  day: '2026-11-10',
  streak: 1,
  cycleDay: 1,
  baseShards: 40,
  bonusShards: 0,
  shards: 40,
  drop: null,
  dropFull: false,
  xpBoostMatches: 0,
  streakBonus: false,
};
const name = (id: string): string => `Drop ${id}`;

describe('crate lines', () => {
  it('a plain crate is one shard line', () => {
    expect(crateLines(base, name)).toEqual([{ text: '+40 Shards', tone: 'plain' }]);
  });
  it('streak bonus, drop and boost each add a highlighted line', () => {
    const r = {
      ...base,
      streak: 14,
      shards: 340,
      bonusShards: 300,
      streakBonus: true,
      drop: 'emp-burst',
      xpBoostMatches: 3,
    };
    const lines = crateLines(r, name);
    expect(lines.map((l) => l.text)).toEqual([
      '+340 Shards',
      'Streak bonus: 300 extra Shards',
      '+1 Drop emp-burst',
      'XP boost: +50% for 3 matches',
    ]);
    expect(lines.slice(1).every((l) => l.tone === 'good')).toBe(true);
  });
  it('a full inventory says the drop was skipped', () => {
    const l = crateLines({ ...base, drop: 'spike-strip', dropFull: true }, name)[1]!;
    expect(l.tone).toBe('warn');
    expect(l.text).toContain('skipped');
  });
  it('heading shows the streak from day 2', () => {
    expect(crateHeading(base)).toBe('Daily crate');
    expect(crateHeading({ ...base, streak: 5 })).toBe('Daily crate: 5-day streak');
  });
});
