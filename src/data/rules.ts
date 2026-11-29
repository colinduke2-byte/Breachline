/** Global balance rules (PLAN §1.2, §1.4). Tuned by the balance runner in Phase 4. */
import type { GameRules } from './schemas';

export const rules: GameRules = {
  baseUnitSpeed: 60,
  cashPerLayer: 1,
  roundBonusBase: 100,
  roundBonusPerRound: 1,
  sellRefund: 0.7,
  sameRoundRefund: 1,
  priceRounding: 5,
  speeds: [1, 2, 3],
  autoStartDelay: 1,
  regenInterval: 1,
  childSpread: 6,
  // P4-03 (orchestrator decision): Core regen research can't lift lives above the start lives
  livesRegenCap: 'startLives',
  // G5-D1: safety net only; the balance matrix peaks at a few hundred live units (a phone stays
  // smooth well below this). Above it new spawns wait (src/sim/world.ts `overSoftCap`).
  liveUnitSoftCap: 2500,
  // G6-fix-t5 (Colin): one Tier 5 per tower type, like BTD6 (sandbox ignores it)
  maxT5PerType: 1,
  freeplay: {
    popIncomeDropRound: 80,
    popIncomeMul: 0.5,
    hpScalePerRound: 0.02,
    speedScalePerRound: 0.01,
  },
  // P3-02: hero XP (src/sim/heroes.ts). Surviving r20 gives 20 + 4 × 20 = 100 XP; a $1,000
  // upgrade gives 100 XP; buying 100 XP costs about $150 on Medium. First pass, Phase 4 tunes it.
  hero: {
    xpPerRoundBase: 20,
    xpPerRound: 4,
    xpPerCashSpent: 0.1,
    cashPerXp: 1.5,
  },
  // P2-02: freeplay generator (src/data/roundgen.ts). r81 ≈ 24k RBE, r100 ≈ 36k, r150 ≈ 76k.
  roundgen: {
    rbeBase: 500,
    rbePerRound: 50,
    rbePerRound2: 3,
    groupsMin: 3,
    groupsMax: 5,
    choices: 3,
    maxCount: 60,
    durationBase: 20,
    durationPerRound: 0.5,
    durationMax: 75,
    camoChance: 0.3,
    regenChance: 0.3,
    flyingChance: 0.2,
    fortifiedChance: 0.5,
    // P5-60: the Wave 5 mechanic units get 12% of every freeplay round (one extra group).
    specialUnits: ['aegis', 'phantom', 'mender', 'burrower'],
    specialShare: 0.12,
    // G6: boss packs (2+ Dreadnoughts / Titans in one group) arrive within 4 s of each other
    bossSpacingMax: 4,
  },
};
