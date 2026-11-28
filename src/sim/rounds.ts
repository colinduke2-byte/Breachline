/**
 * Round runner helpers (P2-02): which lane a spawn takes, and the per-round scaling of freeplay
 * (layer HP, unit speed, pop income). Pure and allocation-free; the world calls them.
 *
 * Round source (unchanged seam, src/sim/world.ts `roundFor`): the authored round set first, then
 * `WorldConfig.roundGenerator` for rounds past it (Freeplay; `createRoundGenerator` in
 * src/data/roundgen.ts). Scaling is NOT baked into generated rounds: it is applied here, by round
 * number, so authored rounds replayed in freeplay (Easy r41–80) scale the same way.
 *
 * Lanes (frozen semantics of `SpawnGroup.lane`, src/data/schemas.ts):
 *   flying unit          → the air lane, whatever the selector (validateAll forbids ground-N)
 *   'ground-0'/'ground-1' → that ground lane, modulo the map's ground lane count
 *   'auto' (or 'air' without flying, which validateAll forbids) → by `MapDef.laneAlternation`:
 *       unit  ground lane = cursor mod n, then the world advances `WorldState.laneCursor`
 *       group ground lane = (round - 1 + group) mod n (stateless: same after a restore)
 */
import type { GameRules, MapDef } from '@data/schemas';

/** True if this spawn consumes (and advances) the match-wide `laneCursor`. */
export function usesLaneCursor(selector: string, alternation: MapDef['laneAlternation']): boolean {
  return alternation === 'unit' && selector !== 'ground-0' && selector !== 'ground-1';
}

/**
 * Ground lane (index into `CompiledContent.lanes`) for a NON-flying spawn of group `group`
 * (0-based, in the round's group order) of round `round` (1-based). `cursor` is the world's
 * `laneCursor`; advance it afterwards iff `usesLaneCursor(...)`.
 */
export function groundLaneFor(
  selector: string,
  groundLanes: readonly number[],
  alternation: MapDef['laneAlternation'],
  round: number,
  group: number,
  cursor: number,
): number {
  const n = groundLanes.length;
  let k: number;
  if (selector === 'ground-0') k = 0;
  else if (selector === 'ground-1') k = 1 % n;
  else if (alternation === 'group') k = (round - 1 + group) % n;
  else k = cursor % n;
  return groundLanes[k] as number;
}

/** Per-round multipliers (written into a caller-owned object; no allocation). */
export interface RoundScaling {
  /** Layer HP multiplier (on top of the rules' `unitHpMul`). */
  hpMul: number;
  /** Unit speed multiplier. */
  speedMul: number;
  /** Cash per popped layer. */
  popCash: number;
}

export const neutralScaling = (rules: GameRules): RoundScaling => ({
  hpMul: 1,
  speedMul: 1,
  popCash: rules.cashPerLayer,
});

/**
 * Freeplay scaling for `round` (PLAN §1.2, §1.8; numbers in `rules.freeplay`). Outside freeplay,
 * and up to the difficulty's `finalRound`, everything is neutral. With k = round − finalRound:
 *   hpMul    = 1 + hpScalePerRound × k
 *   speedMul = 1 + speedScalePerRound × k
 * Pop income: × `popIncomeMul` once round > `popIncomeDropRound` (in freeplay only).
 */
export function roundScaling(
  rules: GameRules,
  round: number,
  finalRound: number,
  freeplay: boolean,
  out: RoundScaling,
): RoundScaling {
  const fp = rules.freeplay;
  const k = freeplay && round > finalRound ? round - finalRound : 0;
  out.hpMul = 1 + fp.hpScalePerRound * k;
  out.speedMul = 1 + fp.speedScalePerRound * k;
  out.popCash =
    freeplay && round > fp.popIncomeDropRound
      ? rules.cashPerLayer * fp.popIncomeMul
      : rules.cashPerLayer;
  return out;
}
