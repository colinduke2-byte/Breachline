/**
 * Zod schemas for the meta layer: the progression table (`src/data/progression.ts`) and the
 * saved profile. Kept here (not in src/data/schemas.ts) while P3-02 owns that file this wave;
 * see docs/requests.md for the move after the merge.
 */
import { z } from 'zod';
import { sanitizeSettings } from './settings';

const NonNegInt = z.number().int().min(0);
const Count = z.record(z.string(), NonNegInt);

export const ProgressionSchema = z
  .object({
    maxLevel: z.number().int().min(2),
    levelXp: z.array(z.number().int().positive()),
    researchPointsPerLevel: NonNegInt,
    matchXp: z.object({
      perRound: z.number().nonnegative(),
      winBonus: z.number().nonnegative(),
      difficultyMul: z.record(z.string(), z.number().positive()),
      challengeMul: z.number().positive(),
      freeplayPerRound: z.number().nonnegative(),
    }),
    shards: z.object({
      perRound: z.number().nonnegative(),
      winBonus: z.number().nonnegative(),
      firstWin: z.record(z.string(), NonNegInt),
      challengeFirstWin: NonNegInt,
      freeplayPerRound: z.number().nonnegative(),
    }),
    towerXp: z.object({
      perPop: z.number().nonnegative(),
      perCash: z.number().nonnegative(),
      maxPerMatch: z.number().int().positive(),
    }),
    medals: z.record(z.string(), z.string().min(1)),
    challengeUnlockDifficulty: z.string().min(1),
    supportDropMaxOwned: z.number().int().positive(),
  })
  .refine((p) => p.levelXp.length === p.maxLevel - 1, 'levelXp needs maxLevel - 1 entries')
  .refine(
    (p) => p.levelXp.every((v, i) => i === 0 || v > (p.levelXp[i - 1] ?? 0)),
    'levelXp must be strictly increasing',
  );
export type Progression = z.infer<typeof ProgressionSchema>;

/** Current profile format. Bump it with a migration in `src/meta/profile.ts`. */
export const PROFILE_VERSION = 1;

/** Best result per medal key (`medalKey()`): a medal is earned once `wins > 0`. */
export const MedalRecordSchema = z.object({
  wins: NonNegInt,
  /** Highest round reached (wins and losses). */
  bestRound: NonNegInt,
});
export type MedalRecord = z.infer<typeof MedalRecordSchema>;

export const ProfileStatsSchema = z.object({
  matches: NonNegInt.default(0),
  wins: NonNegInt.default(0),
  losses: NonNegInt.default(0),
  roundsSurvived: NonNegInt.default(0),
  pops: NonNegInt.default(0),
  xpEarned: NonNegInt.default(0),
  shardsEarned: NonNegInt.default(0),
  bestRound: NonNegInt.default(0),
});
export type ProfileStats = z.infer<typeof ProfileStatsSchema>;

/**
 * The persisted player profile (PLAN §1.7, §2.6). JSON-safe. `level` is stored for display but
 * always re-derived from `xp` on load (`sanitize` in profile.ts), so it can't drift.
 */
export const ProfileSchema = z.object({
  version: z.literal(PROFILE_VERSION),
  /** ms since epoch of the last change (meta layer only; never read by the sim). */
  updatedAt: z.number().nonnegative(),
  /** Total player XP ever earned. */
  xp: NonNegInt,
  level: z.number().int().min(1),
  shards: NonNegInt,
  /** Tower XP per tower type id (gates T3/T4 via `UpgradeDef.xpRequired`). */
  towerXp: Count,
  /** Tower / hero ids granted by level-ups so far (for "new!" badges; the sim gates by level). */
  unlocks: z.array(z.string()),
  /** Owned research node ids, in purchase order. */
  research: z.array(z.string()),
  medals: z.record(z.string(), MedalRecordSchema),
  /** Support Drop inventory (bought with Shards), per drop id. */
  supportDrops: Count,
  /** Mirror of the settings store (exported with the code; localStorage stays the source). */
  settings: z.unknown().transform((s) => sanitizeSettings(s)),
  stats: ProfileStatsSchema,
});
export type Profile = z.infer<typeof ProfileSchema>;
