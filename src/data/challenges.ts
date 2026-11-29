/**
 * The five v1.0 Challenges (PLAN §1.8): a difficulty + rule modifiers. Applied with
 * `WorldConfig.challenge`. Unlocked per map by a Medium Standard win (`challengesUnlocked`).
 */
import { DEFLATION, HALF_CASH } from './difficulties';
import { BOSS_RUSH } from './modes/bossRush';
import { defineChallenges } from './schemas';

export const challenges = defineChallenges([
  {
    id: 'restricted-arsenal',
    name: 'Restricted Arsenal',
    description: 'Only three random tower types are available.',
    difficulty: 'medium',
    iconKey: 'medal-challenge',
    rules: { randomTowerCount: 3 },
  },
  {
    id: 'double-plating',
    name: 'Double Plating',
    description: 'Every enemy has double HP, and bosses are fortified.',
    difficulty: 'medium',
    iconKey: 'medal-challenge',
    rules: { unitHpMul: 2, forceFortifiedBosses: true },
  },
  {
    id: 'nonstop',
    name: 'Nonstop',
    description: 'Rounds start back to back, and you only have 25 lives.',
    difficulty: 'hard',
    iconKey: 'medal-challenge',
    rules: { nonstop: true, forceAutoStart: true, livesOverride: 25 },
  },
  {
    id: 'zero-tolerance',
    name: 'Zero Tolerance',
    description: 'One life, Hard rules. A single leak ends the match.',
    difficulty: 'hard',
    iconKey: 'medal-challenge',
    rules: { livesOverride: 1, noLifeGain: true },
  },
  {
    id: 'austerity',
    name: 'Austerity',
    description: 'No economy towers, no hero, and nothing can be sold.',
    difficulty: 'hard',
    iconKey: 'medal-challenge',
    rules: { bannedCategories: ['economy'], sellingDisabled: true, heroesDisabled: true },
  },
  // P5-41: Boss Rush (rounds: src/data/modes/bossRush.ts). The list UI shows five rows at a time;
  // see docs/requests.md "Challenge list paging".
  {
    id: BOSS_RUSH.challengeId,
    name: 'Boss Rush',
    description:
      'Only bosses, in escalating combos, from Carriers to Titans. Rich start, no mercy.',
    difficulty: BOSS_RUSH.difficultyId,
    iconKey: 'medal-challenge',
    // P5-58: match-level overrides (no own difficulty any more)
    roundSet: BOSS_RUSH.roundSetId,
    finalRound: BOSS_RUSH.finalRound,
    startCash: BOSS_RUSH.match.startCash,
    shardMultiplier: BOSS_RUSH.match.shardMultiplier,
    rules: { livesOverride: BOSS_RUSH.match.lives },
  },
  // P5-64: more mode-style challenges (Deflation, Half Cash, Double HP).
  {
    id: DEFLATION.challengeId,
    name: 'Deflation',
    description:
      'A fixed $20,000 war chest and no income at all: no pop cash, no round bonus, no economy towers. Rounds 31 to 60.',
    difficulty: DEFLATION.difficultyId,
    iconKey: 'medal-challenge',
    // P5-58: match-level overrides on Medium (was its own difficulty) and an exact no-pop-cash rule
    roundSet: DEFLATION.roundSetId,
    finalRound: DEFLATION.finalRound,
    startCash: DEFLATION.startCash,
    shardMultiplier: DEFLATION.shardMultiplier,
    rules: {
      bannedCategories: ['economy'],
      supportDropsDisabled: true,
      popCashMul: DEFLATION.popCashMul,
    },
  },
  {
    id: HALF_CASH.challengeId,
    name: 'Half Cash',
    description: 'Half the starting cash and half of every cash payout. Medium rules otherwise.',
    difficulty: HALF_CASH.difficultyId,
    iconKey: 'medal-challenge',
    // P5-58: match-level overrides on Medium (was its own difficulty)
    roundSet: HALF_CASH.roundSetId,
    startCash: HALF_CASH.startCash,
    shardMultiplier: HALF_CASH.shardMultiplier,
    rules: { popCashMul: HALF_CASH.popCashMul },
  },
  {
    id: 'double-hp',
    name: 'Double HP',
    description: 'Every enemy has double HP. Bosses are not fortified; that is Double Plating.',
    difficulty: 'medium',
    iconKey: 'medal-challenge',
    rules: { unitHpMul: 2 },
  },
]);
