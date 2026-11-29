/** P5-66: the achievements list rows and the match-end panel fit with unlock lines. */
import { describe, expect, it } from 'vitest';
import { achievements } from '@data/progression';
import { emptyExtras } from '@meta/extras';
import { GAME_HEIGHT, PLAY_AREA } from '@game/layout';
import {
  achievementRows,
  pageCount,
  pageSlice,
  unlockedCount,
  unlockLine,
} from '@game/ui/achievements/view';
import { ACH_PAGE_SIZE, ACH_UI } from '@game/ui/achievements/config';
import { matchEndRows, planMatchEnd } from '@game/ui/matchEnd/model';
import { SAMPLE_SUMMARY_SANDBOX, SAMPLE_SUMMARY_WIN } from '../../src/meta/fixtures';

describe('achievement rows', () => {
  it('locked counters show progress, unlocked rows show the date and a full bar', () => {
    const ex = emptyExtras();
    ex.stats.popsByUnit = { phantom: 640 };
    ex.achievements = { 'rift-walker': '2026-11-29' };
    const rows = achievementRows(ex, achievements);
    expect(rows).toHaveLength(achievements.length);
    const ghost = rows.find((r) => r.id === 'ghost-hunter')!;
    expect(ghost.progressText).toBe('640 / 1,000');
    expect(ghost.frac).toBeCloseTo(0.64);
    expect(ghost.unlocked).toBe(false);
    const rift = rows.find((r) => r.id === 'rift-walker')!;
    expect(rift).toMatchObject({ unlocked: true, date: '2026-11-29', frac: 1, progressText: '' });
    expect(unlockedCount(rows)).toEqual({ done: 1, total: achievements.length });
  });

  it('pages cover every row and clamp', () => {
    const rows = achievementRows(emptyExtras(), achievements);
    expect(pageCount(rows.length)).toBe(Math.ceil(rows.length / ACH_PAGE_SIZE));
    expect(pageSlice(rows, 99).length).toBeGreaterThan(0);
    expect(ACH_UI.firstY + ACH_UI.rowsPerPage * ACH_UI.rowH).toBeLessThanOrEqual(
      ACH_UI.panel.y + ACH_UI.panel.h,
    );
  });
});

describe('match-end achievements', () => {
  const withAch = (n: number) => ({
    ...SAMPLE_SUMMARY_WIN,
    achievements: Array.from({ length: n }, (_, i) => ({
      id: `a${i}`,
      name: `Name ${i}`,
      shards: 10,
    })),
  });

  it('adds one line per unlock; none when absent or for non-awards', () => {
    expect(matchEndRows(SAMPLE_SUMMARY_WIN).achievements).toEqual([]);
    expect(matchEndRows(withAch(2)).achievements).toEqual([
      unlockLine('Name 0'),
      unlockLine('Name 1'),
    ]);
    expect(unlockLine('X')).toBe('Achievement unlocked: X');
    expect(
      matchEndRows({
        ...SAMPLE_SUMMARY_SANDBOX,
        achievements: [{ id: 'a', name: 'A', shards: 1 }],
      } as never).achievements,
    ).toEqual([]);
  });

  it('the panel and buttons still fit with up to 12 unlocks', () => {
    for (const n of [0, 1, 2, 3, 12]) {
      const p = planMatchEnd(matchEndRows(withAch(n)), 3);
      expect(p.panel.y).toBeGreaterThanOrEqual(0);
      expect(p.panel.y + p.panel.h).toBeLessThanOrEqual(GAME_HEIGHT + 0.5);
      expect(p.panel.x + p.panel.w).toBeLessThanOrEqual(PLAY_AREA.w + 0.5);
      for (const b of p.buttons) expect(b.y + b.h).toBeLessThanOrEqual(p.panel.y + p.panel.h + 0.5);
    }
    expect(planMatchEnd(matchEndRows(withAch(3)), 3).achH).toBeGreaterThan(
      planMatchEnd(matchEndRows(withAch(0)), 3).achH,
    );
  });
});
