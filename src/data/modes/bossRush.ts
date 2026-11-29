/**
 * Boss Rush (P5-41): a Challenge whose rounds are only bosses, in escalating combos.
 *
 * P5-58: Boss Rush is a normal Challenge on Medium with match-level overrides
 * (`ChallengeDef.roundSet` / `startCash` / `finalRound` / `shardMultiplier`, src/data/schemas.ts),
 * so it no longer needs its own difficulty. `BOSS_RUSH.match` holds the numbers; the challenge
 * def is in src/data/challenges.ts.
 *
 * RBE for scale: Carrier 616, Dreadnought 3,164, Titan 16,656 (unfortified). Boss pops pay $1 per
 * layer like everything else, so the rush funds itself if the bosses die; leaks are brutal by
 * design (a leaked unit costs its remaining RBE in lives).
 *
 * Score: rounds survived (a win = every round) plus time; see `scoreOf` in src/meta/modeRecords.ts.
 */
import type { RoundSetInput, SpawnGroupInput } from '../schemas';
import { defineRoundSet } from '../schemas';

export const BOSS_RUSH = {
  challengeId: 'boss-rush',
  /** P5-58: a Standard difficulty (Medium: price ×1); the overrides below replace the rest. */
  difficultyId: 'medium',
  roundSetId: 'boss-rush',
  /** Rounds in the rush (a win = surviving all of them). */
  finalRound: 25,
  /** P5-58: match-level overrides and rules of the challenge (was the `boss-rush` difficulty). */
  match: {
    startCash: 15000,
    shardMultiplier: 2.5,
    // One leaked Carrier (616) hurts; a leaked Dreadnought (3,164) ends the run.
    lives: 1000,
  },
  /** Score = rounds survived x `pointsPerRound` + a time bonus (see src/meta/modeRecords.ts). */
  score: { pointsPerRound: 1000, timeBonusCap: 999 },
} as const;

type Boss = 'carrier' | 'dreadnought' | 'titan' | 'hive-queen';
/** One boss group: `n` units `spacing` s apart, starting `delay` s into the round. */
const g = (
  unit: Boss,
  count: number,
  spacing: number,
  delay = 0,
  fortified = false,
): SpawnGroupInput => ({
  unit,
  count,
  spacing,
  delay,
  ...(fortified ? { modifiers: ['fortified'] } : {}),
});

// P5-14: the Hive Queen (RBE 1,428, plus her Swarmer trail) guests at r15 and r25 and holds a
// solo round at r30 only if the round count is raised (not in the 25-round rush yet).
export const bossRushRounds: RoundSetInput = defineRoundSet({
  id: BOSS_RUSH.roundSetId,
  rounds: [
    { round: 1, groups: [g('carrier', 2, 8)] },
    { round: 2, groups: [g('carrier', 3, 7)] },
    { round: 3, groups: [g('carrier', 4, 6)] },
    { round: 4, groups: [g('dreadnought', 1, 1)] },
    { round: 5, groups: [g('dreadnought', 1, 1), g('carrier', 2, 8, 20)] },
    { round: 6, groups: [g('carrier', 6, 5)] },
    { round: 7, groups: [g('dreadnought', 2, 18)] },
    { round: 8, groups: [g('dreadnought', 2, 18), g('carrier', 4, 6, 24)] },
    { round: 9, groups: [g('carrier', 4, 8, 0, true), g('dreadnought', 1, 1, 30)] },
    { round: 10, groups: [g('titan', 1, 1)] },
    { round: 11, groups: [g('dreadnought', 3, 15)] },
    { round: 12, groups: [g('dreadnought', 2, 18, 0, true), g('carrier', 6, 5, 25)] },
    { round: 13, groups: [g('titan', 1, 1), g('carrier', 4, 6, 20)] },
    { round: 14, groups: [g('dreadnought', 4, 14)] },
    { round: 15, groups: [g('titan', 1, 1, 0, true), g('hive-queen', 1, 1, 30)] },
    { round: 16, groups: [g('dreadnought', 3, 15), g('carrier', 8, 4, 30)] },
    { round: 17, groups: [g('titan', 1, 1), g('dreadnought', 2, 18, 25)] },
    { round: 18, groups: [g('dreadnought', 5, 12)] },
    { round: 19, groups: [g('titan', 1, 1, 0, true), g('carrier', 6, 5, 25)] },
    { round: 20, groups: [g('titan', 2, 30)] },
    { round: 21, groups: [g('dreadnought', 4, 12, 0, true), g('carrier', 8, 4, 40)] },
    { round: 22, groups: [g('titan', 1, 1), g('dreadnought', 3, 15, 30)] },
    { round: 23, groups: [g('titan', 2, 30), g('carrier', 4, 6, 50)] },
    { round: 24, groups: [g('dreadnought', 6, 10, 0, true)] },
    {
      round: 25,
      groups: [
        g('titan', 2, 30, 0, true),
        g('dreadnought', 3, 12, 45),
        g('hive-queen', 1, 1, 20, true),
      ],
    },
  ],
});
