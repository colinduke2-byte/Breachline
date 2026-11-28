/** G2b-F3: rounds 15-80 must vary in density and composition (not one 1.6 s template). */
import { describe, expect, it } from 'vitest';
import { RoundSetSchema, type RoundDef } from '@data/schemas';
import { computeRbe } from '@data/rbe';
import { UnitDefSchema } from '@data/schemas';
import { standardRounds } from '@data/standard';
import { units } from '@data/units';

const rounds: RoundDef[] = RoundSetSchema.parse(standardRounds).rounds;
type G = RoundDef['groups'][number];
const late = rounds.filter((r) => r.round >= 15);
/** Only groups of 4+ units say anything about density. */
const packs = (r: RoundDef): G[] => r.groups.filter((g) => g.count >= 4);
const allPacks = late.flatMap(packs);
const rbeTable = computeRbe(units.map((u) => UnitDefSchema.parse(u)));
const hpOf = (id: string): number => UnitDefSchema.parse(units.find((u) => u.id === id)!).hp;
/** Real RBE of a group (a fortified unit adds its own hp as an extra layer). */
const groupRbe = (g: G): number =>
  g.count * (rbeTable.get(g.unit)! + (g.modifiers.includes('fortified') ? hpOf(g.unit) : 0));
const unitRbe = (r: RoundDef): number => r.groups.reduce((a, g) => a + groupRbe(g), 0);
const BOSS_UNITS = new Set(['carrier', 'dreadnought', 'titan']);
const isBossRound = (r: RoundDef): boolean => r.groups.some((g) => BOSS_UNITS.has(g.unit));
const camoShare = (r: RoundDef): number =>
  r.groups.filter((g) => g.modifiers.includes('camo')).reduce((a, g) => a + groupRbe(g), 0) /
  unitRbe(r);
const end = (r: RoundDef): number =>
  Math.max(...r.groups.map((g) => g.delay + (g.count - 1) * g.spacing));

