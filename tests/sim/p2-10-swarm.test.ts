import { describe, expect, it } from 'vitest';
import { computeRbe, unitRbe } from '@data/rbe';
import { RoundSetSchema, UnitDefSchema, type RoundDef } from '@data/schemas';
import { standardContent, standardRounds, units } from '@data/standard';
import { validateAll } from '@data/validate';

const defs = units.map((u) => UnitDefSchema.parse(u));
const byId = new Map(defs.map((u) => [u.id, u]));
const rbe = computeRbe(defs);
const rounds: RoundDef[] = RoundSetSchema.parse(standardRounds).rounds;

const roundRbe = (r: RoundDef): number =>
  r.groups.reduce(
    (a, g) => a + g.count * unitRbe(rbe, byId.get(g.unit)!, g.modifiers.includes('fortified')),
    0,
  );
const hasBoss = (r: RoundDef): boolean => r.groups.some((g) => byId.get(g.unit)!.boss);
const roundsWith = (pred: (g: RoundDef['groups'][number]) => boolean): number[] =>
  rounds.filter((r) => r.groups.some(pred)).map((r) => r.round);
const first = (pred: (g: RoundDef['groups'][number]) => boolean): number =>
  roundsWith(pred)[0] ?? Infinity;

describe('P2-10 roster (PLAN 1.3)', () => {
  it('validateAll passes with the full 80 rounds', () => {
    const r = validateAll(standardContent, { partial: false });
    expect(r.errors).toEqual([]);
    expect(rounds).toHaveLength(80);
  });

  it('matches the PLAN table: children, speeds, immunities, HP, fortifiable, colors', () => {
    const row = (id: string) => {
      const u = byId.get(id)!;
      return [u.speed, u.immunities, u.children.map((c) => `${c.count}x${c.unit}`), u.hp];
    };
    expect(row('racer')).toEqual([3.2, [], ['1xstriker'], 1]);
    expect(row('swarmer')).toEqual([3.5, [], ['1xracer'], 1]);
    expect(row('void')).toEqual([1.8, ['blast'], ['2xswarmer'], 1]);
    expect(row('cryo')).toEqual([2, ['cryo'], ['2xswarmer'], 1]);
    expect(row('hybrid')).toEqual([1.8, ['blast', 'cryo'], ['1xvoid', '1xcryo'], 1]);
    expect(row('plated')).toEqual([1, ['kinetic'], ['2xvoid'], 1]);
    expect(row('prism')).toEqual([2.2, [], ['2xhybrid'], 1]);
    expect(row('bulwark')).toEqual([2.5, [], ['2xprism'], 10]);
    expect(row('carrier')).toEqual([1, [], ['4xbulwark'], 200]);
    expect(row('dreadnought')).toEqual([0.25, [], ['4xcarrier'], 700]);
    expect(row('titan')).toEqual([0.18, [], ['4xdreadnought'], 4000]);
    for (const id of ['bulwark', 'carrier', 'dreadnought', 'titan']) {
      expect(byId.get(id)!.fortifiable).toBe(true);
    }
    for (const id of ['carrier', 'dreadnought', 'titan']) expect(byId.get(id)!.boss).toBe(true);
    // the PLAN 1.3 bosses come first; Wave 5 bosses are appended after them (P5-14 hive-queen)
    expect(
      defs
        .filter((u) => u.boss)
        .map((u) => u.id)
        .slice(0, 3),
    ).toEqual(['carrier', 'dreadnought', 'titan']);
    expect(new Set(defs.map((u) => u.layerColor)).size).toBe(defs.length);
  });

  it('derived RBE per unit', () => {
    // Only the original Swarm roster: Wave 5 units (aegis, phantom, ...) have their own tests.
    const swarm = (ids: string[]) => Object.fromEntries(ids.map((id) => [id, rbe.get(id)]));
    expect(
      swarm([
        'spark',
        'drone',
        'striker',
        'racer',
        'swarmer',
        'void',
        'cryo',
        'hybrid',
        'plated',
        'prism',
        'bulwark',
        'carrier',
        'dreadnought',
        'titan',
      ]),
    ).toEqual({
      spark: 1,
      drone: 2,
      striker: 3,
      racer: 4,
      swarmer: 5,
      void: 11,
      cryo: 11,
      hybrid: 23,
      plated: 23,
      prism: 47,
      bulwark: 104,
      carrier: 616,
      dreadnought: 3164,
      titan: 16656,
    });
  });

  it('every unit has a unique visual key unit-<id>', () => {
    for (const u of defs) expect(u.visualKey).toBe(`unit-${u.id}`);
    expect(new Set(defs.map((u) => u.visualKey)).size).toBe(defs.length);
  });
});

