/**
 * Live bug (Colin, VICTORY panel): level-up + medal + first win + unlocks + many tier lines pushed
 * Restart / Menu / Continue off the bottom. The plan must keep the panel and the pinned button row
 * inside the viewport (and the buttons inside the panel) in every combination.
 */
import { describe, expect, it } from 'vitest';
import { GAME_HEIGHT, MIN_TOUCH_TARGET, PLAY_AREA } from '../../src/game/layout';
import {
  MATCH_END_LAYOUT,
  matchEndRows,
  planMatchEnd,
  type MatchEndRows,
  type Rect,
} from '../../src/game/ui/matchEnd/model';
import { SAMPLE_SUMMARY_SANDBOX, SAMPLE_SUMMARY_WIN } from '../../src/meta/fixtures';
import type { MatchEndSummary } from '../../src/meta/progression';

const inside = (r: Rect, outer: Rect, eps = 0.5): boolean =>
  r.x >= outer.x - eps &&
  r.y >= outer.y - eps &&
  r.x + r.w <= outer.x + outer.w + eps &&
  r.y + r.h <= outer.y + outer.h + eps;
const VIEW: Rect = { x: 0, y: 0, w: PLAY_AREA.w, h: GAME_HEIGHT };

function worst(unlocks: number, tiers: number): MatchEndRows {
  const base = matchEndRows(SAMPLE_SUMMARY_WIN);
  return {
    ...base,
    levelUp: 'LEVEL UP! Level 9',
    unlocks: Array.from({ length: unlocks }, (_, i) => ({
      kind: 'tower' as const,
      id: `t${i}`,
      name: `Tower number ${i}`,
      level: 3,
    })),
    tiers: Array.from({ length: tiers }, (_, i) => ({
      tower: 'Pulse Turret',
      text: `Pulse Turret: Path B T3 Rail Conversion ${i}`,
    })),
  };
}

describe('match-end panel fit', () => {
  it('every combination keeps panel and buttons inside the viewport, buttons inside the panel', () => {
    for (const unlocks of [0, 1, 3, 6, 12])
      for (const tiers of [0, 1, 2, 3, 9, 40])
        for (const buttons of [2, 3]) {
          const p = planMatchEnd(worst(unlocks, tiers), buttons);
          const tag = `u${unlocks} t${tiers} b${buttons}`;
          expect(inside(p.panel, VIEW), `${tag} panel`).toBe(true);
          expect(p.buttons).toHaveLength(buttons);
          for (const b of p.buttons) {
            expect(inside(b, p.panel), `${tag} button in panel`).toBe(true);
            expect(inside(b, VIEW), `${tag} button in view`).toBe(true);
            expect(b.h, `${tag} touch target`).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
          }
          // pinned: the buttons sit at a fixed distance from the panel bottom
          const last = p.buttonsNominal[0]!;
          expect(p.top + p.h - (last.y + last.h)).toBe(MATCH_END_LAYOUT.pad - 8);
        }
  });

  it("Colin's screenshot case (win, level up, medal, 1 unlock, 6 tiers) fits without shrinking", () => {
    const r = matchEndRows(SAMPLE_SUMMARY_WIN);
    const p = planMatchEnd({ ...r, unlocks: worst(1, 0).unlocks, tiers: worst(0, 6).tiers }, 3);
    expect(p.sideBySide).toBe(true);
    expect(p.k).toBe(1);
    expect(inside(p.panel, VIEW)).toBe(true);
  });

  it('unlocks and tiers share a row; tier lines cap at 2 plus "+N more"', () => {
    const solo = planMatchEnd(worst(1, 0), 3);
    const both = planMatchEnd(worst(1, 9), 3);
    expect(both.sideBySide).toBe(true);
    expect(both.h).toBeLessThanOrEqual(solo.h + 40 + 3 * 34); // not stacked
    expect(MATCH_END_LAYOUT.maxTierLines).toBe(2);
  });

  it('losses, sandbox and replays stay small and fit too', () => {
    for (const s of [SAMPLE_SUMMARY_SANDBOX as MatchEndSummary, null]) {
      const p = planMatchEnd(s ? matchEndRows(s) : null, 2);
      expect(p.k).toBe(1);
      expect(inside(p.panel, VIEW)).toBe(true);
      for (const b of p.buttons) expect(inside(b, p.panel)).toBe(true);
    }
  });

  it('the scale never goes under the floor and a scaled plan maps rects about the centre', () => {
    const p = planMatchEnd(worst(12, 40), 3, 640, 400); // absurdly short viewport
    expect(p.k).toBe(MATCH_END_LAYOUT.minScale);
    const q = planMatchEnd(worst(12, 40), 3, 640, 700);
    expect(q.k).toBeLessThan(1);
    expect(q.panel.y + q.panel.h / 2).toBeCloseTo(350, 5);
    expect(inside(q.panel, { x: 0, y: 0, w: 1280, h: 700 })).toBe(true);
  });
});
