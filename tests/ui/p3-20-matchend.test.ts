import { describe, expect, it } from 'vitest';
import {
  locate,
  MATCH_END_LAYOUT,
  matchEndRows,
  medalLabel,
  tierLines,
  xpBarSegments,
} from '../../src/game/ui/matchEnd/model';
import { MIN_TOUCH_TARGET } from '../../src/game/layout';
import {
  SAMPLE_SUMMARY_LOSS,
  SAMPLE_SUMMARY_SANDBOX,
  SAMPLE_SUMMARY_WIN,
} from '../../src/meta/fixtures';

describe('P3-20 match-end model', () => {
  it('win: XP, shards with first-win line, new medal, unlocks, research', () => {
    const s = SAMPLE_SUMMARY_WIN;
    const r = matchEndRows(s);
    expect(r.awarded).toBe(true);
    expect(r.notice).toBeNull();
    expect(r.xpGained).toBe(`+${s.xp.gained} XP`);
    expect(r.shards.main).toBe(`+${s.shards.total} Shards`);
    expect(r.shards.sub !== null).toBe(s.shards.firstWinBonus > 0);
    expect(r.medal?.icon).toBe(`medal-${s.medal?.kind}`);
    expect(r.medal?.isNew).toBe(s.medal?.isNew);
    expect(r.unlocks.map((u) => u.id)).toEqual(s.unlocks.map((u) => u.id));
    expect(r.levelUp !== null).toBe(s.levelUps.length > 0);
    expect(r.research !== null).toBe(s.researchPointsGained > 0);
  });

  it('win has a level-up callout, a medal and an opened tier', () => {
    const s = SAMPLE_SUMMARY_WIN;
    expect(s.levelUps.length).toBeGreaterThan(0);
    expect(s.medal).not.toBeNull();
    expect(tierLines(s).length).toBe(s.towers.reduce((n, t) => n + t.tiersUnlocked.length, 0));
    expect(tierLines(s).length).toBeGreaterThan(0);
  });

  it('loss: no medal, no bonus line, still shows XP and shards', () => {
    const r = matchEndRows(SAMPLE_SUMMARY_LOSS);
    expect(r.awarded).toBe(true);
    expect(r.medal).toBeNull();
    expect(r.shards.sub).toBeNull();
    expect(r.xpGained).toMatch(/^\+\d+ XP$/);
  });

  it('sandbox shows "Sandbox: no rewards" and nothing else', () => {
    const r = matchEndRows(SAMPLE_SUMMARY_SANDBOX);
    expect(r.awarded).toBe(false);
    expect(r.notice).toBe('Sandbox: no rewards');
    expect(r.unlocks).toEqual([]);
    expect(r.medal).toBeNull();
    expect(r.tiers).toEqual([]);
  });

  it('medal labels', () => {
    expect(medalLabel('gold')).toBe('Gold medal');
  });
});

describe('P3-20 XP bar plan', () => {
  it('starts at the old bar position and ends at the new one', () => {
    const s = SAMPLE_SUMMARY_WIN;
    const segs = xpBarSegments(s);
    expect(segs.length).toBe(s.xp.levelAfter - s.xp.levelBefore + 1);
    expect(segs[0]!.level).toBe(s.xp.levelBefore);
    expect(segs[segs.length - 1]!.level).toBe(s.xp.levelAfter);
    const end = segs[segs.length - 1]!;
    const p = s.xp.progress;
    if (p.span !== null) expect(end.to).toBeCloseTo(p.into / p.span, 10);
    for (const seg of segs.slice(0, -1)) expect(seg.to).toBe(1);
    for (const seg of segs.slice(1)) expect(seg.from).toBe(0);
  });

  it('a no-level-up result is one segment', () => {
    const segs = xpBarSegments(SAMPLE_SUMMARY_LOSS);
    expect(segs.length).toBe(1);
    expect(segs[0]!.to).toBeGreaterThanOrEqual(segs[0]!.from);
  });

  it('locate walks segments in order and is monotonic within a level', () => {
    const segs = xpBarSegments(SAMPLE_SUMMARY_WIN);
    expect(locate(segs, 0).seg.level).toBe(segs[0]!.level);
    expect(locate(segs, 0).frac).toBeCloseTo(segs[0]!.from, 10);
    const end = locate(segs, 1);
    expect(end.seg.level).toBe(segs[segs.length - 1]!.level);
    expect(end.frac).toBeCloseTo(segs[segs.length - 1]!.to, 10);
    expect(locate(segs, -3).frac).toBeCloseTo(segs[0]!.from, 10);
  });
});

describe('P3-20 layout', () => {
  it('buttons meet the touch target minimum', () => {
    expect(MATCH_END_LAYOUT.buttonH).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
  });
});
