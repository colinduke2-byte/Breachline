/**
 * P5-60: the Wave 5 units in the standard rounds (tools/round-gen.ts) and in freeplay
 * (src/data/roundgen.ts). Debuts: Aegis r30, Phantom r34, Mender r39, Burrower r42; the Hive Queen
 * is a milestone boss at r50 and r70, alongside (not instead of) the Carrier / Dreadnought / Titan
 * rounds. Every number checked here is derived from the committed round file.
 */
import { describe, expect, it } from 'vitest';
import { createRoundGenerator } from '@data/roundgen';
import { rules } from '@data/rules';
import { RoundSetSchema, UnitDefSchema, type RoundDef } from '@data/schemas';
import { computeRbe } from '@data/rbe';
import { standardRounds } from '@data/standard';
import { units } from '@data/units';

const parsedUnits = units.map((u) => UnitDefSchema.parse(u));
const rounds: RoundDef[] = RoundSetSchema.parse(standardRounds).rounds;
const at = (n: number): RoundDef => rounds[n - 1]!;
const has = (n: number, unit: string): boolean => at(n).groups.some((g) => g.unit === unit);
const countOf = (n: number, unit: string): number =>
  at(n)
    .groups.filter((g) => g.unit === unit)
    .reduce((a, g) => a + g.count, 0);
const firstRound = (unit: string): number => rounds.find((r) => has(r.round, unit))?.round ?? 0;
const rbeTable = computeRbe(parsedUnits);
const hpOf = (id: string): number => parsedUnits.find((u) => u.id === id)!.hp;
const total = (r: RoundDef): number =>
  r.groups.reduce(
    (a, g) =>
      a +
      g.count * (rbeTable.get(g.unit)! + (g.modifiers.includes('fortified') ? hpOf(g.unit) : 0)),
    0,
  );

describe('P5-60 Wave 5 units in the standard rounds', () => {
  it('debut where the card places them, with a visible group', () => {
    expect(firstRound('aegis')).toBe(30);
    expect(countOf(30, 'aegis')).toBeGreaterThanOrEqual(4);
    expect(firstRound('phantom')).toBe(34);
    expect(countOf(34, 'phantom')).toBeGreaterThanOrEqual(5);
    expect(firstRound('mender')).toBe(39);
    expect(countOf(39, 'mender')).toBeGreaterThanOrEqual(2);
    expect(firstRound('burrower')).toBe(42);
    expect(countOf(42, 'burrower')).toBeGreaterThanOrEqual(3);
  });

  it('Easy (final r40) meets Aegis, Phantom and Mender; Medium and Hard meet all four', () => {
    const upTo = (n: number): Set<string> =>
      new Set(rounds.filter((r) => r.round <= n).flatMap((r) => r.groups.map((g) => g.unit)));
    for (const u of ['aegis', 'phantom', 'mender']) expect(upTo(40).has(u), u).toBe(true);
    for (const u of ['aegis', 'phantom', 'mender', 'burrower', 'hive-queen'])
      expect(upTo(60).has(u), u).toBe(true);
  });

  it('keep appearing after their debut (each in most rounds from r55)', () => {
    const late = rounds.filter((r) => r.round >= 55);
    for (const u of ['aegis', 'phantom', 'burrower'])
      expect(late.filter((r) => has(r.round, u)).length, u).toBeGreaterThanOrEqual(
        late.length * 0.7,
      );
    expect(late.filter((r) => has(r.round, 'mender')).length).toBeGreaterThanOrEqual(
      late.length * 0.4,
    );
  });

  it('the Hive Queen is a milestone at r50 and r70 (and a fortified pair at r76), alongside the classic bosses', () => {
    const queens = rounds.filter((r) => has(r.round, 'hive-queen')).map((r) => r.round);
    expect(queens).toEqual([50, 60, 70, 76]); // G6: a Queen joins the r60 Dreadnought
    expect(countOf(70, 'dreadnought')).toBe(2);
    expect(countOf(78, 'dreadnought')).toBe(4); // r78: the Titan's core, bunched
    for (const [n, boss] of [
      [40, 'carrier'],
      [60, 'dreadnought'],
      [80, 'titan'],
    ] as const)
      expect(has(n, boss), `r${n} ${boss}`).toBe(true);
  });

  it('a debut does not push its generated round far over the old budget', () => {
    // Old (pre-P5-60) RBE of the generated debut rounds; introMin is paid for by the other groups.
    const before: Record<number, number> = { 30: 434, 39: 822, 42: 795 };
    for (const [n, old] of Object.entries(before))
      expect(total(at(Number(n))), `r${n}`).toBeLessThanOrEqual(old * 1.25);
  });

  it('Burrowers are ground units in every round (they never fly)', () => {
    for (const r of rounds)
      for (const g of r.groups)
        if (g.unit === 'burrower')
          expect(g.modifiers.includes('flying'), `r${r.round}`).toBe(false);
  });
});

describe('P5-60 Wave 5 units in freeplay', () => {
  it('the freeplay generator (roster-driven) sends every Wave 5 unit within r81-160', () => {
    const gen = createRoundGenerator(parsedUnits);
    const seen = new Set<string>();
    for (let seed = 1; seed <= 3; seed++)
      for (let r = 81; r <= 160; r++) for (const g of gen(r, rules, seed).groups) seen.add(g.unit);
    for (const u of ['aegis', 'phantom', 'mender', 'burrower', 'hive-queen'])
      expect(seen.has(u), u).toBe(true);
  });
});

describe('P5-60 freeplay special group', () => {
  const gen = createRoundGenerator(parsedUnits);
  it('adds one special group per round, never a flying Burrower, deterministically', () => {
    for (let r = 81; r <= 120; r++) {
      const a = gen(r, rules, 7);
      expect(a).toEqual(gen(r, rules, 7));
      const last = a.groups[a.groups.length - 1]!;
      expect(rules.roundgen!.specialUnits).toContain(last.unit);
      if (last.unit === 'burrower') expect(last.modifiers).not.toContain('flying');
    }
  });

  it('without specialUnits the generator is the pre-P5-60 one (no extra group)', () => {
    const plain = { ...rules, roundgen: { ...rules.roundgen!, specialUnits: undefined } };
    for (let r = 81; r <= 90; r++)
      for (const g of gen(r, plain, 3).groups)
        expect(['aegis', 'phantom', 'mender', 'burrower']).not.toContain(g.unit);
  });
});
