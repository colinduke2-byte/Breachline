/**
 * Meta progression tuning (PLAN §1.7). NUMBERS ONLY: the math is in `src/meta/progression.ts`,
 * the zod schema is `ProgressionSchema` in `src/data/schemas.ts` (validated in
 * tests/meta/progression.test.ts). First-pass values; the Phase 4 balance runner owns the final ones.
 *
 * What is NOT here (single source of truth elsewhere):
 * - Tower / hero unlock levels: `TowerDef.unlockLevel` / `HeroDef.unlockLevel` (src/data/towers/*).
 * - T3/T4 tower-XP gates: `UpgradeDef.xpRequired` per tower (P5-56: 250 / 900 for the damage and
 *   economy towers; support scale 100 / 500 Arc, 100 / 600 Drone, 100 / 800 Cryo).
 *   G6-fix-t5: T5 = the path's T4 gate + 450 (= one capped match more), e.g. 1,350 for 900.
 *   One T5 per tower type at a time: `rules.maxT5PerType` (src/data/rules.ts).
 * - Difficulty shard multiplier: `DifficultyDef.shardMultiplier` (src/data/difficulties.ts).
 * - Support Drop prices: `SupportDropDef.shardCost`.
 *
 * Calibration targets (pinned by tests/meta/progression.test.ts):
 * - Every PLAN §1.7 unlock (Laser Lance at level 7) within about 10 typical games.
 * - P5-56 live tower XP: XP earned in a match counts AT ONCE (src/sim/towerXp.ts).
 *   A heavily used tower unlocks T3 during its first match (~round 15–25), even with no storage
 *   (sandboxed frames), and T4 after 2–4 matches; the cap makes T4 take at least 2.
 *   Measured with the balance runner's "Tower XP" section (docs/balance/p5-56-tower-xp.md).
 */
export const progression = {
  /** P5-62: 10 -> 30 (Research 2.0). */
  maxLevel: 30,
  /**
   * Total XP needed to REACH each level from 2 up to `maxLevel` (index 0 = level 2). Strictly
   * increasing, length `maxLevel - 1`. P5-62: levels 2-10 are the original curve (so saved
   * levels and every unlock level keep their meaning: early levels stay fast); levels 11-30 cost
   * 2,100 XP for level 11, growing by 100 per level (about 4,000 XP, a few Hard games, at the top).
   */
  levelXp: [
    300, 750, 1300, 2000, 2800, 3800, 5000, 6500, 8500, 10600, 12800, 15100, 17500, 20000, 22600,
    25300, 28100, 31000, 34000, 37100, 40300, 43600, 47000, 50500, 54100, 57800, 61600, 65500,
    69500,
  ],
  /** Research points granted per player level (level 1 already has one). */
  researchPointsPerLevel: 1,
  matchXp: {
    /** XP per round survived (a loss on round r survived r - 1 rounds). */
    perRound: 10,
    /** Extra XP for a win. */
    winBonus: 200,
    /** XP multiplier by difficulty id (missing id = 1). */
    // breach (P5-64 row, filled by P5-60): twice Hard's step over Medium.
    difficultyMul: { easy: 1, medium: 1.25, hard: 1.5, breach: 2 } as Record<string, number>,
    /** Extra multiplier in Challenge mode. */
    challengeMul: 1.5,
    /** XP per Freeplay round survived past the final round (paid when the run ends). */
    freeplayPerRound: 5,
  },
  shards: {
    /** Base shards per round survived, before `DifficultyDef.shardMultiplier`. */
    perRound: 1,
    /** Base shards for a win, before the multiplier. */
    winBonus: 30,
    /** Flat bonus for the FIRST win of a map × difficulty (Standard), by difficulty id. */
    // breach (P5-64 row, filled by P5-60).
    firstWin: { easy: 40, medium: 60, hard: 100, breach: 200 } as Record<string, number>,
    /** Flat bonus for the first win of a map × challenge. */
    challengeFirstWin: 120,
    /** Shards per Freeplay round survived past the final round, before the multiplier. */
    freeplayPerRound: 1,
  },
  towerXp: {
    /** Tower XP per layer popped by a tower of that type. */
    perPop: 0.2,
    /** Tower XP per $ an economy tower of that type paid out (Ore Extractor never pops). */
    perCash: 0.1,
    /**
     * Cap per tower type per match. P5-56: 450 = above every T3 gate (one match can unlock T3)
     * and at most half of a 900 T4 gate (T4 takes 2+ matches). Was 250 (T3 300 never in 1 match).
     */
    maxPerMatch: 450,
  },
  /** Medal kind per Standard difficulty id; Challenge wins give `challenge`. Art: medal-<kind>. */
  medals: { easy: 'bronze', medium: 'silver', hard: 'gold' } as Record<string, string>,
  /** Challenges on a map need a Standard win on this difficulty there (PLAN §1.8). */
  challengeUnlockDifficulty: 'medium',
  /** Most of one Support Drop a profile can hold. */
  supportDropMaxOwned: 99,
  /** P5-62: extra research points beyond one per player level (P5-58: in ProgressionSchema). */
  researchBonus: {
    /** Medal kind (see `medals`) that pays a bonus point, once per map. */
    medalKind: 'gold',
    /** Points per map with that medal (any difficulty whose Standard medal is that kind). */
    pointsPerMap: 1,
  },
};

