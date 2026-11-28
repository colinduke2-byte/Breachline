import { describe, expect, it } from 'vitest';
import { LowTierDetector } from '@game/loop/lowTier';

const opts = { warmupMs: 1000, windowMs: 2000, slowFrameMs: 22, ignoreAboveMs: 250 };

function run(d: LowTierDetector, frameMs: number, totalMs: number): boolean[] {
  const out: boolean[] = [];
  for (let t = 0; t < totalMs; t += frameMs) out.push(d.feed(frameMs));
  return out;
}

describe('LowTierDetector (P4-02)', () => {
  it('fires once for a slow device after warm-up + window', () => {
    const d = new LowTierDetector(opts);
    const r = run(d, 33, 6000);
    expect(r.filter(Boolean)).toHaveLength(1);
    const at = r.indexOf(true) * 33;
    expect(at).toBeGreaterThanOrEqual(2900);
    expect(at).toBeLessThan(3100);
    expect(d.finished).toBe(true);
  });

  it('never fires at 60 fps', () => {
    const d = new LowTierDetector(opts);
    expect(run(d, 16.7, 6000).some(Boolean)).toBe(false);
    expect(d.finished).toBe(true);
    expect(d.averageMs).toBeCloseTo(16.7, 1);
  });

  it('ignores the warm-up and long hitches', () => {
    const d = new LowTierDetector(opts);
    d.feed(900); // boot: inside warm-up
    for (let i = 0; i < 5; i++) d.feed(16.7);
    d.feed(400); // a tab switch: ignored
    const r = run(d, 16.7, 3000);
    expect(r.some(Boolean)).toBe(false);
  });
});