describe('G2b-F3 round variety (15-80)', () => {
  it('prints the spacing table', () => {
    const rows = late.map((r) => {
      const sp = packs(r).map((g) => g.spacing);
      const flying = r.groups.filter((g) => g.lane === 'air').length;
      return `r${r.round}: groups ${r.groups.length}, spacing ${Math.min(...sp)}..${Math.max(...sp)}, air groups ${flying}, spawn end ${end(r).toFixed(1)}s`;
    });
    console.log(`Spacing per round\n${rows.join('\n')}`);
    expect(rows).toHaveLength(66);
  });

  it('spacing histogram: at least 15% dense (< 0.35 s) and 15% spread (> 1.2 s) groups', () => {
    const dense = allPacks.filter((g) => g.spacing < 0.35).length / allPacks.length;
    const spread = allPacks.filter((g) => g.spacing > 1.2).length / allPacks.length;
    console.log(
      `dense ${(dense * 100).toFixed(0)}%, spread ${(spread * 100).toFixed(0)}% of ${allPacks.length} groups`,
    );
    expect(dense).toBeGreaterThanOrEqual(0.15);
    expect(spread).toBeGreaterThanOrEqual(0.15);
  });

  it('no single spacing value dominates (the old 1.6 s clamp)', () => {
    const counts = new Map<number, number>();
    for (const g of allPacks) counts.set(g.spacing, (counts.get(g.spacing) ?? 0) + 1);
    expect(Math.max(...counts.values()) / allPacks.length).toBeLessThan(0.1);
  });

  it('every 5 rounds contain a dense rush (spacing < 0.4 s, 6+ units)', () => {
    for (let from = 15; from <= 80; from += 5) {
      const block = late.filter((r) => r.round >= from && r.round < from + 5);
      const rush = block.some((r) => r.groups.some((g) => g.count >= 6 && g.spacing < 0.4));
      expect(rush, `rounds ${from}-${from + 4}`).toBe(true);
    }
  });

  it('every 10 rounds use at least 12 distinct spacing values', () => {
    for (let from = 20; from <= 70; from += 10) {
      const block = late.filter((r) => r.round >= from && r.round < from + 10);
      const vals = new Set(block.flatMap((r) => r.groups.map((g) => g.spacing)));
      expect(vals.size, `rounds ${from}-${from + 9}`).toBeGreaterThanOrEqual(12);
    }
  });

  it('adjacent rounds are not clones: composition differs round to round', () => {
    const sig = (r: RoundDef): string =>
      r.groups.map((g) => `${g.unit}/${g.modifiers.join('+')}/${g.count}/${g.spacing}`).join('|');
    for (let i = 1; i < late.length; i++) {
      expect(sig(late[i]!), `r${late[i]!.round}`).not.toBe(sig(late[i - 1]!));
    }
  });

  it('mixed-lane flying waves: at least 12 rounds have both air and ground groups', () => {
    const mixed = late.filter(
      (r) => r.groups.some((g) => g.lane === 'air') && r.groups.some((g) => g.lane !== 'air'),
    );
    expect(mixed.length).toBeGreaterThanOrEqual(12);
  });

  it('camo share (of RBE) is capped: <= 35% before r40, <= 50% from r40 (G2b delta N1)', () => {
    for (const r of late) {
      const cap = r.round < 40 ? 0.35 : 0.5;
      expect(camoShare(r), `r${r.round}`).toBeLessThanOrEqual(cap);
    }
  });

  it('camo ramps in: a camo round never has more than 2x the share of any earlier camo round (before r40)', () => {
    let peak = 0;
    for (const r of late.filter((x) => x.round < 40)) {
      const sh = camoShare(r);
      if (sh === 0) continue;
      if (peak > 0) expect(sh, `r${r.round}`).toBeLessThanOrEqual(peak * 2);
      peak = Math.max(peak, sh);
    }
    expect(peak).toBeGreaterThan(0);
  });

  it('theme rounds still exist: camo rounds with 25%+ of RBE, regen rounds with 45%+ of units', () => {
    const regenShare = (r: RoundDef): number => {
      const total = r.groups.reduce((a, g) => a + g.count, 0);
      return (
        r.groups.filter((g) => g.modifiers.includes('regen')).reduce((a, g) => a + g.count, 0) /
        total
      );
    };
    expect(late.filter((r) => r.round > 25 && camoShare(r) >= 0.25).length).toBeGreaterThanOrEqual(
      3,
    );
    expect(late.filter((r) => r.round > 25 && regenShare(r) >= 0.45).length).toBeGreaterThanOrEqual(
      3,
    );
  });

  it('breather: the round after a boss round (not itself a boss round) has less RBE than the boss round', () => {
    let checked = 0;
    for (const r of late) {
      if (!isBossRound(r)) continue;
      const next = rounds[r.round]; // index r.round is round r.round + 1
      if (!next || isBossRound(next)) continue;
      checked++;
      expect(unitRbe(next), `r${next.round} after boss r${r.round}`).toBeLessThan(unitRbe(r));
      expect(end(next)).toBeLessThanOrEqual(95);
    }
    expect(checked).toBeGreaterThanOrEqual(8);
  });

  it('pacing: spawn windows stay inside PLAN 1.10, boss rounds not exempt (N2)', () => {
    for (const r of late) {
      expect(end(r), `r${r.round}`).toBeGreaterThanOrEqual(r.round <= 14 ? 10 : 15);
      expect(end(r), `r${r.round}`).toBeLessThanOrEqual(75);
    }
    for (const r of late.filter((x) => x.round >= 40 && x.round <= 60))
      expect(end(r), `r${r.round}`).toBeGreaterThanOrEqual(35);
    for (const n of [40, 50, 56, 60, 72, 80])
      expect(end(rounds[n - 1]!), `milestone r${n}`).toBeGreaterThanOrEqual(45);
    for (const n of [22, 24, 25, 28])
      expect(end(rounds[n - 1]!), `debut r${n}`).toBeGreaterThanOrEqual(22);
  });

  it('r25 (regen debut) does not open with a 30-unit rush at 0.12 s', () => {
    const r25 = rounds[24]!;
    expect(
      Math.max(...r25.groups.filter((g) => g.spacing < 0.2).map((g) => g.count)),
    ).toBeLessThanOrEqual(15);
  });

  it('hand-authored milestone rounds keep their anchors', () => {
    const has = (n: number, pred: (g: G) => boolean): boolean => rounds[n - 1]!.groups.some(pred);
    expect(has(15, (g) => g.lane === 'air')).toBe(true);
    expect(has(22, (g) => g.modifiers.includes('camo'))).toBe(true);
    expect(has(24, (g) => g.unit === 'void')).toBe(true);
    expect(has(25, (g) => g.modifiers.includes('regen'))).toBe(true);
    expect(has(28, (g) => g.unit === 'plated')).toBe(true);
    expect(has(40, (g) => g.unit === 'carrier')).toBe(true);
    expect(has(60, (g) => g.unit === 'dreadnought')).toBe(true);
    expect(has(80, (g) => g.unit === 'titan')).toBe(true);
  });
});
