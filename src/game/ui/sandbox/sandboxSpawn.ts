/**
 * Sandbox spawn rules (P2-23). Pure (no Phaser): which modifiers and lanes a unit type may use,
 * and how a toggle normalises the request so it always validates in the sim
 * (`validateAll`: bosses never get camo/regen/flying, `fortified` only on fortifiable units,
 * `flying` units use the air lane and only they may).
 */
import type { LaneDef, ModifierKey, UnitDef } from '@data/schemas';

export const MODIFIER_KEYS: readonly ModifierKey[] = ['camo', 'regen', 'flying', 'fortified'];

export interface SpawnRequest {
  unit: string;
  modifiers: ModifierKey[];
  /** Index into the map's `lanes`. */
  lane: number;
}

type LaneInfo = Pick<LaneDef, 'id' | 'kind'>;

/** Modifiers this unit type may carry at all. */
export function allowedModifiers(unit: UnitDef): ModifierKey[] {
  if (unit.boss) return unit.fortifiable ? ['fortified'] : [];
  return MODIFIER_KEYS.filter((m) => m !== 'fortified' || unit.fortifiable);
}

/** Lanes this unit may use: bosses are ground-only; everything else can fly if it takes `flying`. */
export function allowedLanes(unit: UnitDef, lanes: readonly LaneInfo[]): number[] {
  const out: number[] = [];
  lanes.forEach((l, i) => {
    if (l.kind === 'air' && unit.boss) return;
    out.push(i);
  });
  return out;
}

function firstLane(lanes: readonly LaneInfo[], kind: 'ground' | 'air'): number {
  return Math.max(
    0,
    lanes.findIndex((l) => l.kind === kind),
  );
}

/** Clamp a request into something legal for `unit` on `lanes` (modifiers <-> lane stay in sync). */
export function normalizeSpawn(
  req: SpawnRequest,
  unit: UnitDef,
  lanes: readonly LaneInfo[],
): SpawnRequest {
  const allowed = new Set(allowedModifiers(unit));
  const mods = new Set(req.modifiers.filter((m) => allowed.has(m)));
  let lane = allowedLanes(unit, lanes).includes(req.lane) ? req.lane : firstLane(lanes, 'ground');
  const kind = lanes[lane]?.kind ?? 'ground';
  if (kind === 'air') mods.add('flying');
  else mods.delete('flying');
  if (mods.has('flying') && kind !== 'air') lane = firstLane(lanes, 'air');
  return {
    unit: unit.id,
    modifiers: MODIFIER_KEYS.filter((m) => mods.has(m)),
    lane,
  };
}

/** Toggle one modifier. Turning `flying` on moves to the air lane; off moves to a ground lane. */
export function toggleModifier(
  req: SpawnRequest,
  mod: ModifierKey,
  unit: UnitDef,
  lanes: readonly LaneInfo[],
): SpawnRequest {
  if (!allowedModifiers(unit).includes(mod)) return normalizeSpawn(req, unit, lanes);
  const has = req.modifiers.includes(mod);
  const modifiers = has ? req.modifiers.filter((m) => m !== mod) : [...req.modifiers, mod];
  let lane = req.lane;
  if (mod === 'flying') lane = firstLane(lanes, has ? 'ground' : 'air');
  return normalizeSpawn({ ...req, modifiers, lane }, unit, lanes);
}

/** Choose a lane: an air lane implies `flying`, a ground lane clears it. */
export function chooseLane(
  req: SpawnRequest,
  lane: number,
  unit: UnitDef,
  lanes: readonly LaneInfo[],
): SpawnRequest {
  return normalizeSpawn({ ...req, lane }, unit, lanes);
}

/** Clamp a round number to [1, max]. */
export function clampRound(n: number, max: number): number {
  return Math.min(max, Math.max(1, Math.round(n)));
}

export interface LaneChipRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * G5 F6: lane chips, at most `perRow` per row so labels like "ground-0" always fit (four-lane
 * maps wrap onto a second row instead of overlapping). `total` is the height used (no trailing gap).
 */
export function laneChipLayout(
  count: number,
  w: number,
  gap: number,
  h = 48,
  perRow = 2,
): { rects: LaneChipRect[]; total: number } {
  const n = Math.max(0, count);
  const cols = Math.max(1, Math.min(perRow, n));
  const cw = (w - gap * (cols - 1)) / cols;
  const rects: LaneChipRect[] = [];
  for (let i = 0; i < n; i++) {
    rects.push({ x: (i % cols) * (cw + gap), y: Math.floor(i / cols) * (h + gap), w: cw, h });
  }
  const rows = Math.ceil(n / cols);
  return { rects, total: rows === 0 ? 0 : rows * h + (rows - 1) * gap };
}
