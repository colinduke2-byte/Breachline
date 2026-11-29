/**
 * P5-56: live tower XP (BTD5 style: upgrades unlock DURING a match). Pure helpers shared by the
 * sim (`World`), the meta layer (`towerXpGain`) and the balance runner, so all three use ONE
 * formula. No Phaser, no DOM, no allocations.
 *
 * Model:
 *   XP a tower TYPE earns in one match = min(maxPerMatch, floor(pops × perPop + cash × perCash))
 *   live XP of a type                  = start XP (profile, `Unlocks.towerXp`) + earned this match
 * `pops` = layers popped by towers of that type this match (sold towers keep what they earned),
 * `cash` = economy $ those towers paid out (`towerCash`, Ore Extractor). The rates are
 * `progression.towerXp` (src/data/progression.ts), fed to the world as `Unlocks.xpRates`.
 *
 * Upgrade gates are `UpgradeDef.xpRequired` per tier (src/data/towers/*.ts). The world emits
 * `towerUpgradeUnlocked` once per (type, path, tier) when live XP crosses its gate.
 */

/** `progression.towerXp`: tower XP per pop / per economy $, and the cap per type per match. */
export interface TowerXpRates {
  perPop: number;
  perCash: number;
  maxPerMatch: number;
}

/**
 * Tower XP a type earns from `pops` layers and `cash` economy dollars in ONE match (capped).
 * Deterministic: integer inputs, one multiply-add, floor.
 */
export function towerXpFrom(pops: number, cash: number, rates: TowerXpRates): number {
  const raw = Math.floor(pops * rates.perPop + cash * rates.perCash);
  return raw < rates.maxPerMatch ? raw : rates.maxPerMatch;
}

/** The tiers of a tower def that matter here (structural, so the data types need no import). */
export interface XpGatedTower {
  readonly paths: readonly { readonly tiers: readonly { readonly xpRequired: number }[] }[];
}

/**
 * The smallest `xpRequired` strictly above `xp` on any path of `def`, or Infinity if every gate
 * is at or below `xp`. The world caches this per type so a pop costs one compare.
 */
export function nextXpGate(def: XpGatedTower, xp: number): number {
  let next = Infinity;
  for (const p of def.paths)
    for (const t of p.tiers) if (t.xpRequired > xp && t.xpRequired < next) next = t.xpRequired;
  return next;
}
