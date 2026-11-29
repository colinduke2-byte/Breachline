import { describe, expect, it } from 'vitest';
import {
  chunkAt,
  chunkFor,
  ghostStep,
  phasesCrossed,
  phasesShown,
  type GhostState,
} from '../../src/game/views/bossBar';
import { JUICE } from '../../src/game/views/juiceConfig';
import {
  crackSegment,
  deathFrame,
  debrisAt,
  edgePulseAlpha,
  reticleRadius,
  sirenPhase,
} from '../../src/game/views/juiceMath';

const B = JUICE.bar;
const step = (s: GhostState, frac: number, prev: number, dt: number, reduce = false): GhostState =>
  ghostStep(s, frac, prev, dt, B.ghostHoldMs, B.ghostPerSec, reduce);

describe('P5-51 boss bar: trailing ghost', () => {
  it('holds after a hit, then eases down to the true fraction and never below', () => {
    let s: GhostState = { ghost: 1, sinceHitMs: 0 };
    s = step(s, 0.7, 1, 16); // the hit
    expect(s.ghost).toBe(1);
    for (let t = 16; t < B.ghostHoldMs - 40; t += 16) s = step(s, 0.7, 0.7, 16);
    expect(s.ghost).toBe(1); // still holding
    for (let i = 0; i < 200; i++) s = step(s, 0.7, 0.7, 16);
    expect(s.ghost).toBeCloseTo(0.7, 6);
    s = step(s, 0.7, 0.7, 5000);
    expect(s.ghost).toBeGreaterThanOrEqual(0.7);
  });

  it('a second hit restarts the hold', () => {
    let s: GhostState = { ghost: 1, sinceHitMs: 0 };
    s = step(s, 0.8, 1, 16);
    for (let i = 0; i < 40; i++) s = step(s, 0.8, 0.8, 16); // past the hold, easing
    const mid = s.ghost;
    expect(mid).toBeLessThan(1);
    s = step(s, 0.6, 0.8, 16);
    expect(s.ghost).toBe(mid);
    expect(s.sinceHitMs).toBe(0);
  });

  it('Reduce motion snaps the ghost to the true fraction', () => {
    const s = step({ ghost: 1, sinceHitMs: 0 }, 0.4, 1, 16, true);
    expect(s.ghost).toBe(0.4);
  });
});

describe('P5-51 boss bar: damage chunks', () => {
  it('a drop of at least chunkMinFrac makes a chunk covering the lost slice', () => {
    expect(chunkFor(0.9, 0.9 - B.chunkMinFrac / 2, B.chunkMinFrac)).toBeNull();
    expect(chunkFor(0.9, 0.8, B.chunkMinFrac)).toEqual({ from: 0.8, to: 0.9 });
  });

  it('a chunk falls with acceleration and fades out', () => {
    expect(chunkAt(0, 90)).toEqual({ dy: 0, alpha: 1 });
    expect(chunkAt(0.5, 90).dy).toBeCloseTo(22.5);
    expect(chunkAt(1, 90)).toEqual({ dy: 90, alpha: 0 });
  });
});

describe('P5-51 boss bar: phase cracks at 66% and 33%', () => {
  it('the phases are 66% and 33%', () => {
    expect(B.phases).toEqual([0.66, 0.33]);
  });

  it('crossing detection', () => {
    expect(phasesCrossed(0.7, 0.6, B.phases)).toEqual([0]);
    expect(phasesCrossed(0.4, 0.3, B.phases)).toEqual([1]);
    expect(phasesCrossed(0.9, 0.1, B.phases)).toEqual([0, 1]); // one big hit crosses both
    expect(phasesCrossed(0.6, 0.5, B.phases)).toEqual([]);
    expect(phasesCrossed(0.3, 0.5, B.phases)).toEqual([]); // healing never crosses downward
  });

  it('cracks shown by HP', () => {
    expect(phasesShown(0.9, B.phases)).toBe(0);
    expect(phasesShown(0.66, B.phases)).toBe(1);
    expect(phasesShown(0.5, B.phases)).toBe(1);
    expect(phasesShown(0.33, B.phases)).toBe(2);
    expect(phasesShown(0, B.phases)).toBe(2);
  });
});