describe('P2-10 rounds 1-80', () => {
  it('prints the RBE table', () => {
    const rows = rounds.map((r) => `r${r.round}: ${roundRbe(r)}`);
    console.log(`RBE per round\n${rows.join('\n')}`);
    expect(rows).toHaveLength(80);
  });

  it('RBE is monotone-ish: no round < 70% of the previous, except right after a boss round', () => {
    for (let i = 1; i < rounds.length; i++) {
      const prev = rounds[i - 1]!;
      const cur = rounds[i]!;
      if (hasBoss(prev) || hasBoss(cur)) continue;
      expect(roundRbe(cur), `r${cur.round} vs r${prev.round}`).toBeGreaterThanOrEqual(
        0.7 * roundRbe(prev),
      );
    }
  });

  it('rounds 1-14 only use Spark..Swarmer, with no modifiers', () => {
    const basic = new Set(['spark', 'drone', 'striker', 'racer', 'swarmer']);
    for (const r of rounds.slice(0, 14)) {
      for (const g of r.groups) {
        expect(basic.has(g.unit), `r${r.round} ${g.unit}`).toBe(true);
        expect(g.modifiers, `r${r.round}`).toEqual([]);
        expect(g.lane).toBe('auto');
      }
    }
  });

  it('flying first appears at r15, on the air lane', () => {
    expect(first((g) => g.modifiers.includes('flying'))).toBe(15);
    for (const r of rounds) {
      for (const g of r.groups) {
        if (g.modifiers.includes('flying')) expect(g.lane).toBe('air');
        else expect(g.lane).not.toBe('air');
      }
    }
  });

  it('camo r22, void r24, regen r25, plated r28 first appear exactly then', () => {
    expect(first((g) => g.modifiers.includes('camo'))).toBe(22);
    expect(first((g) => g.unit === 'void')).toBe(24);
    expect(first((g) => g.modifiers.includes('regen'))).toBe(25);
    expect(first((g) => g.unit === 'plated')).toBe(28);
    // ...and the milestone round holds a meaningful amount of the new thing.
    const r = (n: number) => rounds[n - 1]!;
    const total = (n: number, pred: (g: RoundDef['groups'][number]) => boolean) =>
      r(n)
        .groups.filter(pred)
        .reduce((a, g) => a + g.count, 0);
    expect(total(15, (g) => g.modifiers.includes('flying'))).toBeGreaterThanOrEqual(6);
    expect(total(22, (g) => g.modifiers.includes('camo'))).toBeGreaterThanOrEqual(8);
    expect(total(24, (g) => g.unit === 'void')).toBeGreaterThanOrEqual(6);
    expect(total(25, (g) => g.modifiers.includes('regen'))).toBeGreaterThanOrEqual(10);
    expect(total(28, (g) => g.unit === 'plated')).toBeGreaterThanOrEqual(4);
  });

  it('bosses: Carrier r40, Dreadnought r60, Titan r80, never earlier, no camo/regen/flying', () => {
    expect(first((g) => g.unit === 'carrier')).toBe(40);
    expect(first((g) => g.unit === 'dreadnought')).toBe(60);
    expect(first((g) => g.unit === 'titan')).toBe(80);
    expect(rounds[39]!.groups.some((g) => g.unit === 'carrier')).toBe(true);
    expect(rounds[59]!.groups.some((g) => g.unit === 'dreadnought')).toBe(true);
    expect(rounds[79]!.groups.some((g) => g.unit === 'titan')).toBe(true);
    for (const r of rounds) {
      for (const g of r.groups) {
        if (byId.get(g.unit)!.boss) {
          expect(g.modifiers.filter((m) => m !== 'fortified')).toEqual([]);
        }
      }
    }
    // Titan only on r80.
    expect(roundsWith((g) => g.unit === 'titan')).toEqual([80]);
  });

  it('later units appear no earlier than their milestones (cryo, hybrid, prism, bulwark)', () => {
    expect(first((g) => g.unit === 'cryo')).toBe(27);
    expect(first((g) => g.unit === 'hybrid')).toBeGreaterThanOrEqual(31);
    expect(first((g) => g.unit === 'prism')).toBeGreaterThanOrEqual(36);
    expect(first((g) => g.unit === 'bulwark')).toBeGreaterThanOrEqual(38);
  });

  it('round lengths (spawn window) stay in a sane band', () => {
    for (const r of rounds) {
      const end = Math.max(...r.groups.map((g) => g.delay + (g.count - 1) * g.spacing));
      expect(end, `r${r.round}`).toBeLessThanOrEqual(95);
      if (!hasBoss(r)) expect(end, `r${r.round}`).toBeGreaterThanOrEqual(10);
    }
  });
});
