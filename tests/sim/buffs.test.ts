/** G0 F3 (buff layering/stacking) and F10 (status stacking comparison). */
import { describe, expect, it } from 'vitest';
import { BuffSchema, StatusApplicationSchema, type BuffInput } from '@data/schemas';
import {
  buffedDamage,
  buffedInterval,
  buffedPierce,
  buffedRange,
  combineBuffs,
  neutralBuffs,
  type ActiveBuff,
} from '@sim/buffs';
import { isStrongerStatus } from '@sim/status';

const buff = (sourceId: number, b: BuffInput): ActiveBuff => ({
  sourceId,
  buff: BuffSchema.parse(b),
});

describe('buff layering (resolved + Σadd) × Πmul', () => {
  it('different stackKeys stack; same key keeps one (priority, then lowest source id)', () => {
    const out = combineBuffs(
      [
        buff(7, { stackKey: 'rally', mul: { rate: 1.5 } }),
        buff(3, { stackKey: 'rally', mul: { rate: 1.25 } }),
        buff(9, { stackKey: 'rally', priority: 1, mul: { rate: 1.1 } }),
        buff(1, { stackKey: 'research', add: { rate: 0.1, range: 8 } }),
        buff(2, { stackKey: 'overwatch', mul: { range: 1.2 }, grantCamo: true }),
      ],
      neutralBuffs(),
    );
    expect(out.rateMul).toBeCloseTo(1.1); // priority 1 wins the 'rally' key
    expect(out.rateAdd).toBeCloseTo(0.1);
    expect(buffedInterval(1, out)).toBeCloseTo(1 / (1.1 * 1.1));
    expect(buffedRange(100, out)).toBeCloseTo((100 + 8) * 1.2);
    expect(out.grantCamo).toBe(true);

    const tie = combineBuffs(
      [buff(7, { stackKey: 'k', mul: { rate: 2 } }), buff(3, { stackKey: 'k', mul: { rate: 3 } })],
      neutralBuffs(),
    );
    expect(tie.rateMul).toBe(3); // lowest source id
  });

  it('integer stats round half up with a minimum of 1; clamps never go negative', () => {
    const b = neutralBuffs();
    b.pierceMul = 1.5;
    expect(buffedPierce(1, b)).toBe(2);
    expect(buffedPierce(3, b)).toBe(5); // 4.5 → 5
    b.pierceAdd = -10;
    expect(buffedPierce(3, b)).toBe(1);
    b.damageAdd = -5;
    expect(buffedDamage(2, b)).toBe(0);
    b.rateAdd = -1;
    expect(buffedInterval(1, b)).toBe(Number.POSITIVE_INFINITY);
  });

  it('neutral buffs leave every stat unchanged', () => {
    const n = neutralBuffs();
    expect([
      buffedRange(160, n),
      buffedInterval(0.8, n),
      buffedDamage(1, n),
      buffedPierce(2, n),
    ]).toEqual([160, 0.8, 1, 2]);
  });
});

describe('status stacking: strictly stronger replaces, else refresh', () => {
  const st = (s: unknown) => StatusApplicationSchema.parse(s);
  it.each([
    [
      'slow: lower factor',
      { status: 'slow', factor: 0.5, duration: 1 },
      { status: 'slow', factor: 0.7, duration: 9 },
      true,
    ],
    [
      'slow: equal is not stronger',
      { status: 'slow', factor: 0.7, duration: 1 },
      { status: 'slow', factor: 0.7, duration: 1 },
      false,
    ],
    [
      'burn: higher dps wins even with a slower tick',
      { status: 'burn', duration: 1, tickInterval: 2, damage: { amount: 6, type: 'blast' } },
      { status: 'burn', duration: 1, tickInterval: 1, damage: { amount: 2, type: 'blast' } },
      true,
    ],
    [
      'burn: lower dps loses',
      { status: 'burn', duration: 1, tickInterval: 1, damage: { amount: 1, type: 'blast' } },
      { status: 'burn', duration: 1, tickInterval: 0.5, damage: { amount: 1, type: 'blast' } },
      false,
    ],
    [
      'vulnerable: removeImmunity beats bonusDamage',
      { status: 'vulnerable', duration: 1, removeImmunity: ['kinetic'] },
      { status: 'vulnerable', duration: 1, bonusDamage: 3 },
      true,
    ],
    [
      'vulnerable: then higher bonus',
      { status: 'vulnerable', duration: 1, bonusDamage: 2 },
      { status: 'vulnerable', duration: 1, bonusDamage: 1 },
      true,
    ],
    [
      'freeze: bypassImmunity wins',
      { status: 'freeze', duration: 1, bypassImmunity: true },
      { status: 'freeze', duration: 1, bossSlowFactor: 0.1 },
      true,
    ],
    [
      'freeze: then lower boss slow factor',
      { status: 'freeze', duration: 1, bossSlowFactor: 0.5 },
      { status: 'freeze', duration: 1 },
      true,
    ],
    [
      'stun never replaces',
      { status: 'stun', duration: 5 },
      { status: 'stun', duration: 1 },
      false,
    ],
    [
      'different kinds never compare',
      { status: 'slow', factor: 0, duration: 1 },
      { status: 'stun', duration: 1 },
      false,
    ],
  ] as const)('%s', (_name, next, cur, expected) => {
    expect(isStrongerStatus(st(next), st(cur))).toBe(expected);
  });
});
