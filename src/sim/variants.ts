/**
 * Compile-time tables for the P2-01 runtime (built once by `compileContent`; allocation is fine).
 *
 * 1. LOADOUT VARIANTS (G1 note "runtime projectile specs"). Two kinds of timed ability effects
 *    change a tower's loadout while they last:
 *      - `buffTowers` with scope `self` and `buff.pathMods` (stat paths of the tower itself);
 *      - `addBehavior` (Maelstrom: the tower gains a behavior for `duration`).
 *    Instead of patching loadouts at runtime (which would create projectile specs and statuses
 *    the world has never seen), every combination is resolved HERE: for each tower type the
 *    distinct such effects across all its tier loadouts are its MODS (at most MAX_LOADOUT_MODS),
 *    and `table[tierIndex][mask]` is the loadout for those tiers with the mods in `mask` active
 *    (mask 0 = the plain tier loadout, the same object as `CompiledTower.loadouts`). Variant =
 *    clone → append added behaviors (mod order) → `applyPathMods` (mod order; added behaviors are
 *    patched too) → deep-freeze. So every spec a tower can ever fire is interned at compile time.
 *    Hero level loadouts (cumulative patches, one path) are resolved the same way.
 * 2. STATUS TABLE: every StatusApplication object reachable from any loadout/variant/hero level
 *    and any support drop, interned (src/sim/status.ts `StatusTable`).
 * 3. TIMED BUFFS: every `buffTowers` effect's Buff, interned so a timed buff in `WorldState` is a
 *    plain index; `effectMod` maps an effect object to its mod index in its tower's mods.
 * 5. P3-02 HEROES get the same variant tables as towers, indexed by LEVEL - 1 instead of the tier
 *    index (`heroes`), and every `trackHazard` effect (tower/hero abilities, support drops) is
 *    interned (`hazards` / `hazardIndex`) so a live hazard in `WorldState` is a plain index.
 * 4. `pierceBound`: an upper bound of any projectile pierce after every buff in the content
 *    (G1 F4 carry-over): (largest spec pierce + Σ per stackKey of the largest pierce add) ×
 *    Π per stackKey of the largest pierce mul. Used to size the projectile hit ring.
 */
import { applyPatches, applyPathMods, deepFreeze, parseLoadout } from '@data/patch';
import type {
  BehaviorDef,
  Buff,
  Effect,
  GameContent,
  HeroDef,
  ProjectileSpec,
  StatMods,
  StatusApplication,
  TowerLoadout,
} from '@data/schemas';
import { makeStatusTable, type StatusTable } from './status';

/** Combinations per tier are 2^mods; content needing more is a design smell. */
export const MAX_LOADOUT_MODS = 6;

export interface LoadoutMod {
  readonly key: string;
  readonly kind: 'pathMods' | 'addBehavior';
  readonly pathMods: StatMods | null;
  readonly behavior: BehaviorDef | null;
}

export interface TowerVariants {
  readonly mods: readonly LoadoutMod[];
  /** [tierIndex][mask]; null for illegal tier combinations. */
  readonly table: readonly (readonly TowerLoadout[] | null)[];
}

