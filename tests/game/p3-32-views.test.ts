/** P3-32: hero head keys, hazard fade / rotation, Core spot, crate fall, FX config coverage. */
import { describe, expect, it } from 'vitest';
import { exampleHeroes, exampleSupportDrops } from '@data/examples';
import { TOWER_FX } from '@game/views/fxConfig';
import { SUPPORT_FX } from '@game/views/supportFxConfig';
import {
  coreSpot,
  crateFall,
  hazardAlpha,
  hazardRotation,
  heroHeadKey,
} from '@game/views/supportFxMath';

describe('hero head art', () => {
  it('swaps at L4, L7 and L10', () => {
    const k = (l: number) => heroHeadKey('hero-rook', l);
    expect([1, 3].map(k)).toEqual(['hero-rook-head', 'hero-rook-head']);
    expect([4, 6].map(k)).toEqual(['hero-rook-l4', 'hero-rook-l4']);
    expect([7, 9].map(k)).toEqual(['hero-rook-l7', 'hero-rook-l7']);
    expect(k(10)).toBe('hero-rook-l10');
  });
  it('config thresholds match the heroes data', () => {
    expect(SUPPORT_FX.headLevels).toEqual([4, 7, 10]);
    for (const h of exampleHeroes) expect(h.levels.length + 1).toBeGreaterThanOrEqual(10);
  });
});

describe('hazards', () => {
  it('fades with pops used but never vanishes before removal', () => {
    expect(hazardAlpha(20, 20, 0.3)).toBe(1);
    expect(hazardAlpha(0, 20, 0.3)).toBeCloseTo(0.3);
    expect(hazardAlpha(10, 20, 0.3)).toBeCloseTo(0.65);
    expect(hazardAlpha(5, 0, 0.3)).toBe(0.3);
  });
  it('rotates to the lane direction', () => {
    expect(hazardRotation(1, 0)).toBe(0);
    expect(hazardRotation(0, 1)).toBeCloseTo(Math.PI / 2);
    expect(hazardRotation(-1, 0)).toBeCloseTo(Math.PI);
  });
});

describe('drop fx', () => {
  it('finds the Core at the end of the first ground lane', () => {
    const lanes = [
      { kind: 'air', xs: [0, 5], ys: [0, 5] },
      { kind: 'ground', xs: [0, 10, 20], ys: [1, 2, 3] },
    ];
    expect(coreSpot(lanes)).toEqual({ x: 20, y: 3 });
    expect(coreSpot([])).toBeNull();
  });
  it('centres the Core between two ground exits (Rimeholm ring at y 450)', () => {
    const lanes = [
      { kind: 'ground', xs: [0, 1280], ys: [100, 380] },
      { kind: 'ground', xs: [0, 1280], ys: [900, 520] },
      { kind: 'air', xs: [0, 1280], ys: [0, 450] },
    ];
    expect(coreSpot(lanes)).toEqual({ x: 1280, y: 450 });
  });
  it('the crate falls to zero height without bouncing', () => {
    expect(crateFall(0, 300)).toBe(300);
    expect(crateFall(1, 300)).toBe(0);
    expect(crateFall(2, 300)).toBe(0);
    expect(crateFall(0.5, 300)).toBeGreaterThan(0);
  });
  it('has ability fx for every hero ability and the orbital drop', () => {
    for (const id of ['rally', 'airstrike', 'overload-beam', 'orbital-lance'])
      expect(TOWER_FX.abilities[id]?.length).toBeGreaterThan(0);
    expect(TOWER_FX.drops['orbital-strike']?.some((p) => p.kind === 'column')).toBe(true);
    expect(exampleSupportDrops.map((d) => d.id)).toContain('orbital-strike');
  });
});
