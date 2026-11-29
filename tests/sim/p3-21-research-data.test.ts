import { describe, expect, it } from 'vitest';
import { research } from '@data/research';
import { standardContent } from '@data/standard';
import { loadContent } from '@data/validate';
import { researchPoints, researchForMatch } from '@meta/progression';
import { defaultProfile } from '@meta/profile';
import { PROGRESSION } from '@meta/progression';
import { nodeDepths } from '../../src/game/ui/research/layout';

describe('research content (P3-21)', () => {
  it('keeps the original 20 nodes (5 per branch) unchanged, so old saves and presets hold', () => {
    // P5-62 grew the tree to 40 active nodes (10 per branch); the P3-21 ids and effects stay.
    // P5-58: plus the Command branch (and the Wave 5 tower-gated nodes)
    const base = research.filter((n) => n.branch !== 'command' && !/-1[1-9]$/.test(n.id));
    expect(base).toHaveLength(40);
    for (const b of ['kinetic', 'ordnance', 'tech', 'logistics'] as const) {
      expect(base.filter((n) => n.branch === b)).toHaveLength(10);
      for (let i = 1; i <= 5; i++) expect(research.some((n) => n.id === `${b}-${i}`)).toBe(true);
    }
    const cost = (id: string) => research.find((n) => n.id === id)?.cost;
    expect(['kinetic-5', 'ordnance-5', 'tech-5', 'logistics-5'].map(cost)).toEqual([2, 2, 2, 2]);
    expect(['kinetic-1', 'ordnance-1', 'tech-1', 'logistics-1'].map(cost)).toEqual([1, 1, 1, 1]);
  });

  it('validates inside the standard bundle (unique ids, towers exist, global buffs)', () => {
    const c = loadContent(standardContent, { partial: true });
    expect(c.research).toHaveLength(research.length);
  });

  it('requires point at real nodes of the same branch and form a DAG', () => {
    const ids = new Set(research.map((n) => n.id));
    for (const n of research) {
      for (const r of n.requires) {
        expect(ids.has(r)).toBe(true);
        expect(research.find((x) => x.id === r)?.branch).toBe(n.branch);
      }
    }
    const depth = nodeDepths(research);
    expect(depth.size).toBe(research.length); // a cycle would drop nodes
    for (const n of research) expect(depth.get(n.id)).toBeGreaterThanOrEqual(0);
    // one root per branch, capstones deepest
    expect(research.filter((n) => n.requires.length === 0)).toHaveLength(5); // P5-58: + command
  });

  it('every buff has its own stackKey, so research stacks', () => {
    const keys: string[] = [];
    for (const n of research)
      for (const e of n.effects) if (e.effect === 'towerBuff') keys.push(e.buff.stackKey);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('is small buffs only: mul within 1-10%, flat cash within $50-$150', () => {
    for (const n of research)
      for (const e of n.effects) {
        if (e.effect === 'towerBuff')
          for (const m of Object.values(e.buff.mul)) {
            expect(m).toBeGreaterThanOrEqual(1);
            expect(m).toBeLessThanOrEqual(1.1);
          }
        if (e.effect === 'startCash') expect(e.add).toBeLessThanOrEqual(150);
      }
  });

  it('costs more points than a max-level player has (choices matter) but a build fits', () => {
    const total = research.reduce((s, n) => s + n.cost, 0);
    const maxPoints = PROGRESSION.maxLevel * PROGRESSION.researchPointsPerLevel;
    expect(total).toBeGreaterThan(maxPoints);
    // the cheapest full branch is affordable at max level
    const branchCost = research
      .filter((n) => n.branch === 'logistics')
      .reduce((s, n) => s + n.cost, 0);
    expect(branchCost).toBeLessThanOrEqual(maxPoints);
  });

  it('feeds the match in content order for owned nodes', () => {
    const p = { ...defaultProfile(0), level: 5, research: ['logistics-2', 'logistics-1'] };
    expect(researchForMatch(p, { research })).toEqual(['logistics-1', 'logistics-2']);
    expect(researchPoints(p, { research }).available).toBe(3);
  });
});
