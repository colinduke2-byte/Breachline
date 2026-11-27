/** Pure economy formulas. All inputs come from data (`GameRules`, `DifficultyDef`). */
import type { GameRules } from '@data/schemas';

/** Price after the difficulty multiplier, rounded to the nearest `rules.priceRounding`. */
export function priceOf(baseCost: number, priceMultiplier: number, rules: GameRules): number {
  const step = rules.priceRounding;
  return Math.round((baseCost * priceMultiplier) / step) * step;
}

/**
 * Is a sale an undo (G0 F4)? Only while the tower is unused (never fired, damaged, applied a
 * status, generated cash or used an ability) AND it is still the build phase it was placed in.
 * Placing during a round and selling before it ends is a normal sale (no free rental).
 */
export const isUndoSale = (
  used: boolean,
  placedEpoch: number,
  epoch: number,
  inBuildPhase: boolean,
): boolean => !used && inBuildPhase && placedEpoch === epoch;

/** Sell refund: `sameRoundRefund` for an undo (`isUndoSale`), else `sellRefund`. */
export function sellValue(spent: number, undo: boolean, rules: GameRules): number {
  return Math.floor(spent * (undo ? rules.sameRoundRefund : rules.sellRefund));
}

/** End-of-round bonus: base + per-round × round (PLAN §1.2), unless the round overrides it. */
export function roundBonus(round: number, rules: GameRules, override?: number): number {
  return override ?? rules.roundBonusBase + rules.roundBonusPerRound * round;
}
