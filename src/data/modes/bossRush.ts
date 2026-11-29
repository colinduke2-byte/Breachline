/**
 * Boss Rush (P5-41): a Challenge whose rounds are only bosses, in escalating combos.
 *
 * TODO(P5-41 / requests.md "Challenge round override"): the challenge rules have no round-set or
 * start-cash override, so Boss Rush rides on its own difficulty (`boss-rush`: round set
 * `boss-rush`, high start cash) that only the `boss-rush` Challenge uses. The difficulty is not in
 * `src/data/difficulties.ts`, so the Standard difficulty buttons never list it. When Opus adds
 * `ChallengeDef.roundSet` / `startCash` (or similar), fold this into the challenge and drop the
 * difficulty.
 *
 * RBE for scale: Carrier 616, Dreadnought 3,164, Titan 16,656 (unfortified). Boss pops pay $1 per
 * layer like everything else, so the rush funds itself if the bosses die; leaks are brutal by
 * design (a leaked unit costs its remaining RBE in lives).
 *
 * Score: rounds survived (a win = every round) plus time; see `scoreOf` in src/meta/modeRecords.ts.
 */
import type { DifficultyDef, RoundSetInput, SpawnGroupInput } from '../schemas';
import { defineRoundSet } from '../schemas';

export const BOSS_RUSH = {
  challengeId: 'boss-rush',
  difficultyId: 'boss-rush',
  roundSetId: 'boss-rush',
  /** Rounds in the rush (a win = surviving all of them). */
  finalRound: 25,
  /** Score = rounds survived x `pointsPerRound` + a time bonus (see src/meta/modeRecords.ts). */
  score: { pointsPerRound: 1000, timeBonusCap: 999 },
} as const;

export const bossRushDifficulty: DifficultyDef = {
  id: BOSS_RUSH.difficultyId,
  name: 'Boss Rush',
  // One leaked Carrier (616) hurts; a leaked Dreadnought (3,164) ends the run.
  lives: 1000,
  startCash: 15000,
  priceMultiplier: 1,
  finalRound: BOSS_RUSH.finalRound,
  shardMultiplier: 2.5,
  roundSet: BOSS_RUSH.roundSetId,
};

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
