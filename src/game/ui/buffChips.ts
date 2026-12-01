/**
 * P8-00 (Wave 8 buff visibility): turns the sim's read-only buff queries (`World.buffBreakdown`,
 * `previewBuffsAt`, `auraRecipients`, `previewAuraRecipients`) into the port's view models
 * (`BuffChipVM`, `BuffedStatsVM`, `PlacementPreviewVM`; contract in docs/tasks/WAVE8.md).
 *
 * No buff math lives here: which buffs apply comes from the sim, combined numbers from the sim's
 * `combineBuffs` / `buffedRange` / `rateFactor` / ... (src/sim/buffs.ts). This module only
 * groups the applied buffs into chips, one per (source, stat), and writes their labels:
 *   range   "+40% range"           (percent of the tower's own range, adds included)
 *   rate    "+15% attack speed"
 *   damage  "+1 damage", "+20% damage", "+1 +20% damage"
 *   pierce  "+2 pierce", "+50% pierce"
 *   camo    "Camo detection"
 * Stats the tower doesn't have (range 0, no damage / pierce) get no chip: the sim never reads
 * them. Percentages are rounded; a chip that rounds to nothing is dropped.
 * Pure (no Phaser); unit tests in tests/ui/p8-00-*.
 */
import type { Buff, TowerLoadout } from '@data/schemas';
import {
  buffedDamage,
  buffedPierce,
  buffedRange,
  combineBuffs,
  neutralBuffs,
  rateFactor,
  type BuffBreakdownEntry,
  type TowerBuffs,
} from '@sim/buffs';
import type { World } from '@sim/world';
import { accentForDef } from '../render/accents';
import type { BuffChipVM, BuffedStatsVM, BuffStat, PlacementPreviewVM } from './port';

/** Chip colour of research buffs (gold). */
export const RESEARCH_BUFF_COLOR = 0xffc94a;
/** Chip colour of Support Drop buffs. */
export const DROP_BUFF_COLOR = 0xff9f43;
/** Chip colour when a source has no accent row. */
export const FALLBACK_BUFF_COLOR = 0xdfe8f0;

/** Main attack's base damage / pierce (first behavior that has them); absent = none. */
export function baseAttack(l: TowerLoadout): { damage?: number; pierce?: number } {
  for (const b of l.behaviors) {
    if (b.kind === 'projectile') {
      return { damage: b.projectile.damage.amount, pierce: b.projectile.pierce };
    }
    const d = (b as { damage?: { amount?: unknown } }).damage?.amount;
    if (typeof d === 'number') return { damage: d };
  }
  return {};
}

/** Base → effective stats of a loadout under combined buffs `b` (the sim's helpers). */
export function buffedStats(l: TowerLoadout, b: Readonly<TowerBuffs>): BuffedStatsVM {
  const atk = baseAttack(l);
  const out: BuffedStatsVM = {
    range: [l.range, buffedRange(l.range, b)],
    rateMul: rateFactor(b),
    camo: l.camoDetection || b.grantCamo,
  };
  if (atk.damage !== undefined) out.damage = [atk.damage, buffedDamage(atk.damage, b)];
  if (atk.pierce !== undefined) out.pierce = [atk.pierce, buffedPierce(atk.pierce, b)];
  return out;
}

/** A hypothetical source not on the map yet (the placement ghost's own auras). */
export interface GhostSource {
  id: number;
  type: string;
  x: number;
  y: number;
}

interface SourceInfo {
  kind: BuffChipVM['sourceKind'];
  name: string;
  detail?: string;
  x?: number;
  y?: number;
  color: number;
}

const sameBuff =
  (buff: Buff) =>
  (f: { effect: string; buff?: unknown }): boolean =>
    f.effect === 'buffTowers' && f.buff === buff;

