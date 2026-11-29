/**
 * Reference example (P3-01): how to tune the meta progression table.
 *
 * The real table is `src/data/progression.ts`. This file shows a VARIANT built by spreading it,
 * which is the pattern for dev/QA tables and for the Phase 4 balance runner's experiments:
 * change only the numbers you are tuning, keep the shape. Validate with
 * `ProgressionSchema.parse(...)` (src/data/schemas.ts); tests/meta/fixtures.test.ts does.
 *
 * Rules the schema enforces:
 * - `levelXp` has exactly `maxLevel - 1` strictly increasing entries (total XP to reach 2..max).
 * - multipliers are > 0; counts are non-negative integers.
 *
 * Things NOT to put in the table (they have one home already):
 * - unlock levels → `unlockLevel` on the tower / hero def;
 * - T3/T4 gates → `xpRequired` on the upgrade tier;
 * - Shard multiplier per difficulty → `DifficultyDef.shardMultiplier`;
 * - Support Drop prices → `SupportDropDef.shardCost`.
 *
 * Pass a table as the last argument of the src/meta/progression.ts functions
 * (`applyMatchOutcome(profile, outcome, content, now, table)`); the game uses the default.
 */
import { progression } from '../progression';

/** QA table: every unlock after ~2 games, tower tiers after 1 game of use. */
export const fastProgression = {
  ...progression,
  maxLevel: 10, // P5-62: the real table now has 30 levels; the QA table stays a 10-level one
  levelXp: [50, 100, 150, 200, 250, 300, 350, 400, 450],
  towerXp: { ...progression.towerXp, perPop: 1, maxPerMatch: 1000 },
  shards: { ...progression.shards, perRound: 5 },
};
