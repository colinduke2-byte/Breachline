/**
 * REFERENCE EXAMPLE: freeplay rounds past the authored set (src/data/roundgen.ts).
 *
 *   import { createRoundGenerator } from '@data/roundgen';
 *   const world = createWorld(
 *     { content, mapId, difficultyId, roundGenerator: createRoundGenerator(content.units) },
 *     seed,
 *   );
 *
 * The generator is pure and seeded (same units, round, rules and seed ⇒ same RoundDef), so a
 * restored match regenerates identical rounds. Its numbers are `rules.roundgen`; the freeplay
 * HP / speed / pop-income scaling is `rules.freeplay` and is applied by the world by round
 * number (src/sim/rounds.ts), not baked into the generated rounds.
 *
 * Authoring helpers for hand-made rounds (tools/round-gen.ts):
 *   rbeBudget(round, rules)                 the budget curve at that round
 *   roundRbe(roundDef, units)               what a round actually spawns
 *   countForBudget(units, 'striker', 300)   how many fit a budget
 */
import { createRoundGenerator, rbeBudget, roundRbe } from '../roundgen';
import { rules } from '../rules';
import { UnitDefSchema, type RoundDef } from '../schemas';
import { exampleModifierUnits } from './units-modifiers';
import { exampleUnits } from './units-basic';

/** The example roster, parsed (the generator takes parsed `UnitDef`s). */
const units = UnitDefSchema.array().parse([...exampleUnits, ...exampleModifierUnits]);

/** A generator over the example roster. */
export const exampleFreeplayGenerator = createRoundGenerator(units);

/** Round 81 for seed 1, and how its RBE compares with the budget (for docs and tests). */
export function exampleFreeplayRound(seed = 1): { round: RoundDef; rbe: number; budget: number } {
  const round = exampleFreeplayGenerator(81, rules, seed);
  return { round, rbe: roundRbe(round, units), budget: rbeBudget(81, rules) };
}
