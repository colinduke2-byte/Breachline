/** Difficulty table (PLAN §1.2). */
import { BOSS_RUSH } from './modes/bossRush';
import { standardRounds } from './rounds/standard';
import { defineRoundSet, type DifficultyDef, type RoundSetInput } from './schemas';

export const difficulties: DifficultyDef[] = [
  {
    id: 'easy',
    name: 'Easy',
    lives: 200,
    startCash: 650,
    priceMultiplier: 0.85,
    finalRound: 40,
    shardMultiplier: 1,
    roundSet: 'standard',
  },
  {
    id: 'medium',
    name: 'Medium',
    lives: 150,
    startCash: 650,
    priceMultiplier: 1,
    finalRound: 60,
    shardMultiplier: 1.5,
    roundSet: 'standard',
  },
  {
    id: 'hard',
    name: 'Hard',
    lives: 100,
    startCash: 650,
    priceMultiplier: 1.08,
    finalRound: 80,
    shardMultiplier: 2,
    roundSet: 'standard',
    // G4-fix-balance-2 (schemas.ts `lateScaling`): from r73, +4% multi-HP layer HP and +2% unit
    // speed per round (r80: x1.32 / x1.16), no extra pop cash. HP is rounded per layer, so small
    // layers move in steps (a 4-HP layer is unchanged until r76); only bosses and big layers follow
    // the curve smoothly. Starts after r72, where the
    // no-loadout generalist on Dustfall and the default one on Rimeholm are at their limit.
    // P5-60 (Colin's playtest: r70s easy with cash banked, then a loss to the Titan at r80): the
    // ramp starts at r64 with a gentler slope, so r70-r77 carry MORE than before and r80 less
    // (r70 x1.09 HP / x1.05 speed, r76 x1.18 / x1.11, r80 x1.24 / x1.14; was r76 x1.16, r80 x1.32).
    lateScaling: { fromRound: 64, hpPerRound: 0.015, speedPerRound: 0.009 },
  },
];

// ── P5-64: Breach, Deflation and Half Cash ───────────────────────────────────────────────────
// None of these is in `difficulties` above: that list is the Standard difficulty row of the map
// select (three buttons, laid out for three). They ship in `modes2Difficulties` /
// `modes2RoundSets`, which src/data/standard.ts spreads into the bundle (like Boss Rush's
// `modeDifficulties`). Breach is a Standard difficulty for the sim (`mode: 'standard'`,
// `difficultyId: 'breach'`); Deflation and Half Cash are only played through their Challenges
// (src/data/challenges.ts). See docs/requests.md "P5-64".

/** Breach: Hard's lives rule taken to the limit. One life, dearer towers, a long late ramp. */
export const BREACH = {
  id: 'breach',
  /** A win on this difficulty unlocks Breach (any map): see `breachUnlocked` in src/meta. */
  unlockedByDifficulty: 'hard',
} as const;

export const breachDifficulty: DifficultyDef = {
  id: BREACH.id,
  name: 'Breach',
  lives: 1,
  startCash: 650,
  // The card's "x1.2 tower costs", read like the other difficulties' multipliers (Easy 0.85,
  // Medium 1, Hard 1.08): towers cost 1.2x list price, 11% over Hard.
  priceMultiplier: 1.2,
  finalRound: 80,
  // Twice Hard's 2.
  shardMultiplier: 4,
  roundSet: 'standard',
  // The Hard rounds, but the late ramp starts at r60 and climbs gently the whole way, so r70-79
  // already push back and r80 is the top of a slope, not a cliff (Hard's r72 start reached x1.32
  // in 8 rounds). r72: HP x1.24, r76: x1.32, r80: HP x1.40 / speed x1.16 (Hard r80: x1.32 / x1.16).
  // No pop-cash cut: more HP is more layers, which pays for itself.
  lateScaling: { fromRound: 60, hpPerRound: 0.02, speedPerRound: 0.008 },
};

/** Deflation: a fixed war chest, no income, the mid-game rounds (standard r31-r60 as r1-r30). */
export const DEFLATION = {
  challengeId: 'deflation',
  difficultyId: 'deflation',
  roundSetId: 'deflation',
  /** First standard round of the set (rounds are renumbered to start at 1). */
  firstStandardRound: 31,
  finalRound: 30,
  startCash: 20000,
  /**
   * Pop cash multiplier. The schema needs a value above 0 (`lateScaling.popCashMul`), so "no pop
   * cash" is a trickle: $1 per 100,000 pops. TODO(P5-64, requests.md): a `noPopCash` rule.
   */
  popCashMul: 0.00001,
  // Score = `scoreOf` in src/meta/modeRecords.ts (rounds survived, time breaks ties), as Boss Rush.
} as const;

