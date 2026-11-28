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
 *       unit  unit j of group g in round r: ground lane = (phase + r - 1 + g + j) mod n   (P4-04)
 *       group ground lane = (round - 1 + group) mod n (stateless: same after a restore)
 *
 * P4-04 (fair 'unit' alternation). Before P4-04 'unit' was a match-wide round-robin
 * (`WorldState.laneCursor` mod n), so with even group counts every group's first unit took
 * `ground-0`, one spacing ahead of its twin; `first`-targeting towers covering both lanes kept
 * picking the `ground-0` twin and `ground-1` leaked 1.3–2× more on Rimeholm. Now units still
 * alternate within a group (A, B, A, B, …), but the lane that LEADS rotates with every group and
 * round, and `phase` (`lanePhase(seed, n)` = seed mod n, fixed per match) shifts the whole pattern per seed, so
 * a given round's lone boss is not always on the same lane. Stateless like 'group' (same after a
 * restore). `laneCursor` is still advanced (snapshot shape unchanged) but no longer read.
 * One ground lane: always lane 0, no RNG used, so single-lane maps are unchanged.
 */
import type { DifficultyDef, GameRules, MapDef } from '@data/schemas';

/** True if this spawn consumes (and advances) the match-wide `laneCursor`. */
export function usesLaneCursor(selector: string, alternation: MapDef['laneAlternation']): boolean {
  return alternation === 'unit' && selector !== 'ground-0' && selector !== 'ground-1';
}

// P4-04
/**
 * Per-match lane phase in [0, n): seed mod n, so consecutive seeds (balance runs use 1..N)
 * alternate the phase exactly. No RNG state is consumed. 0 when n <= 1.
 */
export function lanePhase(seed: number, n: number): number {
  return n <= 1 ? 0 : (seed >>> 0) % n;
}
// end P4-04

/**
 * Ground lane (index into `CompiledContent.lanes`) for a NON-flying spawn: unit `index`
 * (0-based, within its group) of group `group` (0-based, in the round's group order) of round
 * `round` (1-based). `phase` is the match's `lanePhase` (P4-04; 'unit' alternation only).
 */
export function groundLaneFor(
  selector: string,
  groundLanes: readonly number[],
  alternation: MapDef['laneAlternation'],
  round: number,
  group: number,
  index: number,
  phase = 0,
): number {
  const n = groundLanes.length;
  let k: number;
  if (selector === 'ground-0') k = 0;
  else if (selector === 'ground-1') k = 1 % n;
  else if (alternation === 'group') k = (round - 1 + group) % n;
  else k = (phase + round - 1 + group + index) % n; // P4-04
  return groundLanes[k] as number;
}

// P4-04
/**
 * Spawn count of a round group under the map's round pressure (`MapDef.roundPressure`, per
 * difficulty, default 1): round(count × pressure), at least 1. `pressure === 1` returns `count`
 * unchanged, so maps without the knob are byte-identical. Applied to authored and generated
 * rounds alike; spacing and delay are kept, so a lower pressure also ends the group sooner.
 */
export function pressuredCount(count: number, pressure: number): number {
  if (pressure === 1) return count;
  const c = Math.round(count * pressure);
  return c > 1 ? c : 1;
}

/** The map's round pressure for `difficultyId` (1 when the map has none for it). */
export function roundPressureFor(map: MapDef, difficultyId: string): number {
  return map.roundPressure?.[difficultyId] ?? 1;
}
// end P4-04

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
 * Per-round scaling for `round` (PLAN §1.2, §1.8; numbers in `rules.freeplay` and the
 * difficulty's optional `lateScaling`). Two additive parts:
 *   late     (G4-fix-balance-2, any mode) with j = min(round, finalRound) − late.fromRound, j > 0:
 *            hp + late.hpPerRound × j, speed + late.speedPerRound × j (held at its finalRound
 *            value past the final round, so freeplay continues from where the match ended)
 *   freeplay with k = round − finalRound (freeplay only, round > finalRound):
 *            hp + hpScalePerRound × k, speed + speedScalePerRound × k
 *   hpMul = 1 + late hp + freeplay hp; speedMul likewise.
 * Pop income: × `popIncomeMul` once round > `popIncomeDropRound` (in freeplay only), and
 * × `late.popCashMul` (default 1) once round > `late.fromRound`. Without `late`, rounds up to
 * `finalRound` are neutral.
 */
export function roundScaling(
  rules: GameRules,
  round: number,
  finalRound: number,
  freeplay: boolean,
  out: RoundScaling,
  late?: DifficultyDef['lateScaling'],
): RoundScaling {
  const fp = rules.freeplay;
  const k = freeplay && round > finalRound ? round - finalRound : 0;
  const j = late ? Math.max(0, (round < finalRound ? round : finalRound) - late.fromRound) : 0;
  out.hpMul = 1 + fp.hpScalePerRound * k + (late ? late.hpPerRound * j : 0);
  out.speedMul = 1 + fp.speedScalePerRound * k + (late ? late.speedPerRound * j : 0);
  const lateCash = late && round > late.fromRound ? (late.popCashMul ?? 1) : 1;
  out.popCash =
    (freeplay && round > fp.popIncomeDropRound
      ? rules.cashPerLayer * fp.popIncomeMul
      : rules.cashPerLayer) * lateCash;
  return out;
}
