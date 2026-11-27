import { describe, expect, it } from 'vitest';
import { FixedStepper } from '@game/loop/stepper';

const STEP = 1000 / 60;
const make = (): FixedStepper =>
  new FixedStepper({ stepMs: STEP, maxFrameMs: 250, maxStepsPerSpeed: 4 });

describe('FixedStepper', () => {
  it('runs one tick per 60 Hz frame at 1x and keeps alpha in [0, 1)', () => {
    const s = make();
    let ticks = 0;
    for (let i = 0; i < 600; i++) {
      ticks += s.advance(STEP, 1);
      expect(s.alpha).toBeGreaterThanOrEqual(0);
      expect(s.alpha).toBeLessThan(1);
    }
    expect(ticks).toBeGreaterThanOrEqual(599);
    expect(ticks).toBeLessThanOrEqual(600);
  });

  it('multiplies by speed: 3x runs ~3 ticks per frame', () => {
    const s = make();
    let ticks = 0;
    for (let i = 0; i < 60; i++) ticks += s.advance(STEP, 3);
    expect(Math.abs(ticks - 180)).toBeLessThanOrEqual(1);
  });

  it('accumulates fractional frames (144 Hz display)', () => {
    const s = make();
    let ticks = 0;
    for (let i = 0; i < 144; i++) ticks += s.advance(1000 / 144, 1);
    expect(Math.abs(ticks - 60)).toBeLessThanOrEqual(1);
    expect(s.alpha).toBeLessThan(1);
  });

  it('caps catch-up steps per frame and drops the backlog (no spiral of death)', () => {
    const s = make();
    expect(s.advance(200, 1)).toBe(4); // 12 due, cap 4 × speed 1
    expect(s.alpha).toBe(0);
    expect(s.dropped).toBe(8);
    expect(s.advance(200, 3)).toBe(12); // 36 due, cap 4 × 3
  });

  it('clamps huge frame deltas and ignores negative or paused input', () => {
    const s = make();
    expect(s.advance(10_000, 1)).toBe(4);
    expect(s.advance(-5, 1)).toBe(0);
    expect(s.advance(STEP * 2, 0)).toBe(0);
  });

  it('reset forgets leftover time', () => {
    const s = make();
    s.advance(STEP * 0.75, 1);
    expect(s.alpha).toBeCloseTo(0.75);
    s.reset();
    expect(s.alpha).toBe(0);
  });
});
