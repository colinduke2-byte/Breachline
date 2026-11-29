/** P5-63 Tower Labs: data calibration, and the buffs reach the sim through the research path. */
import { describe, expect, it } from 'vitest';
import {
  LAB_TUNING,
  isLabNodeId,
  labCost,
  labNodeId,
  labNodes,
  labTotalCost,
  labs,
} from '@data/labs';
import { research } from '@data/research';
import { standardContent } from '@data/standard';
import { loadContent } from '@data/validate';
import { labsEnabled, withLabNodes, worldConfigFor } from '../../src/game/matchContent';
import { labNodeIdsFor } from '@meta/labs';
import { createWorld } from '@sim/world';
import { copyJson, SPOTS } from './standard-harness';
import { exec } from './helpers';

const content = loadContent(copyJson(standardContent), { partial: true });
const towerIds = content.towers.map((t) => t.id);

describe('Lab data', () => {
  it('has one Lab per tower type in the standard bundle, five levels each', () => {
    expect(labs.map((l) => l.id).sort()).toEqual([...towerIds].sort());
    expect(labNodes.length).toBe(labs.length * LAB_TUNING.maxLevel);
    expect(LAB_TUNING.levelCosts.length).toBe(LAB_TUNING.maxLevel);
  });

  it('level costs rise', () => {
    for (let i = 1; i < LAB_TUNING.levelCosts.length; i++) {
      expect(labCost(i + 1)).toBeGreaterThan(labCost(i));
    }
  });

  it('every Lab together costs 30-40 matches of Shards; level 1 is 1-2 matches away', () => {
    const all = (labTotalCost * labs.length) / LAB_TUNING.avgShardsPerMatch;
    expect(all).toBeGreaterThanOrEqual(30);
    expect(all).toBeLessThanOrEqual(40);
    // an early match pays 25+ shards (a loss on easy round 25); a medium win about 135
    expect(labCost(1)).toBeLessThanOrEqual(2 * 30);
  });

  it('levels 1-4 are about 3% (never above 5%); the perk is the strongest', () => {
    for (const lab of labs) {
      for (const s of lab.steps) {
        for (const v of Object.values(s.mul ?? {})) expect(v).toBeLessThanOrEqual(1.05);
        for (const v of Object.values(s.add ?? {})) expect(v).toBeLessThanOrEqual(1);
      }
      const perk = lab.perk.buff;
      const gain = (b: typeof perk) =>
        Object.values(b.mul ?? {}).reduce((s, v) => s + (v - 1), 0) +
        Object.values(b.add ?? {}).reduce((s, v) => s + v * 0.05, 0);
      expect(gain(perk)).toBeGreaterThan(gain(lab.steps[0]));
    }
  });

  it('lab node ids do not collide with research, and are not in the Research tree', () => {
    for (const n of labNodes) {
      expect(isLabNodeId(n.id)).toBe(true);
      expect(research.some((r) => r.id === n.id)).toBe(false);
    }
  });
});

describe('Labs in the sim', () => {
  const cfg = { mapId: 'dustfall-mine', difficultyId: 'medium', mode: 'standard' as const };
  const build = (labIds: string[]) => {
    const w = createWorld(worldConfigFor(content, cfg, { research: labIds }), 7);
    const id = (() => {
      const cmd = { type: 'placeTower', towerType: 'pulse-turret', x: SPOTS[0].x, y: SPOTS[0].y };
      expect(exec(w, cmd as never).ok).toBe(true);
      return w.towerList().at(-1)!.id;
    })();
    return w.getTower(id)!;
  };

  it('the content hash does not depend on the Labs toggle', () => {
    const a = createWorld(worldConfigFor(content, cfg, { research: [] }), 7);
    const b = createWorld(
      worldConfigFor(content, cfg, { research: labNodeIdsFor({ 'pulse-turret': 5 }) }),
      7,
    );
    expect(a.content.contentHash).toBe(b.content.contentHash);
    expect(withLabNodes(withLabNodes(content)).research.length).toBe(
      withLabNodes(content).research.length,
    );
  });

  it('labs off (no ids) leaves the tower unbuffed', () => {
    const t = build([]);
    expect(t.buffs.rateMul).toBe(1);
    expect(t.buffs.rangeMul).toBe(1);
  });

  it('Pulse Lab level 1 gives +3% rate; level 5 adds the perk and stacks with the others', () => {
    const l1 = build([labNodeId('pulse-turret', 1)]);
    expect(l1.buffs.rateMul).toBeCloseTo(1.03, 10);
    const l5 = build(labNodeIdsFor({ 'pulse-turret': 5 }));
    expect(l5.buffs.rateMul).toBeCloseTo(1.03 * 1.03 * 1.06, 10);
    expect(l5.buffs.rangeMul).toBeCloseTo(1.03 * 1.03, 10);
    expect(l5.buffs.pierceAdd).toBe(1);
  });

  it("another tower type's Lab does not touch the tower", () => {
    const t = build(labNodeIdsFor({ 'scatter-node': 5, 'rail-sniper': 5 }));
    expect(t.buffs.rateMul).toBe(1);
    expect(t.buffs.pierceAdd).toBe(0);
  });
});

describe('which matches get Labs', () => {
  it('Standard yes; Challenge, Daily and Sandbox no; the Loadout toggle turns them off', () => {
    expect(labsEnabled({ mode: 'standard' })).toBe(true);
    expect(labsEnabled({ mode: 'standard', labs: false })).toBe(false);
    expect(labsEnabled({ mode: 'challenge', challengeId: 'austerity' })).toBe(false);
    expect(labsEnabled({ mode: 'challenge', challengeId: 'daily-2026-11-29' })).toBe(false);
    expect(labsEnabled({ mode: 'sandbox' })).toBe(false);
  });
});
