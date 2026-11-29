import { describe, expect, it } from 'vitest';
import { JUICE } from '../../src/game/views/juiceConfig';
import {
  countUpText,
  readReduceMotion,
  springScale,
  transitionMs,
} from '../../src/game/ui/transitions';

describe('P5-51 scene transitions', () => {
  it('are at most 250 ms', () => {
    expect(JUICE.transition.maxMs).toBeLessThanOrEqual(250);
    expect(transitionMs('in', false)).toBeLessThanOrEqual(250);
    expect(transitionMs('out', false)).toBeLessThanOrEqual(250);
    expect(transitionMs('in', false)).toBeGreaterThan(0);
  });

  it('are off under Reduce motion', () => {
    expect(transitionMs('in', true)).toBe(0);
    expect(transitionMs('out', true)).toBe(0);
  });
});

describe('P5-51 button press spring', () => {
  it('starts pressed, overshoots 1 once and settles', () => {
    const P = JUICE.press;
    expect(springScale(0)).toBeCloseTo(P.down, 6);
    expect(springScale(P.upMs)).toBe(1);
    let max = 0;
    for (let ms = 0; ms <= P.upMs; ms += 2) max = Math.max(max, springScale(ms));
    expect(max).toBeGreaterThan(1); // the spring overshoot
    expect(max).toBeLessThan(1.1);
    expect(P.down).toBeLessThan(1);
  });
});

describe('P5-51 match-end count-up', () => {
  it('counts the chosen number and keeps the text around it', () => {
    expect(countUpText('+120 Shards', 0)).toBe('+0 Shards');
    expect(countUpText('+120 Shards', 0.5)).toBe('+60 Shards');
    expect(countUpText('+120 Shards', 1)).toBe('+120 Shards');
    expect(countUpText('+120 Shards', 7)).toBe('+120 Shards'); // clamped
  });

  it('formats thousands and can pick the nth number (pops, not the round)', () => {
    const line = 'Reached round 12   |   Pops 12,400';
    expect(countUpText(line, 0.5, 1)).toBe('Reached round 12   |   Pops 6,200');
    expect(countUpText(line, 1, 1)).toBe(line);
    expect(countUpText(line, 0, 0)).toBe('Reached round 0   |   Pops 12,400');
  });

  it('leaves text without that number alone', () => {
    expect(countUpText('No medal', 0.5)).toBe('No medal');
    expect(countUpText('Pops 5', 0.5, 3)).toBe('Pops 5');
  });
});

describe('P5-51 Reduce motion setting', () => {
  it('reads Settings.reduceMotion when present, else the OS preference', () => {
    expect(readReduceMotion({ reduceMotion: true }, false)).toBe(true);
    expect(readReduceMotion({ reduceMotion: false }, true)).toBe(false);
    expect(readReduceMotion({ graphics: 'low' }, true)).toBe(true);
    expect(readReduceMotion({}, false)).toBe(false);
    expect(readReduceMotion(null, true)).toBe(true);
    expect(readReduceMotion({ reduceMotion: 'yes' }, false)).toBe(false);
  });
});
