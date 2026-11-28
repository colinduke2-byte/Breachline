/** P2-31: status overlay masks + pure FX math. */
import { describe, expect, it } from 'vitest';
import {
  STATUS_BURN,
  STATUS_FREEZE,
  STATUS_SLOW,
  STATUS_STUN,
  STATUS_VULNERABLE,
} from '@sim/status';
import { TOWER_FX } from '@game/views/fxConfig';
import {
  easeOut,
  findRampSlot,
  frostAlpha,
  fxProgress,
  hash01,
  jagOffset,
  rampThickness,
} from '@game/views/fxMath';
import { overlayMask } from '@game/views/UnitOverlays';
import { STATUS_BIT } from '@game/views/viewsConfig';

describe('status bits', () => {
  it('mirror the sim', () => {
    expect(STATUS_BIT).toEqual({
      frozen: STATUS_FREEZE,
      slow: STATUS_SLOW,
      stun: STATUS_STUN,
      burn: STATUS_BURN,
      vulnerable: STATUS_VULNERABLE,
    });
  });
  it('frozen, burn, stun and vulnerable each add an overlay; slow alone adds none', () => {
    const masks = [STATUS_FREEZE, STATUS_BURN, STATUS_STUN, STATUS_VULNERABLE].map((s) =>
      overlayMask(0, s, -1),
    );
    expect(new Set(masks).size).toBe(4);
    for (const m of masks) expect(m).not.toBe(0);
    expect(overlayMask(0, STATUS_SLOW, -1)).toBe(0); // slow is a tint only
  });
});

describe('fx math', () => {
  it('is deterministic and keeps lightning ends on the line', () => {
    expect(hash01(5)).toBe(hash01(5));
    expect(jagOffset(3, 0, 5, 9)).toBe(0);
    expect(jagOffset(3, 5, 5, 9)).toBe(0);
    expect(Math.abs(jagOffset(3, 2, 5, 9))).toBeLessThanOrEqual(9);
  });
  it('progress is -1 outside the life window', () => {
    expect(fxProgress(0, 10, 100)).toBe(-1);
    expect(fxProgress(60, 10, 100)).toBeCloseTo(0.5);
    expect(fxProgress(110, 10, 100)).toBe(-1);
  });
  it('ramp thickness scales and clamps', () => {
    expect(rampThickness(0, 8, 30)).toBe(8);
    expect(rampThickness(1, 8, 30)).toBe(30);
    expect(rampThickness(5, 8, 30)).toBe(30);
    expect(rampThickness(0.5, 8, 30)).toBe(19);
  });
  it('ease and frost curves hit their endpoints', () => {
    expect(easeOut(0)).toBe(0);
    expect(easeOut(1)).toBe(1);
    expect(frostAlpha(0, 0.4)).toBe(0);
    expect(frostAlpha(0.15, 0.4)).toBeCloseTo(0.4);
    expect(frostAlpha(1, 0.4)).toBeCloseTo(0);
  });
  it('config covers the four ability strikes', () => {
    for (const id of [
      'orbital',
      'bunker',
      'maelstrom',
      'solar',
      'strafe',
      'tempest',
      'absolute-zero',
    ])
      expect(TOWER_FX.abilities[id]?.length).toBeGreaterThan(0);
  });
});

describe('G2b F5: tower fx coverage', () => {
  it('every ability id in the shipped towers has an fx entry; shockwave is gone', async () => {
    const { standardContent } = await import('@data/standard');
    const ids = new Set<string>();
    for (const t of standardContent.towers ?? []) {
      const walk = (o: unknown): void => {
        if (Array.isArray(o)) o.forEach(walk);
        else if (o && typeof o === 'object') {
          const r = o as Record<string, unknown>;
          if (Array.isArray(r.addAbility))
            for (const a of r.addAbility as { id: string }[]) ids.add(a.id);
          Object.values(r).forEach(walk);
        }
      };
      walk(t);
    }
    expect(ids.size).toBeGreaterThanOrEqual(6);
    // Pulse's Gatling (storm) is a self-buff, Ore's withdraw is economy: no strike visual.
    const noStrike = new Set(['storm', 'withdraw', 'supply-drop']); // supply-drop emits supportDropUsed
    for (const id of ids) if (!noStrike.has(id)) expect(TOWER_FX.abilities[id], id).toBeDefined();
    expect(TOWER_FX.abilities['shockwave']).toBeUndefined();
  });

  it('keeps a tracer entry for the Rail Sniper visual key', () => {
    expect(TOWER_FX.tracer.keys).toContain('proj-sniper');
  });

  it('keys ramp slots by tower and unit, so a 2-beam tower keeps both beams', () => {
    const RAMP = 4;
    const kinds = [0, RAMP, RAMP, RAMP];
    const tids = [0, 7, 7, 9];
    const uids = [0, 100, 101, 100];
    expect(findRampSlot(kinds, tids, uids, RAMP, 7, 100)).toBe(1);
    expect(findRampSlot(kinds, tids, uids, RAMP, 7, 101)).toBe(2);
    expect(findRampSlot(kinds, tids, uids, RAMP, 9, 100)).toBe(3);
    expect(findRampSlot(kinds, tids, uids, RAMP, 7, 102)).toBe(-1);
  });
});
