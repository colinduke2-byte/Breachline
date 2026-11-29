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
