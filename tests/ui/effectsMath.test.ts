import { describe, expect, it } from 'vitest';
import {
  floatAlpha,
  floatProgress,
  floatRise,
  formatFloatCash,
  shakeOffset,
} from '../../src/game/views/effectsMath';

describe('shakeOffset', () => {
  const out = { x: 0, y: 0 };
  it('is exactly zero before the start and after the end', () => {
    expect(shakeOffset(-1, 100, 5, 0.1, 0.1, out)).toEqual({ x: 0, y: 0 });
    expect(shakeOffset(100, 100, 5, 0.1, 0.1, out)).toEqual({ x: 0, y: 0 });
    expect(shakeOffset(500, 100, 5, 0.1, 0.1, out)).toEqual({ x: 0, y: 0 });
  });
  it('never exceeds the amplitude and decays', () => {
    let early = 0;
    let late = 0;
    for (let t = 0; t < 100; t += 1) {
      const o = shakeOffset(t, 100, 8, 0.11, 0.137, out);
      expect(Math.abs(o.x)).toBeLessThanOrEqual(8);
      expect(Math.abs(o.y)).toBeLessThanOrEqual(8);
      if (t < 30) early = Math.max(early, Math.hypot(o.x, o.y));
      if (t >= 70) late = Math.max(late, Math.hypot(o.x, o.y));
    }
    expect(late).toBeLessThan(early);
  });
  it('writes into the supplied object (no allocation)', () => {
    expect(shakeOffset(10, 100, 5, 0.1, 0.1, out)).toBe(out);
  });
});

describe('floating text curves', () => {
  it('progress is -1 outside the lifetime', () => {
    expect(floatProgress(0, 100, 900)).toBe(-1);
    expect(floatProgress(1000, 100, 900)).toBe(-1);
    expect(floatProgress(550, 100, 900)).toBeCloseTo(0.5, 10);
  });
  it('rises monotonically to the full height', () => {
    expect(floatRise(0, 50)).toBe(0);
    expect(floatRise(1, 50)).toBe(50);
    expect(floatRise(0.5, 50)).toBeGreaterThan(floatRise(0.25, 50));
  });
  it('fades out after the hold', () => {
    expect(floatAlpha(0)).toBe(1);
    expect(floatAlpha(0.4)).toBe(1);
    expect(floatAlpha(0.7)).toBeCloseTo(0.5, 10);
    expect(floatAlpha(1)).toBeCloseTo(0, 10);
  });
  it('formats +$N with grouping', () => {
    expect(formatFloatCash(40)).toBe('+$40');
    expect(formatFloatCash(1234.9)).toBe('+$1,234');
  });
});
