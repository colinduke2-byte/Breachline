import { describe, expect, it } from 'vitest';
import { JUICE } from '../../src/game/views/juiceConfig';
import {
  bannerFrame,
  clearedBannerText,
  counterShakeX,
  isMilestoneRound,
  roundBannerText,
  vignetteAlpha,
} from '../../src/game/views/juiceMath';

describe('P5-51 round banners', () => {
  it('texts', () => {
    expect(roundBannerText(7)).toBe('ROUND 7');
    expect(clearedBannerText(1234)).toBe('Round cleared  +$1,234');
    expect(clearedBannerText(0)).toBe('Round cleared');
  });

  it('every 10th round is a milestone', () => {
    expect(JUICE.round.milestoneEvery).toBe(10);
    expect([9, 10, 11, 20, 40, 80].map((r) => isMilestoneRound(r))).toEqual([
      false,
      true,
      false,
      true,
      true,
      true,
    ]);
    expect(isMilestoneRound(0)).toBe(false);
    expect(JUICE.round.milestoneMs).toBeGreaterThan(JUICE.round.bannerMs);
  });

  it('a banner slides in, holds, then fades out', () => {
    const s = JUICE.round.slidePx;
    const a = bannerFrame(0, s, false);
    expect(a.alpha).toBe(0);
    expect(a.dy).toBe(-s);
    const mid = bannerFrame(0.5, s, false);
    expect(mid).toEqual({ dy: 0, alpha: 1, scale: 1 });
    const end = bannerFrame(1, s, false);
    expect(end.alpha).toBe(0);
  });

  it('Reduce motion: fade only (no slide, no scale)', () => {
    for (let t = 0; t <= 1; t += 0.05) {
      const f = bannerFrame(t, JUICE.round.slidePx, true);
      expect(f.dy).toBe(0);
      expect(f.scale).toBe(1);
    }
    expect(bannerFrame(0.5, 60, true).alpha).toBe(1);
  });
});

describe('P5-51 leak feedback', () => {
  const L = JUICE.leak;

  it('the red vignette pulses up fast and decays to nothing', () => {
    expect(vignetteAlpha(0, 1)).toBe(0);
    expect(vignetteAlpha(0.12, 1)).toBeCloseTo(L.vignetteAlpha, 6);
    expect(vignetteAlpha(0.5, 1)).toBeLessThan(vignetteAlpha(0.12, 1));
    expect(vignetteAlpha(1, 1)).toBe(0);
  });

  it('a bigger leak is stronger, capped', () => {
    expect(vignetteAlpha(0.12, 5)).toBeGreaterThan(vignetteAlpha(0.12, 1));
    expect(vignetteAlpha(0.12, 9999)).toBeCloseTo(L.maxAlpha, 6);
  });

  it('the life counter shake decays and stops', () => {
    let early = 0;
    let late = 0;
    for (let ms = 0; ms < L.shakeMs; ms += 2) {
      const x = Math.abs(counterShakeX(ms));
      if (ms < L.shakeMs / 3) early = Math.max(early, x);
      else if (ms > (L.shakeMs * 2) / 3) late = Math.max(late, x);
    }
    expect(early).toBeGreaterThan(late);
    expect(early).toBeLessThanOrEqual(L.shakePx);
    expect(counterShakeX(L.shakeMs)).toBe(0);
    expect(counterShakeX(-5)).toBe(0);
  });
});
