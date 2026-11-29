/**
 * Freeplay round generator + RBE budget helpers (P2-02). Pure and seeded: the same
 * (units, round, rules, seed) always gives the same RoundDef, so a restored freeplay match
 * regenerates identical rounds. Every number comes from `rules.roundgen` (src/data/rules.ts).
 *
 * Wiring (the game layer, for freeplay):
 *   const gen = createRoundGenerator(content.units);
 *   createWorld({ ..., roundGenerator: gen }, seed);
 * The world asks it only for rounds past the authored set (src/sim/world.ts `roundFor`), and
 * applies the freeplay HP / speed / pop-income scaling itself by round number
 * (src/sim/rounds.ts `roundScaling`), so generated rounds hold plain unit counts.
 *
 * Algorithm for round r:
 *   budget = rbeBudget(r, rules); groups g ∈ [groupsMin, groupsMax]; each group gets budget / g.
 *   For each group: roll its modifiers (camo/regen/flying for non-bosses, fortified for
 *   fortifiable units), then pick uniformly among the `choices` heaviest unit types whose RBE
 *   (with those modifiers) is in [share / maxCount, share], so the group can fill its share
 *   without exceeding `maxCount`; count = clamp(floor(share / rbe), 1, maxCount). A group thus
 *   spawns more than half its share and never more than it. Fallbacks: no type in the window →
 *   the heaviest type that fits (the roster is too light: the round is under budget); nothing
 *   fits at all → the lightest type, 1 of it. Each group spawns over
 *   min(durationMax, durationBase + durationPerRound × r) s; groups are interleaved by
 *   offsetting group k's delay by k/g of its spacing. Lanes are 'auto'. G6: a group of boss units
 *   spawns at most `bossSpacingMax` s apart, so a boss pack is on screen together.
 * Bosses never get camo/regen/flying (validateAll's rule), so every generated round validates.
 *
 * P5-60 special group: with `specialUnits` set, `specialShare` of the budget is held back from
 *   the regular groups and spent on one more group of a unit drawn uniformly from that list (ids
 *   not in the roster are skipped), with its own camo/regen/flying rolls; count =
 *   clamp(floor(budget × specialShare / rbe), 1, maxCount). Its draws come after the regular
 *   groups'. This is how the light Wave 5 mechanic units (Aegis, Phantom, Mender, Burrower) reach
 *   freeplay at all: the heaviest-fit rule above only ever picks units near the group's share.
 *
 * Authoring helpers (tools/round-gen.ts, balance reports): `rbeBudget`, `roundRbe`,
 * `countForBudget`. They take PARSED data (`UnitDef[]`, `RoundDef`).
 */
import type { RoundGenerator } from '@sim/content';
import { Rng } from '@sim/rng';
import { computeRbe, unitRbe } from './rbe';
import type { GameRules, ModifierKey, RoundDef, SpawnGroup, UnitDef } from './schemas';

type RoundgenRules = NonNullable<GameRules['roundgen']>;

function genRules(rules: GameRules): RoundgenRules {
  if (!rules.roundgen) throw new Error('roundgen: rules.roundgen is missing (src/data/rules.ts)');
  return rules.roundgen;
}

/** RBE budget of round r: rbeBase + rbePerRound × r + rbePerRound2 × r². */
export function rbeBudget(round: number, rules: GameRules): number {
  const g = genRules(rules);
  return g.rbeBase + g.rbePerRound * round + g.rbePerRound2 * round * round;
}

/** Total RBE a round spawns (fortified groups count their doubled HP). */
export function roundRbe(round: RoundDef, units: readonly UnitDef[]): number {
  const rbe = computeRbe(units);
  const byId = new Map(units.map((u) => [u.id, u]));
  let total = 0;
  for (const g of round.groups) {
    const u = byId.get(g.unit);
    if (!u) throw new Error(`roundRbe: unknown unit "${g.unit}"`);
    total += g.count * unitRbe(rbe, u, g.modifiers.includes('fortified'));
  }
  return total;
}

/** How many `unitId` fit in `budget` RBE (at least 1). */
export function countForBudget(
  units: readonly UnitDef[],
  unitId: string,
  budget: number,
  fortified = false,
): number {
  const u = units.find((x) => x.id === unitId);
  if (!u) throw new Error(`countForBudget: unknown unit "${unitId}"`);
  return Math.max(1, Math.floor(budget / unitRbe(computeRbe(units), u, fortified)));
}

