/** Difficulty table (PLAN §1.2). */
import type { DifficultyDef } from './schemas';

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
  },
];