describe('P5-51 boss death sequence: staged crack, flash, debris', () => {
  const D = JUICE.death;

  it('runs crack -> flash -> debris -> done in order', () => {
    expect(deathFrame(0, false, false).stage).toBe('crack');
    expect(deathFrame(D.crackMs - 1, false, false).stage).toBe('crack');
    expect(deathFrame(D.flashStartMs + 1, false, false).stage).toBe('flash');
    expect(deathFrame(D.flashStartMs + 1, false, false).flash).toBeGreaterThan(0);
    const d = deathFrame(D.debrisStartMs + D.debrisMs / 2, false, false);
    expect(d.stage).toBe('debris');
    expect(d.debris).toBeCloseTo(0.5, 2);
    expect(deathFrame(D.totalMs, false, false).stage).toBe('done');
    expect(D.flashStartMs).toBeGreaterThanOrEqual(D.crackMs); // the crack finishes before the flash
  });

  it('cracks grow monotonically to full', () => {
    let last = -1;
    for (let ms = 0; ms <= D.crackMs; ms += 20) {
      const c = deathFrame(ms, false, false).crack;
      expect(c).toBeGreaterThanOrEqual(last);
      last = c;
    }
    expect(last).toBe(1);
  });

  it('Low keeps only the crack: no flash, no debris, ends sooner', () => {
    for (let ms = 0; ms < D.totalMs; ms += 10) {
      const f = deathFrame(ms, true, false);
      expect(f.flash).toBe(0);
      expect(f.debris).toBe(-1);
    }
    expect(deathFrame(D.crackMs + 300, true, false).stage).toBe('done');
    expect(D.debrisLowCount).toBe(0);
  });

  it('Reduce motion never flashes but keeps the debris', () => {
    for (let ms = 0; ms < D.totalMs; ms += 10) expect(deathFrame(ms, false, true).flash).toBe(0);
    expect(deathFrame(D.debrisStartMs + 100, false, true).debris).toBeGreaterThan(0);
  });

  it('debris and cracks are deterministic and debris fades out', () => {
    expect(debrisAt(3, D.debrisCount, 0.4)).toEqual(debrisAt(3, D.debrisCount, 0.4));
    expect(debrisAt(3, D.debrisCount, 1).alpha).toBe(0);
    expect(crackSegment(2, 7, 1, 100)).toEqual(crackSegment(2, 7, 1, 100));
    expect(crackSegment(2, 7, 0, 100).len).toBe(0);
    expect(crackSegment(2, 7, 1, 100).len).toBeGreaterThan(0);
  });
});

describe('P5-51 boss entry warning', () => {
  const W = JUICE.warning;

  it('the siren alternates its banner colour', () => {
    expect(sirenPhase(0)).toBe(0);
    expect(sirenPhase(W.sirenMs)).toBe(1);
    expect(sirenPhase(W.sirenMs * 2)).toBe(0);
  });

  it('the screen-edge pulses W.edgePulses times and ends dark', () => {
    let peaks = 0;
    let prev = 0;
    let rising = true;
    for (let i = 0; i <= 1000; i++) {
      const a = edgePulseAlpha(i / 1000);
      expect(a).toBeLessThanOrEqual(W.edgeAlpha + 1e-9);
      if (rising && a < prev - 1e-9) {
        peaks++;
        rising = false;
      } else if (!rising && a > prev + 1e-9) rising = true;
      prev = a;
    }
    expect(peaks).toBe(W.edgePulses);
    expect(edgePulseAlpha(1)).toBeCloseTo(0, 6);
  });

  it('the reticle converges onto the spawn point', () => {
    expect(reticleRadius(0)).toBe(W.reticleStart);
    expect(reticleRadius(1)).toBe(W.reticleEnd);
    expect(reticleRadius(0.5)).toBeLessThan(reticleRadius(0.2));
  });

  it('the warning outlasts the reticle and the banner sits clear of the boss bar', () => {
    expect(W.ms).toBeGreaterThan(W.reticleMs);
    expect(W.bannerY).toBeGreaterThanOrEqual(JUICE.bossBar.y + JUICE.bossBar.h);
  });
});