export const deflationDifficulty: DifficultyDef = {
  id: DEFLATION.difficultyId,
  name: 'Deflation',
  lives: 150,
  startCash: DEFLATION.startCash,
  priceMultiplier: 1,
  finalRound: DEFLATION.finalRound,
  shardMultiplier: 3,
  roundSet: DEFLATION.roundSetId,
  // From round 1 (the lowest the schema allows): round 1 itself still pays pop cash, see
  // DEFLATION.popCashMul. HP and speed are untouched.
  lateScaling: { fromRound: 1, hpPerRound: 0, speedPerRound: 0, popCashMul: DEFLATION.popCashMul },
};

/** Standard rounds 31-60 renumbered 1-30, with no end-of-round bonus (no income at all). */
export const deflationRounds: RoundSetInput = defineRoundSet({
  id: DEFLATION.roundSetId,
  rounds: standardRounds.rounds
    .filter(
      (r) =>
        r.round >= DEFLATION.firstStandardRound &&
        r.round < DEFLATION.firstStandardRound + DEFLATION.finalRound,
    )
    .map((r) => ({
      round: r.round - DEFLATION.firstStandardRound + 1,
      groups: r.groups,
      bonusOverride: 0,
    })),
});

/** Half Cash: half the start cash and half of every cash source (the Medium rules otherwise). */
export const HALF_CASH = {
  challengeId: 'half-cash',
  difficultyId: 'half-cash',
  roundSetId: 'half-cash',
  startCash: 325,
  popCashMul: 0.5,
  /** The end-of-round bonus is `rules.roundBonusBase + roundBonusPerRound * round`, halved. */
  roundBonusBase: 100,
  roundBonusPerRound: 1,
} as const;

export const halfCashDifficulty: DifficultyDef = {
  id: HALF_CASH.difficultyId,
  name: 'Half Cash',
  lives: 150,
  startCash: HALF_CASH.startCash,
  priceMultiplier: 1,
  finalRound: 60,
  shardMultiplier: 2,
  roundSet: HALF_CASH.roundSetId,
  // Round 1 pays full pop cash (fromRound >= 1); everything after is halved. HP and speed same.
  lateScaling: { fromRound: 1, hpPerRound: 0, speedPerRound: 0, popCashMul: HALF_CASH.popCashMul },
};

/** The Standard rounds 1-60 with every end-of-round bonus halved (rounded down). */
export const halfCashRounds: RoundSetInput = defineRoundSet({
  id: HALF_CASH.roundSetId,
  rounds: standardRounds.rounds
    .filter((r) => r.round <= halfCashDifficulty.finalRound)
    .map((r) => ({
      round: r.round,
      groups: r.groups,
      bonusOverride: Math.floor(
        (r.bonusOverride ?? HALF_CASH.roundBonusBase + HALF_CASH.roundBonusPerRound * r.round) / 2,
      ),
    })),
});

export const modes2Difficulties: DifficultyDef[] = [
  breachDifficulty,
  deflationDifficulty,
  halfCashDifficulty,
];
export const modes2RoundSets: RoundSetInput[] = [deflationRounds, halfCashRounds];

/**
 * Medals (P5-64). A Standard win earns a style tier like BTD5's: bronze (Easy), silver (Medium),
 * gold (Hard), black border (Breach). `src/data/progression.ts` (P5-60) lists the first three as
 * the art `kind` (`medal-<kind>`); Breach's kind is `gold` with a black border drawn over it
 * until `medal-black` art exists (`MEDAL_ART_FALLBACK`; requests.md "P5-64").
 */
export const MEDAL_STYLE_ORDER = ['bronze', 'silver', 'gold', 'black'] as const;
export type MedalStyle = (typeof MEDAL_STYLE_ORDER)[number];

/** Style tier per Standard difficulty id, in rank order (the map-select slots read this). */
export const DIFFICULTY_MEDAL_STYLE: Record<string, MedalStyle> = {
  easy: 'bronze',
  medium: 'silver',
  hard: 'gold',
  [BREACH.id]: 'black',
};

/** Art kind to use while a style has no art of its own. */
export const MEDAL_ART_FALLBACK: Partial<Record<MedalStyle, string>> = { black: 'gold' };

/**
 * Mode medals: each mode scores its best run as a style tier. `bronze` / `silver` are the share
 * of the mode's rounds survived; `gold` is a win; `black` is a win in at most `blackSeconds` of
 * sim time. `kind` is the mode's own art key (`medal-<kind>`, not drawn yet: requests.md).
 */
export const MODE_MEDALS: Record<
  string,
  {
    name: string;
    kind: string;
    finalRound: number;
    bronze: number;
    silver: number;
    blackSeconds: number;
  }
> = {
  [BOSS_RUSH.challengeId]: {
    name: 'Boss Rush',
    kind: 'boss-rush',
    finalRound: BOSS_RUSH.finalRound,
    bronze: 0.3,
    silver: 0.7,
    blackSeconds: 1500,
  },
  [DEFLATION.challengeId]: {
    name: 'Deflation',
    kind: 'deflation',
    finalRound: DEFLATION.finalRound,
    bronze: 0.3,
    silver: 0.7,
    blackSeconds: 2400,
  },
};
