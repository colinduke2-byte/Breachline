import { describe, expect, it } from 'vitest';
import { dailyReward, DailyRewardSchema } from '../../src/data/dailyReward';
import { standardContent } from '../../src/data/standard';
import {
  canClaim,
  claimDailyReward,
  cycleDay,
  daysBetween,
  streakIfClaimed,
  utcDay,
  xpBoostMul,
} from '../../src/meta/dailyReward';
import { emptyExtras } from '../../src/meta/extras';
import { defaultProfile } from '../../src/meta/profile';
import { PROGRESSION } from '../../src/meta/progression';

const D0 = Date.UTC(2026, 10, 1, 9, 30); // 2026-11-01 09:30 UTC
const day = (n: number, h = 12): number => D0 + n * 86_400_000 + (h - 9.5) * 3_600_000;
const none = emptyExtras().daily;

describe('daily reward data', () => {
  it('validates, and every drop id is a real Support Drop', () => {
    expect(() => DailyRewardSchema.parse(dailyReward)).not.toThrow();
    const ids = new Set((standardContent.supportDrops ?? []).map((d) => d.id));
    for (const id of dailyReward.dropIds) expect(ids.has(id)).toBe(true);
  });
  it('streak bonuses sit on days 3, 7 and 14', () => {
    expect(Object.keys(dailyReward.streakBonuses).map(Number)).toEqual([3, 7, 14]);
    expect(dailyReward.cycleDays).toBe(14);
  });
  it('rejects a bonus day outside the cycle', () => {
    const bad = {
      ...dailyReward,
      streakBonuses: { '20': { shards: 1, drop: false, xpBoost: false } },
    };
    expect(() => DailyRewardSchema.parse(bad)).toThrow();
  });
});

describe('day arithmetic', () => {
  it('utcDay and daysBetween', () => {
    expect(utcDay(D0)).toBe('2026-11-01');
    expect(utcDay(Date.UTC(2026, 10, 1, 23, 59, 59))).toBe('2026-11-01');
    expect(utcDay(Date.UTC(2026, 10, 2, 0, 0, 0))).toBe('2026-11-02');
    expect(daysBetween('2026-11-01', '2026-11-03')).toBe(2);
    expect(daysBetween('2026-02-28', '2026-03-01')).toBe(1);
  });
  it('cycleDay wraps after 14', () => {
    expect([1, 3, 14, 15, 17, 28, 29].map((n) => cycleDay(n))).toEqual([1, 3, 14, 1, 3, 14, 1]);
  });
});

