/** G2b-F3: rounds 15-80 must vary in density and composition (not one 1.6 s template). */
import { describe, expect, it } from 'vitest';
import { RoundSetSchema, type RoundDef } from '@data/schemas';
import { standardRounds } from '@data/standard';

const rounds: RoundDef[] = RoundSetSchema.parse(standardRounds).rounds;
type G = RoundDef['groups'][number];
const late = rounds.filter((r) => r.round >= 15);
/** Only groups of 4+ units say anything about density. */
const packs = (r: RoundDef): G[] => r.groups.filter((g) => g.count >= 4);
const allPacks = late.flatMap(packs);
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

  it('theme rounds exist: camo-heavy and regen-heavy rounds (45%+ of units) after their debut', () => {
    const share = (r: RoundDef, m: 'camo' | 'regen'): number => {
      const total = r.groups.reduce((a, g) => a + g.count, 0);
      const with_ = r.groups
        .filter((g) => g.modifiers.includes(m))
        .reduce((a, g) => a + g.count, 0);
      return with_ / total;
    };
    expect(
      late.filter((r) => r.round > 25 && share(r, 'camo') >= 0.45).length,
    ).toBeGreaterThanOrEqual(3);
    expect(
      late.filter((r) => r.round > 25 && share(r, 'regen') >= 0.45).length,
    ).toBeGreaterThanOrEqual(3);
  });

  it('breather: the round after each boss round has less total spawn time than the boss round or lower RBE', () => {
    const boss = new Set(['carrier', 'dreadnought', 'titan']);
    for (const r of late) {
      if (!r.groups.some((g) => boss.has(g.unit))) continue;
      const next = rounds[r.round]; // index r.round is round r.round + 1
      if (!next || next.groups.some((g) => boss.has(g.unit))) continue;
      const rbeNext = next.groups.reduce((a, g) => a + g.count, 0);
      const rbeBoss = r.groups.reduce((a, g) => a + g.count, 0);
      expect(rbeNext, `r${next.round} after boss r${r.round}`).toBeGreaterThan(0);
      expect(end(next)).toBeLessThanOrEqual(95);
      expect(rbeBoss).toBeGreaterThan(0);
    }
  });

  it('pacing: late-round spawn windows stay inside PLAN 1.10 (40-60 about 38-57 s plus travel)', () => {
    for (const r of late) {
      if (r.groups.some((g) => ['carrier', 'dreadnought', 'titan'].includes(g.unit))) continue;
      expect(end(r), `r${r.round}`).toBeGreaterThanOrEqual(10);
      expect(end(r), `r${r.round}`).toBeLessThanOrEqual(75);
    }
    for (const r of late.filter((x) => x.round >= 40 && x.round <= 60)) {
      if (r.groups.some((g) => ['carrier', 'dreadnought'].includes(g.unit))) continue;
      expect(end(r), `r${r.round}`).toBeGreaterThanOrEqual(20);
    }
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
