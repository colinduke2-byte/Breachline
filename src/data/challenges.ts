/**
 * The five v1.0 Challenges (PLAN §1.8): a difficulty + rule modifiers. Applied with
 * `WorldConfig.challenge`. Unlocked per map by a Medium Standard win (`challengesUnlocked`).
 */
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
