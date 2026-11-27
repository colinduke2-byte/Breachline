/**
 * Compiles validated `GameContent` for one match (map + difficulty) into index-based tables the
 * hot paths can use without string lookups. Runs once at `createWorld`; allocation is fine here.
 */
import { resolveAllLoadouts } from '@data/patch';
import { computeRbe } from '@data/rbe';
import type {
  DifficultyDef,
  GameContent,
  GameRules,
  HeroDef,
  MapDef,
  RoundDef,
  SupportDropDef,
  TowerDef,
  TowerLoadout,
  UnitDef,
} from '@data/schemas';
import { LanePath } from './lanes';
import { damageMask } from './masks';
import { TICK_RATE } from './constants';

export interface CompiledUnit {
  readonly index: number;
  readonly def: UnitDef;
  /** px per second at speed 1.0 × rules.baseUnitSpeed. */
  readonly speedPx: number;
  /** RBE of all children (excluding this layer's own HP). */
  readonly childRbe: number;
  readonly immunityMask: number;
  readonly children: readonly { readonly type: number; readonly count: number }[];
}

export interface CompiledTower {
  readonly def: TowerDef;
  /** Indexed by `tierIndex([a, b])`; null for illegal combos. */
  readonly loadouts: readonly (TowerLoadout | null)[];
}

export interface CompiledContent {
  readonly content: GameContent;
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
}

export function compileContent(
  content: GameContent,
  mapId: string,
  difficultyId: string,
): CompiledContent {
  const map = content.maps.find((m) => m.id === mapId);
  if (!map) throw new Error(`unknown map "${mapId}"`);
  const difficulty = content.difficulties.find((d) => d.id === difficultyId);
  if (!difficulty) throw new Error(`unknown difficulty "${difficultyId}"`);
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
    childRbe: (rbe.get(def.id) as number) - def.hp,
    immunityMask: damageMask(def.immunities),
    children: def.children.map((c) => ({ type: unitIndex.get(c.unit) as number, count: c.count })),
  }));

  return {
    content,
    rules: content.rules,
    map,
    difficulty,
    rounds: roundSet.rounds,
    lanes,
    groundLanes,
    airLane,
    units,
    unitIndex,
    towers: new Map(content.towers.map((t) => [t.id, { def: t, loadouts: resolveAllLoadouts(t) }])),
    heroes: new Map(content.heroes.map((h) => [h.id, h])),
    supportDrops: new Map(content.supportDrops.map((s) => [s.id, s])),
  };
}

/** Tick (relative to round start) at which unit `i` of a group spawns. */
export const spawnTick = (delay: number, spacing: number, i: number): number =>
  Math.round((delay + i * spacing) * TICK_RATE);
