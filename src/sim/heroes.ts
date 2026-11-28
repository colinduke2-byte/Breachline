/**
 * Hero runtime rules (P3-02). The world (src/sim/world.ts) executes them; this module holds the
 * pure math the world and the UI port share, plus the written rules Sonnet content relies on.
 * Reference content: src/data/examples/hero-patterns.ts.
 *
 * ── Placing ─────────────────────────────────────────────────────────────────────────────────
 *  `placeHero { heroType, x, y }`: same placement rules as a tower (footprint, lanes, blocked
 *  zones, other towers; never on pad zones), price = `priceOf(def.cost)` (difficulty multiplier,
 *  rounding). The hero becomes an entry of `world.towerList()` with `state.hero` set
 *  ({ level, xp }), `tiers` [0, 0]. It runs its behaviors, abilities (`useAbility` with its
 *  id), targeting (`setTargeting`, its `targetingModes`) and is a buff target like any tower.
 *  At most one hero per match: `heroAlreadyPlaced` once one was placed, even after selling it.
 *  The pick: `WorldConfig.hero` (undefined = any hero in the content; null = none; an id = only
 *  that hero). Player level gates it (`unlockLevel`, skipped by `unlocks.unlockAll`).
 *
 * ── XP and levels ───────────────────────────────────────────────────────────────────────────
 *  Level L (1-based) is the highest with `levels[L - 2].xp <= xp` (level 1 at 0 XP); max level is
 *  1 + levels.length. Gains (numbers in `GameRules.hero`, none when it is omitted):
 *   - each round end (also the chained ends of Nonstop): heroXpForRound(round)
 *   - each `placeTower` / `upgradeTower` while the hero is on the map: price × xpPerCashSpent
 *     (nothing with `infiniteCash`: nothing is spent)
 *   - `buyHeroXp`: exactly the XP to the next level, for `heroXpPrice` (never counts as spent)
 *  A level up swaps the hero's loadout to that level's (behavior states carry over by id,
 *  abilities gained start at their `initialCooldown`) and emits one `heroLeveled` per level.
 *
 * ── Selling ─────────────────────────────────────────────────────────────────────────────────
 *  `sellTower` on the hero: `sellValue` of its placement price (undo rule included); XP bought is
 *  not refunded. Rejected `sellingDisabled` when the rule forbids selling or `sellable` is false.
 *  `upgradeTower` on a hero is `invalidCommand`.
 */
import type { GameRules, HeroDef } from '@data/schemas';
import { priceOf } from './economy';

/** Live hero data stored on `TowerState.hero`. */
export interface HeroInstanceState {
  /** 1-based level. */
  level: number;
  /** Total XP (may be fractional; the UI floors it). */
  xp: number;
}

/** Highest level reached at `xp` (1..1 + levels.length). */
export function heroLevelFor(def: Pick<HeroDef, 'levels'>, xp: number): number {
  let level = 1;
  for (const l of def.levels) {
    if (xp + 1e-9 >= l.xp) level++;
    else break;
  }
  return level;
}

export const heroMaxLevel = (def: Pick<HeroDef, 'levels'>): number => def.levels.length + 1;

/** Total XP at which `level` is reached (0 for level 1). */
export function heroLevelXp(def: Pick<HeroDef, 'levels'>, level: number): number {
  return level <= 1 ? 0 : (def.levels[level - 2]?.xp ?? 0);
}

/** Total XP needed for the level after `level`, or null at max level. */
export function heroNextLevelXp(def: Pick<HeroDef, 'levels'>, level: number): number | null {
  return def.levels[level - 1]?.xp ?? null;
}

/** XP for surviving round `round` (0 without `rules.hero`). */
export function heroXpForRound(rules: GameRules, round: number): number {
  const h = rules.hero;
  return h ? h.xpPerRoundBase + h.xpPerRound * round : 0;
}

/** XP for spending `cash` on towers / upgrades (0 without `rules.hero`). */
export function heroXpForCash(rules: GameRules, cash: number): number {
  const h = rules.hero;
  return h ? cash * h.xpPerCashSpent : 0;
}

/** Whole XP points `buyHeroXp` buys at this state (0 at max level). */
export function heroXpToNext(def: Pick<HeroDef, 'levels'>, hero: HeroInstanceState): number {
  const next = heroNextLevelXp(def, hero.level);
  if (next === null) return 0;
  return Math.max(1, Math.ceil(next - hero.xp - 1e-9));
}

/**
 * Price of `buyHeroXp` (the XP to the next level): priceOf(xp × cashPerXp) with the difficulty
 * multiplier and price rounding, at least one `priceRounding` step. null at max level or without
 * `rules.hero`.
 */
export function heroXpPrice(
  def: Pick<HeroDef, 'levels'>,
  hero: HeroInstanceState,
  rules: GameRules,
  priceMultiplier: number,
): number | null {
  const h = rules.hero;
  const xp = heroXpToNext(def, hero);
  if (!h || xp <= 0) return null;
  return Math.max(rules.priceRounding, priceOf(xp * h.cashPerXp, priceMultiplier, rules));
}
