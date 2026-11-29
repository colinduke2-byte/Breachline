/**
 * Compiles validated `GameContent` for one match (map + difficulty) into index-based tables the
 * hot paths can use without string lookups. Runs once at `createWorld`; allocation is fine here.
 */
import { deepFreeze, pathShape, resolveAllLoadouts, tierBase } from '@data/patch'; // P6-00
import { computeRbe, shieldRbe } from '@data/rbe';
import type {
  ChallengeDef,
  DifficultyDef,
  GameContent,
  GameRules,
  HeroDef,
  MapDef,
  ProjectileSpec,
  RoundDef,
  SupportDropDef,
  TowerDef,
  TowerLoadout,
  UnitDef,
} from '@data/schemas';
import { LanePath } from './lanes';
import { damageMask } from './masks';
import { HIT_LIST_MAX, HIT_LIST_MIN, TICK_RATE } from './constants';
import { compileVariants, subSpecsOf, type VariantTables } from './variants'; // P2-01

export interface CompiledUnit {
  readonly index: number;
  readonly def: UnitDef;
  /** px per second at speed 1.0 × rules.baseUnitSpeed. */
  readonly speedPx: number;
  /** RBE of all children (excluding this layer's own HP and its shield). */
  readonly childRbe: number;
  /** P5-00: RBE of this layer's shield (`shieldRbe`, 0 without one). */
  readonly shieldRbe: number;
  readonly immunityMask: number;
  readonly children: readonly { readonly type: number; readonly count: number }[];
}

export interface CompiledTower {
  readonly def: TowerDef;
  /**
   * Indexed by `tierIndex(tiers, tierBase)`; null for illegal combos. DEEP-FROZEN: every tower of
   * this type and tier shares the same object, so nothing may mutate it (a write throws).
   */
  readonly loadouts: readonly (TowerLoadout | null)[];
  // P6-00 begin
  /** Tier count per upgrade path (`[4, 4]`, `[5, 5, 5]`, ...); its length is the path count. */
  readonly shape: readonly number[];
  /** Radix of `tierIndex` for this tower (`tierBase(shape)`: 5 for 2×4, 6 with any 5-tier path). */
  readonly tierBase: number;
  // P6-00 end
}

/**
 * Freeplay round source (G0 F6): rounds past the authored set come from a PURE seeded generator
 * supplied by Phase 3. Same (round, rules, seed) ⇒ same RoundDef (it is re-run on restore).
 */
export type RoundGenerator = (round: number, rules: GameRules, seed: number) => RoundDef;

