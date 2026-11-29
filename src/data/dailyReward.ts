/**
 * Daily reward crate tuning (P5-65). NUMBERS ONLY: the claim logic is src/meta/dailyReward.ts, the
 * schema below validates the table (tests/sim/p5-65-daily.test.ts).
 *
 * The first launch of each UTC day opens a crate. Every crate pays `baseShards`; then one roll picks
 * a bonus: a Support Drop, an XP boost token, or nothing extra (weights below). Streak days
 * (consecutive UTC days) repeat in a cycle: `streakBonuses[day]` is paid on top, so day 3, 7 and 14
 * of each 14-day cycle are better. A missed day restarts the streak at 1.
 *
 * Calibration: a Medium win is about 135 shards, so an ordinary crate (40 shards) is a small gift
 * and the day-14 crate (a few hundred shards, a drop and a boost) is about two Medium wins.
 */
import { z } from 'zod';

const NonNegInt = z.number().int().min(0);

const StreakBonusSchema = z.object({
  shards: NonNegInt,
  /** A guaranteed Support Drop (a random one from `dropIds`), on top of the roll. */
  drop: z.boolean(),
  /** A guaranteed XP boost token. */
  xpBoost: z.boolean(),
});

export const DailyRewardSchema = z
  .object({
    /** Shards in every crate. */
    baseShards: NonNegInt.min(1),
    /** Weights of the bonus roll (any non-negative numbers, at least one above 0). */
    bonusWeights: z.object({
      none: z.number().min(0),
      drop: z.number().min(0),
      xpBoost: z.number().min(0),
    }),
    /** Support Drops the crate can hold (ids in src/data/supportDrops.ts). */
    dropIds: z.array(z.string().min(1)).min(1),
    /** XP boost token: the next `matches` awarded matches earn `1 + bonus` times the XP. */
    xpBoost: z.object({ bonus: z.number().positive(), matches: z.number().int().min(1) }),
    /** Streak length that repeats (day 15 is day 1 of the next cycle). */
    cycleDays: z.number().int().min(2),
    /** Extra rewards on streak day N (1-based, within the cycle). */
    streakBonuses: z.record(z.string().regex(/^\d+$/), StreakBonusSchema),
    /** Tokens stack up to this many matches. */
    maxBoostMatches: z.number().int().min(1),
  })
  .refine((d) => d.bonusWeights.drop + d.bonusWeights.xpBoost + d.bonusWeights.none > 0, {
    message: 'bonusWeights must not all be zero',
  })
  .refine(
    (d) => Object.keys(d.streakBonuses).every((k) => Number(k) >= 2 && Number(k) <= d.cycleDays),
    {
      message: 'streakBonuses keys must lie within 2..cycleDays',
    },
  );
export type DailyReward = z.infer<typeof DailyRewardSchema>;

export const dailyReward: DailyReward = DailyRewardSchema.parse({
  baseShards: 40,
  bonusWeights: { none: 50, drop: 30, xpBoost: 20 },
  dropIds: [
    'spike-strip',
    'orbital-strike',
    'shield-patch',
    'cash-crate',
    'turret-pod',
    'emp-burst',
    'bounty-beacon',
  ],
  xpBoost: { bonus: 0.5, matches: 3 },
  cycleDays: 14,
  streakBonuses: {
    '3': { shards: 60, drop: false, xpBoost: false },
    '7': { shards: 120, drop: true, xpBoost: false },
    '14': { shards: 300, drop: true, xpBoost: true },
  },
  maxBoostMatches: 9,
});
