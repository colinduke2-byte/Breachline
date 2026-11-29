/**
 * The five v1.0 Challenges (PLAN §1.8): a difficulty + rule modifiers. Applied with
 * `WorldConfig.challenge`. Unlocked per map by a Medium Standard win (`challengesUnlocked`).
 */
import { DEFLATION, HALF_CASH } from './difficulties';
import { BOSS_RUSH } from './modes/bossRush';
import { standardRounds } from './rounds/standard';
import {
  defineChallenges,
  defineRoundSet,
  type RoundSetInput,
  type SpawnGroupInput,
} from './schemas';

// P5-61: Graveyard Shift (camo-heavy; recommended map Orbit Nine, recommended tower Radar Array).
// P5-58: a Challenge on Medium with match-level overrides (`roundSet`, `startCash`, `finalRound`,
// `shardMultiplier`) and `livesOverride`, like Boss Rush; no own difficulty any more.
export const GRAVEYARD_SHIFT = {
  challengeId: 'graveyard-shift',
  difficultyId: 'medium',
  roundSetId: 'graveyard-shift',
  recommendedMapId: 'orbit-nine',
  finalRound: 30,
  /** Standard rounds below this are left as they are (a window to buy detection). */
  firstCamoRound: 5,
  /** Extra Phantom groups (camo, phased) as [round, count, spacing seconds]. */
  phantoms: [
    [10, 6, 1],
    [15, 8, 0.9],
    [20, 10, 0.8],
    [25, 14, 0.7],
    [30, 18, 0.6],
  ] as readonly (readonly [number, number, number])[],
} as const;

/** P5-58: the match numbers (were the `graveyard-shift` difficulty; Medium prices). */
export const GRAVEYARD_SHIFT_MATCH = { lives: 100, startCash: 850, shardMultiplier: 2 } as const;

/** Standard rounds 1-30 with every group camo from round 5, plus a camo Phantom group every 5th round. */
export const graveyardShiftRounds: RoundSetInput = defineRoundSet({
  id: GRAVEYARD_SHIFT.roundSetId,
  rounds: standardRounds.rounds
    .filter((r) => r.round <= GRAVEYARD_SHIFT.finalRound)
    .map((r) => {
      const camo = r.round >= GRAVEYARD_SHIFT.firstCamoRound;
      const groups: SpawnGroupInput[] = r.groups.map((g) =>
        camo ? { ...g, modifiers: [...new Set([...(g.modifiers ?? []), 'camo' as const])] } : g,
      );
      const ph = GRAVEYARD_SHIFT.phantoms.find(([round]) => round === r.round);
      if (ph) {
        groups.push({
          unit: 'phantom',
          count: ph[1],
          spacing: ph[2],
          delay: 4,
          modifiers: ['camo'],
        });
      }
      return { ...r, groups };
    }),
});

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
  // P5-61
  {
    id: GRAVEYARD_SHIFT.challengeId,
    name: 'Graveyard Shift',
    description:
      'Nearly every enemy is camo, and Phantoms drift through the dark. Best on Orbit Nine with a Radar Array.',
    difficulty: GRAVEYARD_SHIFT.difficultyId,
    iconKey: 'medal-challenge',
    // P5-58: match-level overrides
    roundSet: GRAVEYARD_SHIFT.roundSetId,
    finalRound: GRAVEYARD_SHIFT.finalRound,
    startCash: GRAVEYARD_SHIFT_MATCH.startCash,
    shardMultiplier: GRAVEYARD_SHIFT_MATCH.shardMultiplier,
    rules: { livesOverride: GRAVEYARD_SHIFT_MATCH.lives },
  },
  {
    id: 'firewall',
    name: 'Firewall',
    description: 'Only Inferno Projectors and Cryo Emitters. Burn it, freeze it, hold the line.',
    difficulty: 'medium',
    iconKey: 'medal-challenge',
    rules: { allowedTowers: ['inferno', 'cryo-emitter'] },
  },
  // end P5-61
]);