describe('claimDailyReward', () => {
  it('first launch of a day pays the base shards and starts a streak of 1', () => {
    const p = defaultProfile(0);
    const r = claimDailyReward(p, none, D0)!;
    expect(r).not.toBeNull();
    expect(r.reward.streak).toBe(1);
    expect(r.reward.baseShards).toBe(dailyReward.baseShards);
    expect(r.reward.shards).toBeGreaterThanOrEqual(dailyReward.baseShards);
    expect(r.profile.shards).toBe(p.shards + r.reward.shards);
    expect(r.daily).toMatchObject({ lastClaim: '2026-11-01', streak: 1 });
  });

  it('a second claim the same UTC day is refused, the next UTC day is not', () => {
    const r = claimDailyReward(defaultProfile(0), none, day(0, 1))!;
    expect(canClaim(r.daily, day(0, 23))).toBe(false);
    expect(claimDailyReward(r.profile, r.daily, day(0, 23))).toBeNull();
    expect(canClaim(r.daily, day(1, 0))).toBe(true);
  });

  it('a clock set back before the last claim does not pay again', () => {
    const r = claimDailyReward(defaultProfile(0), none, day(5))!;
    expect(claimDailyReward(r.profile, r.daily, day(2))).toBeNull();
  });

  it('consecutive days build the streak, a gap restarts it', () => {
    let daily = none;
    let profile = defaultProfile(0);
    for (let i = 0; i < 4; i++) {
      const r = claimDailyReward(profile, daily, day(i))!;
      expect(r.reward.streak).toBe(i + 1);
      daily = r.daily;
      profile = r.profile;
    }
    expect(streakIfClaimed(daily, day(4))).toBe(5);
    expect(streakIfClaimed(daily, day(6))).toBe(1); // missed day 5
    expect(claimDailyReward(profile, daily, day(6))!.daily.streak).toBe(1);
  });

  it('streak days 3, 7 and 14 pay a bonus; 7 and 14 add a drop, 14 also a boost', () => {
    const at = (streak: number) => {
      // a state whose next claim is streak `streak`
      const last = utcDay(day(0));
      const daily = { lastClaim: last, streak: streak - 1, boostMatches: 0 };
      return claimDailyReward(defaultProfile(0), daily, day(1))!.reward;
    };
    const d2 = at(2);
    expect(d2.streakBonus).toBe(false);
    const d3 = at(3);
    expect(d3.streakBonus).toBe(true);
    expect(d3.bonusShards).toBe(dailyReward.streakBonuses['3']!.shards);
    const d7 = at(7);
    expect(d7.drop).not.toBeNull();
    expect(d7.bonusShards).toBe(dailyReward.streakBonuses['7']!.shards);
    const d14 = at(14);
    expect(d14.drop).not.toBeNull();
    expect(d14.xpBoostMatches).toBe(dailyReward.xpBoost.matches);
    expect(d14.shards).toBe(dailyReward.baseShards + dailyReward.streakBonuses['14']!.shards);
    expect(at(17).streakBonus).toBe(true); // day 3 of the next cycle
  });

  it('is deterministic: the same day and streak always roll the same crate', () => {
    const a = claimDailyReward(defaultProfile(0), none, day(9))!.reward;
    const b = claimDailyReward(defaultProfile(0), none, day(9, 20))!.reward;
    expect(b).toEqual(a);
  });

  it('over many days: mostly shards, sometimes a drop, sometimes a boost token', () => {
    let drops = 0;
    let boosts = 0;
    const N = 300;
    for (let i = 0; i < N; i++) {
      // streak 1 each time (gap days) so no streak bonus muddies the odds
      const r = claimDailyReward(defaultProfile(0), none, day(i * 2))!.reward;
      if (r.drop) drops++;
      if (r.xpBoostMatches > 0) boosts++;
    }
    const w = dailyReward.bonusWeights;
    const total = w.none + w.drop + w.xpBoost;
    expect(drops / N).toBeGreaterThan((w.drop / total) * 0.6);
    expect(drops / N).toBeLessThan((w.drop / total) * 1.4);
    expect(boosts / N).toBeGreaterThan((w.xpBoost / total) * 0.5);
    expect(boosts / N).toBeLessThan((w.xpBoost / total) * 1.6);
  });

  it('adds the drop to the inventory, up to the cap', () => {
    const daily = { lastClaim: utcDay(day(0)), streak: 6, boostMatches: 0 }; // day 7: guaranteed drop
    const r = claimDailyReward(defaultProfile(0), daily, day(1))!;
    const id = r.reward.drop!;
    expect(r.profile.supportDrops[id]).toBe(1);
    expect(r.reward.dropFull).toBe(false);
    const full = { ...defaultProfile(0), supportDrops: { [id]: PROGRESSION.supportDropMaxOwned } };
    const r2 = claimDailyReward(full, daily, day(1))!;
    expect(r2.reward.dropFull).toBe(true);
    expect(r2.profile.supportDrops[id]).toBe(PROGRESSION.supportDropMaxOwned);
  });

  it('boost tokens stack up to the cap and give the XP multiplier', () => {
    expect(xpBoostMul(none)).toBe(1);
    expect(xpBoostMul({ ...none, boostMatches: 2 })).toBe(1 + dailyReward.xpBoost.bonus);
    const daily = {
      lastClaim: utcDay(day(0)),
      streak: 13,
      boostMatches: dailyReward.maxBoostMatches - 1,
    };
    const r = claimDailyReward(defaultProfile(0), daily, day(1))!; // day 14: guaranteed boost
    expect(r.daily.boostMatches).toBe(dailyReward.maxBoostMatches);
  });

  it('a corrupt lastClaim does not block claiming', () => {
    expect(canClaim({ lastClaim: 'garbage', streak: 4, boostMatches: 0 }, D0)).toBe(true);
    expect(streakIfClaimed({ lastClaim: 'garbage', streak: 4, boostMatches: 0 }, D0)).toBe(1);
  });
});
