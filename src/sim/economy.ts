/** Pure economy formulas. All inputs come from data (`GameRules`, `DifficultyDef`). */
import type { GameRules } from '@data/schemas';

/** Price after the difficulty multiplier, rounded to the nearest `rules.priceRounding`. */
export function priceOf(baseCost: number, priceMultiplier: number, rules: GameRules): number {
  const step = rules.priceRounding;
  return Math.round((baseCost * priceMultiplier) / step) * step;
}

/** Sell refund: 100% (undo) if sold in the same round phase it was placed, else `sellRefund`. */
export function sellValue(spent: number, samePhase: boolean, rules: GameRules): number {
  return Math.floor(spent * (samePhase ? rules.sameRoundRefund : rules.sellRefund));
}

/** End-of-round bonus: base + per-round × round (PLAN §1.2), unless the round overrides it. */
export function roundBonus(round: number, rules: GameRules, override?: number): number {
  return override ?? rules.roundBonusBase + rules.roundBonusPerRound * round;
}