export interface VariantTables {
  readonly towers: ReadonlyMap<string, TowerVariants>;
  /** Hero id → loadout per level (index 0 = base / level 1). Deep-frozen. */
  readonly heroLevels: ReadonlyMap<string, readonly TowerLoadout[]>;
  /** P3-02: hero id → variants, `table[level - 1][mask]` (`table[l][0]` = `heroLevels[l]`). */
  readonly heroes: ReadonlyMap<string, TowerVariants>;
  /** P3-02: every `trackHazard` effect object the content can run, and its index. */
  readonly hazards: readonly Extract<Effect, { effect: 'trackHazard' }>[];
  readonly hazardIndex: ReadonlyMap<Effect, number>;
  readonly status: StatusTable;
  readonly buffs: readonly Buff[];
  readonly buffIndex: ReadonlyMap<Buff, number>;
  /** Effect object → its mod index in the owning tower's `mods` (-1 / absent = none). */
  readonly effectMod: ReadonlyMap<Effect, number>;
  readonly pierceBound: number;
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** The mod an effect contributes, or null. */
function modOf(fx: Effect): LoadoutMod | null {
  if (fx.effect === 'buffTowers' && fx.buff.pathMods && fx.selector.scope === 'self') {
    const key = `pm|${JSON.stringify([fx.buff.stackKey, fx.buff.priority, fx.buff.pathMods])}`;
    return { key, kind: 'pathMods', pathMods: fx.buff.pathMods, behavior: null };
  }
  if (fx.effect === 'addBehavior') {
    const key = `ab|${JSON.stringify(fx.behavior)}`;
    return { key, kind: 'addBehavior', pathMods: null, behavior: fx.behavior };
  }
  return null;
}

function variantOf(base: TowerLoadout, mods: readonly LoadoutMod[], mask: number): TowerLoadout {
  const v = clone(base);
  const pm: StatMods[] = [];
  mods.forEach((m, i) => {
    if ((mask & (1 << i)) === 0) return;
    if (m.behavior) v.behaviors.push(clone(m.behavior));
    if (m.pathMods) pm.push(m.pathMods);
  });
  if (pm.length > 0) applyPathMods(v, pm);
  return deepFreeze(v);
}

const STATUS_KINDS = new Set(['freeze', 'slow', 'stun', 'burn', 'vulnerable']);
const isStatus = (o: Record<string, unknown>): boolean =>
  typeof o.status === 'string' && STATUS_KINDS.has(o.status) && typeof o.duration === 'number';

/** Deep walk collecting status objects (identity) in first-seen order. */
function collectStatuses(v: unknown, out: StatusApplication[], seen: Set<object>): void {
  if (v === null || typeof v !== 'object') return;
  if (Array.isArray(v)) {
    for (const x of v) collectStatuses(x, out, seen);
    return;
  }
  const o = v as Record<string, unknown>;
  if (isStatus(o)) {
    if (!seen.has(o)) {
      seen.add(o);
      out.push(o as unknown as StatusApplication);
    }
    return;
  }
  for (const k of Object.keys(o)) collectStatuses(o[k], out, seen);
}

/**
 * G2a F4.2: the sub-munition specs of a projectile spec (`onImpact` then `onExpire`), one level
 * deep (sub-munitions can't have their own). Compile time only (allocates).
 */
export function subSpecsOf(spec: ProjectileSpec): ProjectileSpec[] {
  const out: ProjectileSpec[] = [];
  if (spec.onImpact) out.push(spec.onImpact.projectile);
  if (spec.onExpire) out.push(spec.onExpire.projectile);
  return out;
}

/** Every loadout of a hero, by level (cumulative patches as one path). */
export function heroLevelLoadouts(h: HeroDef): TowerLoadout[] {
  const out: TowerLoadout[] = [];
  for (let lvl = 0; lvl <= h.levels.length; lvl++) {
    const patches = h.levels.slice(0, lvl).map((x) => x.patch);
    const raw = applyPatches(
      h.base,
      patches,
      patches.map(() => 0),
    );
    out.push(deepFreeze(parseLoadout(raw, `heroes.${h.id}[lvl ${lvl + 1}]`)));
  }
  return out;
}

export function compileVariants(
  content: GameContent,
  towerLoadouts: ReadonlyMap<string, readonly (TowerLoadout | null)[]>,
): VariantTables {
  const towers = new Map<string, TowerVariants>();
  const effectMod = new Map<Effect, number>();
  const all: TowerLoadout[] = [];

  const variantsFor = (id: string, loadouts: readonly (TowerLoadout | null)[]): TowerVariants => {
    const mods: LoadoutMod[] = [];
    const keys = new Map<string, number>();
    for (const l of loadouts) {
      if (!l) continue;
      for (const a of l.abilities)
        for (const fx of a.effects) {
          const m = modOf(fx);
          if (m && !keys.has(m.key)) {
            keys.set(m.key, mods.length);
            mods.push(m);
          }
        }
      for (const b of l.behaviors) {
        if (b.kind === 'aura' && b.buff.pathMods) {
          throw new Error(`tower "${id}": aura "${b.id}" buff may not have pathMods`);
        }
      }
    }
    if (mods.length > MAX_LOADOUT_MODS) {
      throw new Error(
        `tower "${id}" has ${mods.length} loadout-changing ability effects (max ${MAX_LOADOUT_MODS})`,
      );
    }
    const n = 1 << mods.length;
    const table = loadouts.map((l) => {
      if (!l) return null;
      const row: TowerLoadout[] = [l];
      for (let mask = 1; mask < n; mask++) row.push(variantOf(l, mods, mask));
      for (const v of row) {
        all.push(v);
        for (const a of v.abilities)
          for (const fx of a.effects) {
            const m = modOf(fx);
            if (m) effectMod.set(fx, keys.get(m.key) as number);
          }
      }
      return row;
    });
    return { mods, table };
  };
  for (const [id, loadouts] of towerLoadouts) towers.set(id, variantsFor(id, loadouts));

  const heroLevels = new Map<string, readonly TowerLoadout[]>();
  const heroes = new Map<string, TowerVariants>(); // P3-02
  for (const h of content.heroes) {
    const levels = heroLevelLoadouts(h);
    heroLevels.set(h.id, levels);
    heroes.set(h.id, variantsFor(h.id, levels)); // pushes every level and variant into `all`
  }

  // P3-02: track hazards (identity-interned, first-seen order)
  const hazards: Extract<Effect, { effect: 'trackHazard' }>[] = [];
  const hazardIndex = new Map<Effect, number>();
  const noteHazards = (effects: readonly Effect[]): void => {
    for (const fx of effects) {
      if (fx.effect !== 'trackHazard' || hazardIndex.has(fx)) continue;
      hazardIndex.set(fx, hazards.length);
      hazards.push(fx);
    }
  };
  for (const l of all) for (const a of l.abilities) noteHazards(a.effects);
  for (const d of content.supportDrops) noteHazards(d.effects);

  // statuses
  const statuses: StatusApplication[] = [];
  const seen = new Set<object>();
  for (const l of all) collectStatuses(l, statuses, seen);
  for (const d of content.supportDrops) collectStatuses(d.effects, statuses, seen);

  // timed buffs + the pierce bound
  const buffs: Buff[] = [];
  const buffIndex = new Map<Buff, number>();
  const addMax = new Map<string, number>();
  const mulMax = new Map<string, number>();
  const note = (b: Buff): void => {
    const a = b.add.pierce ?? 0;
    const m = b.mul.pierce ?? 1;
    if (a > (addMax.get(b.stackKey) ?? 0)) addMax.set(b.stackKey, a);
    if (m > (mulMax.get(b.stackKey) ?? 1)) mulMax.set(b.stackKey, m);
  };
  const effectBuffs = (effects: readonly Effect[]): void => {
    for (const fx of effects) {
      if (fx.effect !== 'buffTowers') continue;
      note(fx.buff);
      if (!buffIndex.has(fx.buff)) {
        buffIndex.set(fx.buff, buffs.length);
        buffs.push(fx.buff);
      }
    }
  };
  let maxPierce = 1;
  for (const l of all) {
    for (const a of l.abilities) effectBuffs(a.effects);
    for (const b of l.behaviors) {
      if (b.kind === 'aura') note(b.buff);
      // G2a F8: every behavior that fires interned specs (projectile, drone), incl. sub-munitions
      if (b.kind === 'projectile' || b.kind === 'drone') {
        maxPierce = Math.max(maxPierce, b.projectile.pierce);
        for (const sub of subSpecsOf(b.projectile)) maxPierce = Math.max(maxPierce, sub.pierce);
      }
    }
  }
  for (const d of content.supportDrops) effectBuffs(d.effects);
  for (const r of content.research)
    for (const e of r.effects) if (e.effect === 'towerBuff') note(e.buff);
  let add = 0;
  for (const v of addMax.values()) add += v;
  let mul = 1;
  for (const v of mulMax.values()) mul *= v;

  return {
    towers,
    heroLevels,
    heroes,
    hazards,
    hazardIndex,
    status: makeStatusTable(statuses),
    buffs,
    buffIndex,
    effectMod,
    pierceBound: Math.round((maxPierce + add) * mul),
  };
}
