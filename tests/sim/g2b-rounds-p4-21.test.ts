/** P4-21: air/camo/regen walls and the late Hard ease (tools/round-gen.ts). */
import { describe, expect, it } from 'vitest';
import { RoundSetSchema, UnitDefSchema, type RoundDef } from '@data/schemas';
import { computeRbe } from '@data/rbe';
import { standardRounds } from '@data/standard';
import { units } from '@data/units';

const rounds: RoundDef[] = RoundSetSchema.parse(standardRounds).rounds;
const at = (n: number): RoundDef => rounds[n - 1]!;
type G = RoundDef['groups'][number];
const rbeTable = computeRbe(units.map((u) => UnitDefSchema.parse(u)));
const hpOf = (id: string): number => UnitDefSchema.parse(units.find((u) => u.id === id)!).hp;
const groupRbe = (g: G): number =>
  g.count * (rbeTable.get(g.unit)! + (g.modifiers.includes('fortified') ? hpOf(g.unit) : 0));
const total = (r: RoundDef): number => r.groups.reduce((a, g) => a + groupRbe(g), 0);
const share = (r: RoundDef, mod: 'flying' | 'regen' | 'camo'): number =>
  r.groups.filter((g) => g.modifiers.includes(mod)).reduce((a, g) => a + groupRbe(g), 0) / total(r);
const BOSS = new Set(['carrier', 'dreadnought', 'titan']);
const isBoss = (r: RoundDef): boolean => r.groups.some((g) => BOSS.has(g.unit));
const handAuthored = new Set([15, 17, 19, 22, 24, 25, 27, 28, 31, 34, 36, 38, 45, 50, 56, 66, 72]);
const generated = rounds.filter((r) => r.round >= 15 && !isBoss(r) && !handAuthored.has(r.round));

describe('P4-21 round walls', () => {
  it('flying share of every generated round is capped (about 35% before r40, 40% from r40, rounding slack)', () => {
    for (const r of generated)
      expect(share(r, 'flying'), `r${r.round}`).toBeLessThanOrEqual(r.round < 40 ? 0.4 : 0.45);
  });

  it('regen share of every generated round is capped (about 40% before r40, 36% from r40, rounding slack)', () => {
    for (const r of generated)
      expect(share(r, 'regen'), `r${r.round}`).toBeLessThanOrEqual(r.round < 40 ? 0.45 : 0.42);
  });

  it('r54 (air theme) no longer sends 100+ flying Swarmers; r64 no longer 46 flying Hybrids', () => {
    const flyingUnits = (n: number, unit: string): number =>
      at(n)
        .groups.filter((g) => g.modifiers.includes('flying') && g.unit === unit)
        .reduce((a, g) => a + g.count, 0);
    expect(flyingUnits(54, 'swarmer')).toBeLessThanOrEqual(80);
    expect(flyingUnits(64, 'hybrid')).toBeLessThanOrEqual(30);
    expect(flyingUnits(64, 'prism')).toBeLessThanOrEqual(15);
  });

  it('r63 (regen Plated theme) has at most 15 regen Plated', () => {
    const n = at(63)
      .groups.filter((g) => g.unit === 'plated' && g.modifiers.includes('regen'))
      .reduce((a, g) => a + g.count, 0);
    expect(n).toBeLessThanOrEqual(15);
  });

  it('late rounds are eased: r61-r79 non-boss rounds carry less RBE than the pre-P4-21 table', () => {
    // Pre-P4-21 authored RBE (baseline.md content hash f38f7f40) for generated late rounds.
    const before: Record<number, number> = {
      61: 1957,
      62: 2541,
      63: 2862,
      64: 3159,
      67: 3662,
      68: 3965,
      69: 4162,
      71: 3863,
      73: 5494,
      75: 5116,
      // r76 left this list in P5-60: it is a boss round now (two fortified Hive Queens).
      77: 7272,
      79: 6635,
    };
    for (const [n, old] of Object.entries(before))
      expect(total(at(Number(n))), `r${n}`).toBeLessThan(old);
  });

  it('keeps the milestone anchors and the frozen r11-14 rounds', () => {
    expect(at(14).groups.map((g) => g.unit)).toEqual([
      'spark',
      'drone',
      'striker',
      'racer',
      'swarmer',
    ]);
    expect(at(22).groups.some((g) => g.modifiers.includes('camo'))).toBe(true);
    expect(at(25).groups.some((g) => g.modifiers.includes('regen'))).toBe(true);
    expect(at(40).groups.some((g) => g.unit === 'carrier')).toBe(true);
    expect(at(60).groups.some((g) => g.unit === 'dreadnought')).toBe(true);
    expect(at(80).groups.some((g) => g.unit === 'titan')).toBe(true);
  });
});
