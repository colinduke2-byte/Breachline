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
  freeplay: {
    popIncomeDropRound: 80,
    popIncomeMul: 0.5,
    hpScalePerRound: 0.02,
    speedScalePerRound: 0.01,
  },
};