/** Name of the top owned tier of a tower (highest tier on any path; first path on ties). */
function topTierName(w: World, type: string, tiers: readonly number[]): string | undefined {
  const def = w.content.towers.get(type)?.def;
  if (!def) return undefined;
  let best = 0;
  let path = -1;
  tiers.forEach((t, p) => {
    if (t > best) {
      best = t;
      path = p;
    }
  });
  return path >= 0 ? def.paths[path]?.tiers[best - 1]?.name : undefined;
}

function towerSource(
  w: World,
  type: string,
  tiers: readonly number[] | null,
  x: number,
  y: number,
): SourceInfo {
  const hero = w.content.heroes.get(type);
  const color = accentForDef(type) ?? FALLBACK_BUFF_COLOR;
  if (hero) return { kind: 'hero', name: hero.name, x, y, color };
  const name = w.content.towers.get(type)?.def.name ?? type;
  const detail = tiers ? topTierName(w, type, tiers) : undefined;
  return { kind: 'tower', name, ...(detail ? { detail } : {}), x, y, color };
}

function sourceOf(w: World, e: BuffBreakdownEntry, ghost: GhostSource | null): SourceInfo {
  if (e.kind === 'research') {
    const node = w.content.content.research.find((n) =>
      n.effects.some((f) => f.effect === 'towerBuff' && f.buff === e.buff),
    );
    return {
      kind: 'research',
      name: 'Research',
      ...(node ? { detail: node.name } : {}),
      color: RESEARCH_BUFF_COLOR,
    };
  }
  const t = e.sourceId >= 0 ? w.getTower(e.sourceId) : undefined;
  if (e.kind === 'aura') {
    if (t) return towerSource(w, t.state.type, t.state.tiers, t.state.x, t.state.y);
    if (ghost && ghost.id === e.sourceId) return towerSource(w, ghost.type, null, ghost.x, ghost.y);
    return { kind: 'tower', name: 'Tower', color: FALLBACK_BUFF_COLOR };
  }
  // timed: an ability of a tower / hero, or a Support Drop (source -1)
  if (e.sourceId < 0) {
    let name = 'Support Drop';
    for (const d of w.content.supportDrops.values())
      if (d.effects.some(sameBuff(e.buff))) {
        name = d.name;
        break;
      }
    return { kind: 'drop', name, color: DROP_BUFF_COLOR };
  }
  const ability = t?.loadout.abilities.find((a) => a.effects.some(sameBuff(e.buff)));
  const owner = t ? towerSource(w, t.state.type, null, t.state.x, t.state.y) : null;
  return {
    kind: 'ability',
    name: `${ability?.name ?? 'Ability'} (ability)`,
    ...(owner ? { detail: owner.name, x: owner.x, y: owner.y, color: owner.color } : {}),
    color: owner?.color ?? FALLBACK_BUFF_COLOR,
  };
}

const num = (v: number): string => String(Math.round(v * 10) / 10);
const signed = (v: number): string => (v >= 0 ? `+${num(v)}` : `-${num(-v)}`);
const pct = (f: number): number => Math.round((f - 1) * 100);

/** One group: every applied buff of one (kind, source), with its stats summed per the rule. */
interface Group {
  key: string;
  entry: BuffBreakdownEntry;
  details: string[];
  b: TowerBuffs;
  remaining: number;
}

/**
 * Chips for the applied buffs `entries` on a tower with loadout `l` (one per source and stat,
 * in entry order then range, rate, damage, pierce, camo). `ghost`: the placement ghost, so its
 * own auras resolve to its name and position.
 */
