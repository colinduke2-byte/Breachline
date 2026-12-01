/**
 * Buff layer (G0 F3): the fixed vocabulary of generic tower stats every attack behavior honours,
 * the frozen stacking rule, and the helpers behaviors call. See `BuffSchema` in
 * src/data/schemas.ts for the data side.
 *
 * Layering (frozen): upgrades resolve first (the tower's frozen loadout for its tiers), then
 * buffs: effective = (resolved + Σ add) × Π mul per generic stat (resolved rate = 1).
 * Who applies which stat (G0-delta D1, frozen):
 *  - BEHAVIORS apply range and rate:
 *      const range = buffedRange(def.range ?? self.loadout.range, self.buffs);
 *      state.cooldown -= ctx.dt * rateFactor(self.buffs);   // fire while <= 0, += def.interval
 *  - The WORLD applies damage and pierce at the ctx boundary (`fireProjectile` samples them at
 *    fire time and stores the result on the pooled projectile; `damageUnit` at call time, its
 *    `scale` multiplying on top). Behaviors never call `buffedDamage` / `buffedPierce`.
 * Stats a tower does not have are simply never read, so a buff on them is skipped.
 *
 * Runtime (P2-01, src/sim/world.ts tick step 4, every phase): each tower's active list is rebuilt
 * every tick in this order: research buffs (match start, source -1), then aura buffs (by source
 * tower id, then behavior order), then timed buffs (ability `buffTowers`, in application order),
 * and combined with `combineBuffs` into `TowerSelf.buffs`. Timed buffs count down only in the
 * round phase (build-phase pause). A buff with `pathMods` (self only) also switches the tower to
 * a precomputed loadout VARIANT (src/sim/variants.ts) while it applies.
 * This module is pure and allocation-free so it can run every tick.
 */
import type { Buff } from '@data/schemas';
import { MAX_RATE_FACTOR } from './constants';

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

/**
 * True if `a` (at list position `ia`) wins over `b` (at `ib`) for the same stackKey: higher
 * priority, then lower source id, then earlier list position. A TOTAL order, so exactly one buff
 * per key applies even when two share priority and source (research nodes, support drops: -1).
 */
function beats(a: ActiveBuff, ia: number, b: ActiveBuff, ib: number): boolean {
  if (a.buff.priority !== b.buff.priority) return a.buff.priority > b.buff.priority;
  if (a.sourceId !== b.sourceId) return a.sourceId < b.sourceId;
  return ia < ib;
}

/**
 * Combine `active` into `out` (overwritten) with the stacking rule: per stackKey exactly one
 * buff applies (see `beats`); different keys stack. O(n²) over a tower's buffs, no allocation.
 * `active` must be in a deterministic order: the Phase 2 runtime keeps it in APPLICATION order
 * (oldest first; same-tick applications in tick-order), which is also the last tie-break.
 * `count` (P2-01): use only the first `count` entries (default all), so the runtime can reuse
 * one preallocated list per tower.
 */
export function combineBuffs(
  active: readonly ActiveBuff[],
  out: TowerBuffs,
  count: number = active.length,
): TowerBuffs {
  out.rangeAdd = 0;
  out.rangeMul = 1;
  out.rateAdd = 0;
  out.rateMul = 1;
  out.damageAdd = 0;
  out.damageMul = 1;
  out.pierceAdd = 0;
  out.pierceMul = 1;
  out.grantCamo = false;
  for (let i = 0; i < count; i++) {
    const a = active[i] as ActiveBuff;
    let wins = true;
    for (let j = 0; j < count && wins; j++) {
      const b = active[j] as ActiveBuff;
      if (j !== i && b.buff.stackKey === a.buff.stackKey && beats(b, j, a, i)) wins = false;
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

/**
 * P2-01: true if entry `i` of `active[0 .. count)` is the one that applies for its stackKey
 * (the same total order as `combineBuffs`). The runtime uses it for `pathMods` buffs.
 */
export function buffWins(active: readonly ActiveBuff[], count: number, i: number): boolean {
  const a = active[i] as ActiveBuff;
  for (let j = 0; j < count; j++) {
    const b = active[j] as ActiveBuff;
    if (j !== i && b.buff.stackKey === a.buff.stackKey && beats(b, j, a, i)) return false;
  }
  return true;
}

/** Range (px) after buffs, never negative. */
export const buffedRange = (range: number, b: Readonly<TowerBuffs>): number =>
  Math.max(0, (range + b.rangeAdd) * b.rangeMul);

/**
 * Rate factor (1 = unbuffed), clamped to [0, MAX_RATE_FACTOR]. Timers scale ELAPSED time by it
 * (`state.cooldown -= ctx.dt * rateFactor(self.buffs)`), so a buff acts on the current reload
 * immediately, 0 simply stops the timer, and no Infinity ever reaches behavior state (D3).
 */
export function rateFactor(b: Readonly<TowerBuffs>): number {
  const f = (1 + b.rateAdd) * b.rateMul;
  return f > 0 ? (f < MAX_RATE_FACTOR ? f : MAX_RATE_FACTOR) : 0;
}

/**
 * UI DISPLAY ONLY ("fires every 0.4 s"): an interval after rate buffs, Infinity when stopped.
 * Never store it in behavior state and never use it for timing; use `rateFactor`.
 */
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

// ── P8-00: read-only buff queries (UI buff visibility) ───────────────────────────────────────

/** Where an active buff came from: a research node, a tower/hero aura, or a timed effect. */
export type BuffEntryKind = 'research' | 'aura' | 'timed';

/**
 * One APPLIED buff (it won its stackKey contest), as returned by `World.buffBreakdown`,
 * `World.previewBuffsAt` and `World.previewAuraRecipients`. Read-only view; `buff` is the content
 * object itself (compare by identity to find the research node / ability / drop that owns it).
 */
export interface BuffBreakdownEntry {
  /** Tower / hero id; -1 for research and for Support Drops (timed, no tower). */
  sourceId: number;
  kind: BuffEntryKind;
  buff: Buff;
  /** Seconds left for a timed buff (counts down only in rounds), else 0. */
  remaining: number;
}

/** P8-00: a tower a (ghost) support tower would buff, with the buffs that would apply. */
export interface AuraRecipientPreview {
  towerId: number;
  x: number;
  y: number;
  buffs: BuffBreakdownEntry[];
}
