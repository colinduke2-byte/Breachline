import { describe, expect, it } from 'vitest';
import { standardContent } from '@data/standard';
import { buildMatchContent } from '@game/matchContent';

describe('buildMatchContent', () => {
  it("'authored' caps finalRound at the authored round count without touching data", () => {
    const c = buildMatchContent(standardContent, { finalRound: 'authored' });
    const authored = c.roundSets[0]!.rounds.length;
    expect(c.difficulties.find((d) => d.id === 'medium')!.finalRound).toBe(Math.min(60, authored));
    expect(standardContent.difficulties!.find((d) => d.id === 'medium')!.finalRound).toBe(60);
  });
  it("'data' keeps the difficulty values; a number caps them", () => {
    expect(buildMatchContent(standardContent).difficulties[1]!.finalRound).toBe(60);
    const c = buildMatchContent(standardContent, { finalRound: 3 });
    expect(c.difficulties.every((d) => d.finalRound === 3)).toBe(true);
  });
  it('stress replaces round 1 with N units', () => {
    const c = buildMatchContent(standardContent, { stressUnits: 300 });
    const r1 = c.roundSets[0]!.rounds[0]!;
    expect(r1.groups).toHaveLength(1);
    expect(r1.groups[0]!.count).toBe(300);
    expect(c.roundSets[0]!.rounds[1]).toEqual(
      buildMatchContent(standardContent).roundSets[0]!.rounds[1],
    );
  });
});

describe('stress round unit (P4-02)', () => {
  it('uses the last non-boss unit type', () => {
    const c = buildMatchContent(standardContent, { stressUnits: 10 });
    const id = c.roundSets[0]!.rounds[0]!.groups[0]!.unit;
    const def = standardContent.units!.find((u) => u.id === id)!;
    expect(def.boss ?? false).toBe(false);
  });
});