export function buffChips(
  w: World,
  entries: readonly BuffBreakdownEntry[],
  l: TowerLoadout,
  ghost: GhostSource | null = null,
): BuffChipVM[] {
  const groups: Group[] = [];
  for (const e of entries) {
    const key = `${e.kind}:${e.sourceId}`;
    let g = groups.find((x) => x.key === key);
    if (!g) {
      g = { key, entry: e, details: [], b: neutralBuffs(), remaining: 0 };
      groups.push(g);
    }
    const { add, mul } = e.buff;
    g.b.rangeAdd += add.range ?? 0;
    g.b.rateAdd += add.rate ?? 0;
    g.b.damageAdd += add.damage ?? 0;
    g.b.pierceAdd += add.pierce ?? 0;
    g.b.rangeMul *= mul.range ?? 1;
    g.b.rateMul *= mul.rate ?? 1;
    g.b.damageMul *= mul.damage ?? 1;
    g.b.pierceMul *= mul.pierce ?? 1;
    if (e.buff.grantCamo) g.b.grantCamo = true;
    if (e.remaining > g.remaining) g.remaining = e.remaining;
    if (e.kind === 'research') {
      const d = sourceOf(w, e, ghost).detail;
      if (d && !g.details.includes(d)) g.details.push(d);
    }
  }
  const atk = baseAttack(l);
  const out: BuffChipVM[] = [];
  for (const g of groups) {
    const src = sourceOf(w, g.entry, ghost);
    const detail = g.entry.kind === 'research' ? g.details.join(', ') || undefined : src.detail;
    const chip = (stat: BuffStat, label: string): void => {
      out.push({
        stat,
        label,
        sourceId: g.entry.sourceId,
        sourceKind: src.kind,
        sourceName: src.name,
        ...(detail ? { sourceDetail: detail } : {}),
        ...(src.x !== undefined && src.y !== undefined ? { sourceX: src.x, sourceY: src.y } : {}),
        ...(g.entry.kind === 'timed' ? { remainingSec: g.remaining } : {}),
        color: src.color,
      });
    };
    const b = g.b;
    if (l.range > 0 && (b.rangeAdd !== 0 || b.rangeMul !== 1)) {
      const p = pct(buffedRange(l.range, b) / l.range);
      if (p !== 0) chip('range', `${signed(p)}% range`);
    }
    if (b.rateAdd !== 0 || b.rateMul !== 1) {
      const p = pct((1 + b.rateAdd) * b.rateMul);
      if (p !== 0) chip('rate', `${signed(p)}% attack speed`);
    }
    const addMul = (stat: 'damage' | 'pierce', add: number, mul: number): void => {
      const parts: string[] = [];
      if (Math.round(add * 10) !== 0) parts.push(signed(add));
      const p = pct(mul);
      if (p !== 0) parts.push(`${signed(p)}%`);
      if (parts.length > 0) chip(stat, `${parts.join(' ')} ${stat}`);
    };
    if (atk.damage !== undefined) addMul('damage', b.damageAdd, b.damageMul);
    if (atk.pierce !== undefined) addMul('pierce', b.pierceAdd, b.pierceMul);
    if (b.grantCamo) chip('camo', 'Camo detection');
  }
  return out;
}

/** T0 loadout of a tower type, or level 1 of a hero; null when unknown. */
export function placementLoadout(w: World, type: string): TowerLoadout | null {
  const c = w.content.towers.get(type);
  if (c) return c.loadouts[0] ?? null;
  return w.content.variants.heroes.get(type)?.table[0]?.[0] ?? null;
}

const scratch = neutralBuffs();

/** `UiPort.previewPlacement`: what a new `type` at (x, y) would get and give. */
export function placementPreview(
  w: World,
  type: string,
  x: number,
  y: number,
): PlacementPreviewVM | null {
  const l = placementLoadout(w, type);
  if (!l) return null;
  const entries = w.previewBuffsAt(type, x, y);
  combineBuffs(entries, scratch);
  const ghost: GhostSource = { id: w.state.nextTowerId, type, x, y };
  const recipients = w.previewAuraRecipients(type, x, y).map((r) => {
    const t = w.getTower(r.towerId);
    return {
      id: r.towerId,
      x: r.x,
      y: r.y,
      chips: t ? buffChips(w, r.buffs, t.loadout, ghost) : [],
    };
  });
  return {
    type,
    x,
    y,
    baseRange: l.range,
    effectiveRange: buffedRange(l.range, scratch),
    buffs: buffChips(w, entries, l, ghost),
    recipients,
  };
}
