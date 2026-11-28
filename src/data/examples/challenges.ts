/**
 * REFERENCE EXAMPLE: the five v1.0 Challenges (PLAN §1.8) as `ChallengeDef` data. Copy to
 * `src/data/challenges.ts`. A challenge = a difficulty + `RuleModifiers`; the match applies it
 * with `WorldConfig.challenge: '<id>'` (mode 'challenge', and `difficultyId` must equal
 * `difficulty`). The meta layer decides when one is unlocked (a Medium win on that map).
 *
 * Modifier → challenge:
 * - Restricted Arsenal: `randomTowerCount: 3` (a seeded pick among the towers the player has
 *   unlocked, always including at least one attack tower). For a FIXED list instead, set
 *   `allowedTowers: ['pulse-turret', ...]` (with `randomTowerCount` it is the pool to pick from).
 * - Double Plating: `unitHpMul: 2` (every layer's HP × 2, rounded up) + `forceFortifiedBosses`.
 * - Nonstop: `nonstop` (the next round starts once the current one has spawned everything) +
 *   `forceAutoStart` (auto-start can't be switched off).
 * - Zero Tolerance: `livesOverride: 1` + `noLifeGain` (no Shield Patch, no Core regen) on the
 *   `hard` difficulty ("Hard rules").
 * - Austerity: `bannedCategories: ['economy']` + `sellingDisabled`.
 * Other knobs: `supportDropsDisabled`, `heroesDisabled`. Cash Crate is already excluded from
 * every challenge by its own `allowedInChallenges: false`.
 * `iconKey`: `medal-challenge` until per-challenge icons exist.
 */
import { defineChallenges } from '../schemas';

export const exampleChallenges = defineChallenges([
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
    description: 'Rounds start back to back. There is no break between them.',
    difficulty: 'medium',
    iconKey: 'medal-challenge',
    rules: { nonstop: true, forceAutoStart: true },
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
    description: 'No economy towers, and nothing can be sold.',
    difficulty: 'medium',
    iconKey: 'medal-challenge',
    rules: { bannedCategories: ['economy'], sellingDisabled: true },
  },
]);
