/**
 * Buff layer (G0 F3): the fixed vocabulary of generic tower stats every attack behavior honours,
 * the frozen stacking rule, and the helpers behaviors call. See `BuffSchema` in
 * src/data/schemas.ts for the data side.
 *
 * Layering (frozen): upgrades resolve first (the tower's frozen loadout for its tiers), then
 * buffs: effective = (resolved + Σ add) × Π mul per generic stat (resolved rate = 1).
 * A behavior must read its numbers through these helpers, e.g.
 *   const range = buffedRange(def.range ?? self.loadout.range, self.buffs);
 *   state.cooldown += buffedInterval(def.interval, self.buffs);
 * Stats a tower does not have are simply never read, so a buff on them is skipped.
 *
 * Phase 2 owns the runtime (timed buffs, aura recompute in the tick-order slot); this module is
 * pure and allocation-free so it can run every tick.
 */
import type { Buff } from '@data/schemas';

/** Combined effect of all applying buffs on one tower. Neutral = `neutralBuffs()`. */
export interface TowerBuffs {
  rangeAdd: number;
  rangeMul: number;
  rateAdd: number;
  rateMul: number;
  damageAdd: number;
  damageMul: number;
  pierceAdd: number;
  pierceMul: number;
  grantCamo: boolean;
}

export const neutralBuffs = (): TowerBuffs => ({
  rangeAdd: 0,
  rangeMul: 1,
  rateAdd: 0,
  rateMul: 1,
  damageAdd: 0,
  damageMul: 1,
  pierceAdd: 0,
  pierceMul: 1,
  grantCamo: false,
});

/** One buff currently on a tower. `sourceId` = tower/hero id (-1 for research, global). */
export interface ActiveBuff {
  readonly sourceId: number;
  readonly buff: Buff;
}

/** True if `a` wins over `b` for the same stackKey: higher priority, then lower source id. */
function beats(a: ActiveBuff, b: ActiveBuff): boolean {
  if (a.buff.priority !== b.buff.priority) return a.buff.priority > b.buff.priority;
  return a.sourceId < b.sourceId;
}

/**
 * Combine `active` into `out` (overwritten) with the stacking rule: per stackKey exactly one
 * buff applies (see `beats`); different keys stack. O(n²) over a tower's buffs, no allocation.
 */
export function combineBuffs(active: readonly ActiveBuff[], out: TowerBuffs): TowerBuffs {
  out.rangeAdd = 0;
  out.rangeMul = 1;
  out.rateAdd = 0;
  out.rateMul = 1;
  out.damageAdd = 0;
  out.damageMul = 1;
  out.pierceAdd = 0;
  out.pierceMul = 1;
  out.grantCamo = false;
  for (let i = 0; i < active.length; i++) {
    const a = active[i] as ActiveBuff;
    let wins = true;
    for (let j = 0; j < active.length && wins; j++) {
      const b = active[j] as ActiveBuff;
      if (j !== i && b.buff.stackKey === a.buff.stackKey && beats(b, a)) wins = false;
    }
    if (!wins) continue;
    const { add, mul } = a.buff;
    out.rangeAdd += add.range ?? 0;
    out.rateAdd += add.rate ?? 0;
    out.damageAdd += add.damage ?? 0;
    out.pierceAdd += add.pierce ?? 0;
    out.rangeMul *= mul.range ?? 1;
    out.rateMul *= mul.rate ?? 1;
    out.damageMul *= mul.damage ?? 1;
    out.pierceMul *= mul.pierce ?? 1;
    if (a.buff.grantCamo) out.grantCamo = true;
  }
  return out;
}

/** Range (px) after buffs, never negative. */
export const buffedRange = (range: number, b: Readonly<TowerBuffs>): number =>
  Math.max(0, (range + b.rangeAdd) * b.rangeMul);

/** Rate factor (1 = unbuffed). */
export const rateFactor = (b: Readonly<TowerBuffs>): number => (1 + b.rateAdd) * b.rateMul;

/** A timer interval (s) after rate buffs. A non-positive rate factor means "never fires". */
export function buffedInterval(interval: number, b: Readonly<TowerBuffs>): number {
  const f = rateFactor(b);
  return f > 0 ? interval / f : Number.POSITIVE_INFINITY;
}

/** Damage amount after buffs, never negative. */
export const buffedDamage = (amount: number, b: Readonly<TowerBuffs>): number =>
  Math.max(0, (amount + b.damageAdd) * b.damageMul);

/** Integer rounding rule for buffed integer stats: round half up, minimum 1. */
export const buffedPierce = (pierce: number, b: Readonly<TowerBuffs>): number =>
  Math.max(1, Math.round((pierce + b.pierceAdd) * b.pierceMul));
