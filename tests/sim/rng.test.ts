import { describe, expect, it } from 'vitest';
import { Rng } from '@sim/rng';

const seq = (r: Rng, n: number): number[] => Array.from({ length: n }, () => r.nextU32());

describe('Rng', () => {
  it('same seed → same sequence', () => {
    expect(seq(new Rng(42), 1000)).toEqual(seq(new Rng(42), 1000));
  });

  it('different seeds → different sequences', () => {
    expect(seq(new Rng(1), 16)).not.toEqual(seq(new Rng(2), 16));
  });

  it('is pinned to known values (guards against accidental algorithm changes)', () => {
    const r = new Rng(12345);
    const first = seq(r, 4);
    // Recomputed if the algorithm intentionally changes (that breaks every golden replay).
    expect(first).toMatchInlineSnapshot(`
      [
        1412780458,
        2987940632,
        2018378644,
        3139918275,
      ]
    `);
  });

  it('state round-trips through JSON and resumes identically', () => {
    const a = new Rng(7);
    seq(a, 100);
    const saved = JSON.parse(JSON.stringify(a.getState()));
    const b = Rng.fromState(saved);
    expect(seq(b, 500)).toEqual(seq(a, 500));
  });

  it('next() in [0,1), int() in [min,max), roughly uniform', () => {
    const r = new Rng(99);
    const buckets = new Array(10).fill(0);
    for (let i = 0; i < 100_000; i++) {
      const f = r.next();
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThan(1);
      const k = r.int(0, 10);
      expect(Number.isInteger(k) && k >= 0 && k < 10).toBe(true);
      buckets[k]++;
    }
    for (const b of buckets) expect(Math.abs(b - 10_000)).toBeLessThan(600);
  });

  it('seed 0 is valid and non-degenerate', () => {
    const s = seq(new Rng(0), 8);
    expect(new Set(s).size).toBe(8);
  });
});
