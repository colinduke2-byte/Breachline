import { describe, expect, it } from 'vitest';
import { isLegalTiers } from '@data/patch';
import { canUpgrade } from '@sim/upgrades';

/**
 * Independent restatement of the rule (PLAN §1.4): tiers 0..4 per path; at most one path may
 * exceed tier 2. So 4/2 is allowed, 3/3 and 4/3 are not.
 */
const legal = (a: number, b: number): boolean => a <= 4 && b <= 4 && !(a > 2 && b > 2);

describe('canUpgrade (2×4 rule)', () => {
  const rows: [number, number, 0 | 1, string][] = [];
  for (let a = 0; a <= 4; a++) {
    for (let b = 0; b <= 4; b++) {
      if (!legal(a, b)) continue;
      for (const path of [0, 1] as const) {
        const next = path === 0 ? [a + 1, b] : [a, b + 1];
        const cur = path === 0 ? a : b;
        const expected = cur === 4 ? 'maxTier' : legal(next[0]!, next[1]!) ? 'ok' : 'pathCapped';
        rows.push([a, b, path, expected]);
      }
    }
  }

  it.each(rows)('[%i,%i] path %i → %s', (a, b, path, expected) => {
    const r = canUpgrade([a, b], path);
    expect(r.ok ? 'ok' : r.reason).toBe(expected);
  });

  it('covers the named cases', () => {
    expect(canUpgrade([2, 2], 0).ok).toBe(true); // → 3/2
    expect(canUpgrade([3, 2], 1)).toEqual({ ok: false, reason: 'pathCapped' }); // 3/3
    expect(canUpgrade([4, 2], 1)).toEqual({ ok: false, reason: 'pathCapped' }); // 4/3
    expect(canUpgrade([4, 1], 1).ok).toBe(true); // → 4/2
    expect(canUpgrade([4, 0], 0)).toEqual({ ok: false, reason: 'maxTier' });
    expect(canUpgrade([0, 4], 1)).toEqual({ ok: false, reason: 'maxTier' });
  });

  it('there are exactly 21 legal tier combinations', () => {
    let n = 0;
    for (let a = 0; a <= 4; a++) for (let b = 0; b <= 4; b++) if (isLegalTiers([a, b])) n++;
    expect(n).toBe(21);
  });
});