/** FNV-1a (32-bit) of a string, as 8 hex chars. Deterministic and engine-independent. */
export function hashString(str: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export interface CompiledContent {
  readonly content: GameContent;
  /** Hash of the whole content bundle; stamped into snapshots so a resume can't load stale data. */
  readonly contentHash: string;
  readonly rules: GameRules;
  readonly map: MapDef;
  readonly difficulty: DifficultyDef;
  readonly rounds: readonly RoundDef[];
  readonly lanes: readonly LanePath[];
  readonly groundLanes: readonly number[];
  readonly airLane: number;
  readonly units: readonly CompiledUnit[];
  readonly unitIndex: ReadonlyMap<string, number>;
  readonly towers: ReadonlyMap<string, CompiledTower>;
  readonly heroes: ReadonlyMap<string, HeroDef>;
  readonly supportDrops: ReadonlyMap<string, SupportDropDef>;
  /**
   * Every ProjectileSpec object the content can fire (all tower loadouts, `addBehavior` ability
   * effects, hero bases and level `addBehavior`s, and G2a: each spec's `onImpact` / `onExpire`
   * sub-munition specs right after it), interned in a deterministic order. A pooled
   * projectile stores the index, so snapshots stay plain numbers.
   */
  readonly projectileSpecs: readonly ProjectileSpec[];
  /** Spec object → index into `projectileSpecs` (identity lookup, allocation-free). */
  readonly specIndex: ReadonlyMap<ProjectileSpec, number>;
  /** `projectileSpecs[i].visualKey` as an index into `projectileVisualKeys`. */
  readonly specVisual: readonly number[];
  /** Distinct projectile visual keys, first-seen order. `ProjectileView.visual` indexes it. */
  readonly projectileVisualKeys: readonly string[];
  /** Largest unit hitbox radius (spatial query slack). */
  readonly maxUnitSize: number;
  /**
   * Projectile hit-list ring size in unit ids (G1 F4): `hitListCapFor(projectileSpecs, units)`,
   * the largest interned pierce × the most ids one hit can record, clamped to
   * [HIT_LIST_MIN, HIT_LIST_MAX].
   */
  readonly hitListCap: number;
  /**
   * P2-01: loadout variants (pathMods / addBehavior ability effects), hero level loadouts, the
   * status table, interned timed buffs and the buffed-pierce bound (src/sim/variants.ts).
   */
  readonly variants: VariantTables;
}

/**
 * Hit-list ring size for a match (G1 F4). One direct hit records the unit plus every extra
 * child its overkill spawns; the most it can record is the unit type's leaf count
 * (`ids(u) = 1` for a unit without children, else the sum of count × ids(child)). A projectile
 * with pierce P therefore records at most P × max(ids) ids, so a ring that size never forgets
 * a unit while the shot still has pierce. Clamped to [HIT_LIST_MIN, HIT_LIST_MAX]; pierce buffs
 * (sampled at fire time) can exceed it and then fall back to the ring's oldest-forgotten rule.
 */
export function hitListCapFor(
  specs: readonly ProjectileSpec[],
  units: readonly CompiledUnit[],
  pierceBound = 1, // P2-01: the largest pierce any buff can produce (VariantTables.pierceBound)
): number {
  let pierce = pierceBound > 1 ? pierceBound : 1;
  for (const s of specs) if (s.pierce > pierce) pierce = s.pierce;
  // memoized recursion (the unit graph is a DAG; schemas reject cycles)
  const ids = new Array<number>(units.length).fill(-1);
  const leafIds = (i: number): number => {
    const known = ids[i] as number;
    if (known >= 0) return known;
    const u = units[i] as CompiledUnit;
    let n = 0;
    for (const c of u.children) n += c.count * leafIds(c.type);
    const v = n < 1 ? 1 : n > HIT_LIST_MAX ? HIT_LIST_MAX : n; // capped: only the bound matters
    ids[i] = v;
    return v;
  };
  let fan = 1;
  for (let i = 0; i < units.length; i++) fan = Math.max(fan, leafIds(i));
  const need = pierce * fan;
  return need < HIT_LIST_MIN ? HIT_LIST_MIN : need > HIT_LIST_MAX ? HIT_LIST_MAX : need;
}

/** Intern every projectile spec reachable from towers and heroes (see `projectileSpecs`). */
function internSpecs(
  towers: readonly CompiledTower[],
  heroes: readonly HeroDef[],
  variants: VariantTables, // P2-01
) {
  const specs: ProjectileSpec[] = [];
  const specIndex = new Map<ProjectileSpec, number>();
  const keys: string[] = [];
  const keyIndex = new Map<string, number>();
  const specVisual: number[] = [];
  const add = (spec: ProjectileSpec): void => {
    if (specIndex.has(spec)) return;
    specIndex.set(spec, specs.length);
    specs.push(spec);
    let k = keyIndex.get(spec.visualKey);
    if (k === undefined) {
      k = keys.length;
      keyIndex.set(spec.visualKey, k);
      keys.push(spec.visualKey);
    }
    specVisual.push(k);
    // G2a F4.2: a spec's sub-munitions are interned right after it (one level deep)
    for (const sub of subSpecsOf(spec)) add(sub);
  };
  const scanBehaviors = (bs: readonly { kind: string; projectile?: ProjectileSpec }[]): void => {
    for (const b of bs) if (b.projectile) add(b.projectile);
  };
  const scan = (l: TowerLoadout): void => {
    scanBehaviors(l.behaviors);
    for (const a of l.abilities)
      for (const fx of a.effects) if (fx.effect === 'addBehavior') scanBehaviors([fx.behavior]);
  };
  for (const t of towers) for (const l of t.loadouts) if (l) scan(l);
  for (const h of heroes) {
    scan(h.base);
    for (const lvl of h.levels) scanBehaviors(lvl.patch.addBehavior);
  }
  // P2-01: every loadout variant and hero level loadout (runtime specs, G1 note)
  for (const v of variants.towers.values())
    for (const row of v.table) if (row) for (const l of row) scan(l);
  for (const levels of variants.heroLevels.values()) for (const l of levels) scan(l);
  // P3-02: hero loadout variants (addBehavior abilities on heroes)
  for (const v of variants.heroes.values())
    for (const row of v.table) if (row) for (const l of row) scan(l);
  // end P2-01
  return { specs, specIndex, specVisual, keys };
}

/**
 * P5-58: the difficulty a challenge's match-level overrides produce (`ChallengeDef.roundSet`,
 * `startCash`, `finalRound`). Same id as the base, so saves and snapshots still match it.
 * `lateScaling` is dropped when it would start at or past the new final round (schema rule).
 * Without overrides (or without a challenge) the base object itself is returned.
 */
export function challengeDifficulty(
  base: DifficultyDef,
  ch: Pick<ChallengeDef, 'roundSet' | 'startCash' | 'finalRound'> | null | undefined,
): DifficultyDef {
  if (
    !ch ||
    (ch.roundSet === undefined && ch.startCash === undefined && ch.finalRound === undefined)
  )
    return base;
  const d: DifficultyDef = {
    ...base,
    roundSet: ch.roundSet ?? base.roundSet,
    startCash: ch.startCash ?? base.startCash,
    finalRound: ch.finalRound ?? base.finalRound,
  };
  if (d.lateScaling && d.lateScaling.fromRound >= d.finalRound) delete d.lateScaling;
  return d;
}

export function compileContent(
  content: GameContent,
  mapId: string,
  difficultyId: string,
  challenge: ChallengeDef | null = null, // P5-58: match-level overrides
): CompiledContent {
  const map = content.maps.find((m) => m.id === mapId);
  if (!map) throw new Error(`unknown map "${mapId}"`);
  const baseDifficulty = content.difficulties.find((d) => d.id === difficultyId);
  if (!baseDifficulty) throw new Error(`unknown difficulty "${difficultyId}"`);
  const difficulty = challengeDifficulty(baseDifficulty, challenge); // P5-58
  const roundSet = content.roundSets.find((r) => r.id === difficulty.roundSet);
  if (!roundSet) throw new Error(`unknown round set "${difficulty.roundSet}"`);

  const lanes = map.lanes.map((l) => new LanePath(l));
  const groundLanes: number[] = [];
  let airLane = -1;
  lanes.forEach((l, i) => (l.kind === 'ground' ? groundLanes.push(i) : (airLane = i)));

  const rbe = computeRbe(content.units);
  const unitIndex = new Map(content.units.map((u, i) => [u.id, i]));
  const units: CompiledUnit[] = content.units.map((def, index) => ({
    index,
    def,
    speedPx: def.speed * content.rules.baseUnitSpeed,
    childRbe: (rbe.get(def.id) as number) - def.hp - shieldRbe(def),
    shieldRbe: shieldRbe(def), // P5-00
    immunityMask: damageMask(def.immunities),
    children: def.children.map((c) => ({ type: unitIndex.get(c.unit) as number, count: c.count })),
  }));

  const towers = new Map(
    content.towers.map((t): [string, CompiledTower] => {
      const shape = Object.freeze(pathShape(t)); // P6-00
      return [
        t.id,
        { def: t, loadouts: deepFreeze(resolveAllLoadouts(t)), shape, tierBase: tierBase(shape) },
      ];
    }),
  );
  // P2-01
  const variants = compileVariants(
    content,
    new Map([...towers].map(([id, t]) => [id, t.loadouts] as const)),
  );
  const interned = internSpecs([...towers.values()], content.heroes, variants);

  return {
    content,
    contentHash: hashString(JSON.stringify(content)),
    rules: content.rules,
    map,
    difficulty,
    rounds: roundSet.rounds,
    lanes,
    groundLanes,
    airLane,
    units,
    unitIndex,
    towers,
    heroes: new Map(content.heroes.map((h) => [h.id, h])),
    supportDrops: new Map(content.supportDrops.map((s) => [s.id, s])),
    projectileSpecs: interned.specs,
    specIndex: interned.specIndex,
    specVisual: interned.specVisual,
    projectileVisualKeys: interned.keys,
    maxUnitSize: content.units.reduce((m, u) => Math.max(m, u.size), 0),
    hitListCap: hitListCapFor(interned.specs, units, variants.pierceBound),
    variants, // P2-01
  };
}

/** Tick (relative to round start) at which unit `i` of a group spawns. */
export const spawnTick = (delay: number, spacing: number, i: number): number =>
  Math.round((delay + i * spacing) * TICK_RATE);