/** A ground-only burrower (segment phase): never rolled `flying` (P5-60; Burrower is ground only). */
const burrows = (u: UnitDef): boolean => u.phase?.mode === 'segments';

/** Seed for round r: a 32-bit mix of the match seed and the round (Knuth multiplicative). */
const roundSeed = (seed: number, round: number): number =>
  (Math.imul(round, 0x9e3779b1) ^ (seed >>> 0)) >>> 0;

/** A freeplay `RoundGenerator` over this unit roster (see the header). */
export function createRoundGenerator(units: readonly UnitDef[]): RoundGenerator {
  const rbe = computeRbe(units);
  // lightest first; ties by id so the order never depends on data order
  const sorted = [...units].sort(
    (a, b) => (rbe.get(a.id) as number) - (rbe.get(b.id) as number) || (a.id < b.id ? -1 : 1),
  );
  return (round, rules, seed) => {
    const g = genRules(rules);
    const rng = new Rng(roundSeed(seed, round));
    const specials = (g.specialUnits ?? []).filter((id) => rbe.has(id));
    const specialShare = specials.length > 0 ? (g.specialShare ?? 0) : 0;
    const budget = rbeBudget(round, rules) * (1 - specialShare);
    const nGroups = rng.int(g.groupsMin, g.groupsMax + 1);
    const share = budget / nGroups;
    const duration = Math.min(g.durationMax, g.durationBase + g.durationPerRound * round);
    const groups: SpawnGroup[] = [];
    for (let k = 0; k < nGroups; k++) {
      // modifier rolls first (fixed draw order: camo, regen, flying, fortified)
      const camo = rng.chance(g.camoChance);
      const regen = rng.chance(g.regenChance);
      const flying = rng.chance(g.flyingChance);
      const fortified = rng.chance(g.fortifiedChance);
      const rbeOf = (u: UnitDef): number => unitRbe(rbe, u, fortified && u.fortifiable);
      const fits = sorted.filter((u) => rbeOf(u) <= share);
      const window = fits.filter((u) => rbeOf(u) * g.maxCount >= share);
      let unit: UnitDef;
      if (window.length > 0) {
        const top = window.slice(Math.max(0, window.length - g.choices));
        unit = top[rng.int(0, top.length)] as UnitDef;
      } else if (fits.length > 0) unit = fits[fits.length - 1] as UnitDef;
      else unit = sorted[0] as UnitDef;
      const mods: ModifierKey[] = [];
      if (!unit.boss) {
        if (camo) mods.push('camo');
        if (regen) mods.push('regen');
        if (flying && !burrows(unit)) mods.push('flying');
      }
      if (fortified && unit.fortifiable) mods.push('fortified');
      const count = Math.min(g.maxCount, Math.max(1, Math.floor(share / rbeOf(unit))));
      let spacing = count > 1 ? duration / count : 0;
      // G6: boss packs arrive together (rules.roundgen.bossSpacingMax)
      if (unit.boss && g.bossSpacingMax !== undefined && spacing > g.bossSpacingMax)
        spacing = g.bossSpacingMax;
      groups.push({
        unit: unit.id,
        count,
        spacing,
        delay: (spacing * k) / nGroups,
        modifiers: mods,
        lane: 'auto',
      });
    }
    if (specialShare > 0) {
      const id = specials[rng.int(0, specials.length)] as string;
      const unit = units.find((u) => u.id === id) as UnitDef;
      const camo = rng.chance(g.camoChance);
      const regen = rng.chance(g.regenChance);
      const flying = rng.chance(g.flyingChance);
      const mods: ModifierKey[] = [];
      if (!unit.boss) {
        if (camo) mods.push('camo');
        if (regen) mods.push('regen');
        if (flying && !burrows(unit)) mods.push('flying');
      }
      const count = Math.min(
        g.maxCount,
        Math.max(
          1,
          Math.floor((rbeBudget(round, rules) * specialShare) / unitRbe(rbe, unit, false)),
        ),
      );
      const spacing = count > 1 ? duration / count : 0;
      groups.push({
        unit: unit.id,
        count,
        spacing,
        delay: spacing / 2,
        modifiers: mods,
        lane: 'auto',
      });
    }
    return { round, groups };
  };
}