/** @deprecated P5-58: now `progression.researchBonus` (validated by `ProgressionSchema`). */
export const researchBonus = progression.researchBonus;

export type ProgressionTable = typeof progression;

// ── P5-61 achievements (fenced block; append-only) ─────────────────────────────────────────────
// There was no achievements system before this card (nothing in progression.ts, src/meta or the
// UI), so this block defines the DATA: one flat list of conditions that reference real content
// ids (pinned in tests/sim/p5-61-meta.test.ts). TODO(P5-61, docs/requests.md "Achievements"): the
// tracker (profile field, evaluation at match end, daily-streak counter, Stats screen list and
// unlock toast) lives in src/meta and src/game, which this card does not own.
export type AchievementCondition =
  /** Win a Standard match on this map (any difficulty). */
  | { kind: 'mapWin'; mapId: string }
  /** Lifetime pops of this unit type (counts layers popped by towers or the hero). */
  | { kind: 'popUnit'; unitId: string; count: number }
  /** Win a Standard match on `difficultyId` placing ONLY these tower types. */
  | { kind: 'towerOnlyWin'; towerIds: readonly string[]; difficultyId: string }
  /** Win this Challenge (any map). */
  | { kind: 'challengeWin'; challengeId: string }
  /** Play the Daily Challenge on this many consecutive UTC days. */
  | { kind: 'dailyStreak'; days: number };

export interface AchievementDef {
  id: string;
  name: string;
  description: string;
  /** Shards paid once on unlock. */
  shards: number;
  condition: AchievementCondition;
}

export const achievements: readonly AchievementDef[] = [
  // P5-61
  {
    id: 'rift-walker',
    name: 'Rift Walker',
    description: 'Win a match on Cinder Rift.',
    shards: 40,
    condition: { kind: 'mapWin', mapId: 'cinder-rift' },
  },
  {
    id: 'orbital-defender',
    name: 'Orbital Defender',
    description: 'Win a match on Orbit Nine.',
    shards: 40,
    condition: { kind: 'mapWin', mapId: 'orbit-nine' },
  },
  {
    id: 'ghost-hunter',
    name: 'Ghost Hunter',
    description: 'Pop 1,000 Phantoms.',
    shards: 60,
    condition: { kind: 'popUnit', unitId: 'phantom', count: 1000 },
  },
  {
    id: 'shield-breaker',
    name: 'Shield Breaker',
    description: 'Pop 500 Aegis.',
    shards: 50,
    condition: { kind: 'popUnit', unitId: 'aegis', count: 500 },
  },
  {
    id: 'field-medic-down',
    name: 'Medic Down',
    description: 'Pop 500 Menders.',
    shards: 50,
    condition: { kind: 'popUnit', unitId: 'mender', count: 500 },
  },
  {
    id: 'dig-deeper',
    name: 'Dig Deeper',
    description: 'Pop 500 Burrowers.',
    shards: 50,
    condition: { kind: 'popUnit', unitId: 'burrower', count: 500 },
  },
  {
    id: 'queen-slayer',
    name: 'Queen Slayer',
    description: 'Pop 5 Hive Queens.',
    shards: 80,
    condition: { kind: 'popUnit', unitId: 'hive-queen', count: 5 },
  },
  {
    id: 'event-horizon',
    name: 'Event Horizon',
    description: 'Win on Easy using only Gravity Wells.',
    shards: 100,
    condition: { kind: 'towerOnlyWin', towerIds: ['gravity-well'], difficultyId: 'easy' },
  },
  {
    id: 'rush-hour',
    name: 'Rush Hour',
    description: 'Beat Boss Rush.',
    shards: 150,
    condition: { kind: 'challengeWin', challengeId: 'boss-rush' },
  },
  {
    id: 'night-owl',
    name: 'Night Owl',
    description: 'Beat Graveyard Shift.',
    shards: 100,
    condition: { kind: 'challengeWin', challengeId: 'graveyard-shift' },
  },
  {
    id: 'fireproof',
    name: 'Fireproof',
    description: 'Beat Firewall.',
    shards: 100,
    condition: { kind: 'challengeWin', challengeId: 'firewall' },
  },
  {
    id: 'daily-habit',
    name: 'Daily Habit',
    description: 'Play the Daily Challenge 7 days in a row.',
    shards: 120,
    condition: { kind: 'dailyStreak', days: 7 },
  },
  // end P5-61
];
