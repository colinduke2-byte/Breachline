import { describe, expect, it } from 'vitest';
import { research } from '@data/research';
import { standardContent } from '@data/standard';
import { defaultProfile } from '@meta/profile';
import type { Profile } from '@meta/schema';
import { GAME_HEIGHT, GAME_WIDTH, MIN_TOUCH_TARGET } from '../../src/game/layout';
import { BRANCHES, RESEARCH_UI as U } from '../../src/game/ui/research/config';
import { REJECT_TEXT, effectLines } from '../../src/game/ui/research/format';
import { layoutResearch } from '../../src/game/ui/research/layout';
import { ResearchModel, type ResearchHost } from '../../src/game/ui/research/model';

const names = new Map((standardContent.towers ?? []).map((t) => [t.id, t.name]));
const node = (id: string) => research.find((n) => n.id === id)!;

function host(level: number, owned: string[] = []): ResearchHost & { commits: number } {
  const h = {
    profile: { ...defaultProfile(0), level, research: owned } as Profile,
    now: () => 1234,
    commits: 0,
    commit(next: Profile) {
      h.profile = next;
      h.commits++;
    },
  };
  return h;
}

describe('effect text', () => {
  it('shows the exact numbers', () => {
    expect(effectLines(node('kinetic-1'), names)).toEqual(['+5% range: Pulse Turret']);
    expect(effectLines(node('kinetic-5'), names)).toEqual([
      '+1 pierce: Pulse Turret and Scatter Node',
    ]);
    expect(effectLines(node('tech-1'), names)).toEqual(['+5 range: every attack tower']);
    expect(effectLines(node('tech-5'), names)[0]).toBe(
      '+4% fire rate: Arc Coil, Laser Lance and Cryo Emitter',
    );
    expect(effectLines(node('logistics-1'), names)).toEqual(['+$25 starting cash']);
    expect(effectLines(node('logistics-2'), names)).toEqual(['+1 life at the end of every round']);
  });

  it('every node has qualitative text and at least one effect line', () => {
    for (const n of research) {
      expect(n.description.length).toBeGreaterThan(10);
      for (const l of effectLines(n, names)) expect(l).not.toMatch(/undefined|NaN/);
    }
  });
});

describe('layout', () => {
  // P5-62: a tab per branch, one pannable viewport (the P3-21 column layout is gone).
  const pos = layoutResearch(research);
  it('places every node inside the viewport width, clear of the detail panel', () => {
    expect(pos.size).toBe(research.length);
    for (const n of research) {
      const p = pos.get(n.id)!;
      expect(p.x - U.nodeSize / 2).toBeGreaterThanOrEqual(0);
      expect(p.x + U.nodeSize / 2).toBeLessThanOrEqual(U.viewport.w);
      expect(U.viewport.x + p.x + U.nodeSize / 2).toBeLessThan(U.detail.x);
    }
  });
  it('children sit below their requirements and no two nodes of a branch overlap', () => {
    for (const n of research)
      for (const r of n.requires) expect(pos.get(n.id)!.y).toBeGreaterThan(pos.get(r)!.y);
    for (const b of BRANCHES) {
      const all = research.filter((n) => n.branch === b.id).map((n) => pos.get(n.id)!);
      for (let i = 0; i < all.length; i++)
        for (let j = i + 1; j < all.length; j++) {
          const a = all[i]!;
          const c = all[j]!;
          const apart =
            Math.abs(a.x - c.x) >= U.labelWidth || Math.abs(a.y - c.y) >= U.nodeSize + 60;
          expect(apart).toBe(true);
        }
    }
  });
  it('touch targets, panel and buttons fit', () => {
    expect(U.nodeSize).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    expect(U.labelWidth).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    expect(U.buyBtn.h).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    expect(U.backBtn.h).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    expect(U.resetBtn.h).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    expect(U.tabs.h).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    expect(U.detail.x + U.detail.w).toBeLessThanOrEqual(GAME_WIDTH);
    expect(U.detail.y + U.detail.h).toBeLessThanOrEqual(GAME_HEIGHT);
    expect(U.viewport.x + U.viewport.w).toBeLessThanOrEqual(U.detail.x);
    expect(U.viewport.y + U.viewport.h).toBeLessThanOrEqual(GAME_HEIGHT);
    expect(U.tabs.x + (BRANCHES.length - 1) * U.tabs.pitch + U.tabs.w).toBeLessThanOrEqual(
      U.viewport.x + U.viewport.w,
    );
    expect(U.labelFont).toBeGreaterThanOrEqual(22);
  });
});

describe('research model', () => {
  it('statuses: owned / available / unaffordable / locked', () => {
    const m = new ResearchModel(research, host(2, ['kinetic-1']));
    expect(m.points).toEqual({ total: 2, spent: 1, available: 1 });
    expect(m.status('kinetic-1')).toBe('owned');
    expect(m.status('kinetic-2')).toBe('available');
    expect(m.status('kinetic-4')).toBe('locked');
    expect(m.missingRequirements('kinetic-4')).toEqual(['Quick Cycling']);
    const poor = new ResearchModel(research, host(1, ['kinetic-1']));
    expect(poor.status('kinetic-2')).toBe('unaffordable');
  });

  it('buy spends points, commits once, and rejects with a reason', () => {
    const h = host(2);
    const m = new ResearchModel(research, h);
    expect(m.buy('kinetic-2')).toEqual({ ok: false, reason: 'requiresMissing' });
    expect(h.commits).toBe(0);
    expect(m.buy('kinetic-1')).toEqual({ ok: true });
    expect(h.commits).toBe(1);
    expect(h.profile.research).toEqual(['kinetic-1']);
    expect(h.profile.updatedAt).toBe(1234);
    expect(m.buy('kinetic-1')).toEqual({ ok: false, reason: 'owned' });
    expect(m.buy('kinetic-2')).toEqual({ ok: true });
    expect(m.buy('kinetic-3')).toEqual({ ok: false, reason: 'notEnoughPoints' });
    expect(REJECT_TEXT.notEnoughPoints).toMatch(/points/);
    expect(m.points.available).toBe(0);
  });

  it('capstones cost 2 and need both parents', () => {
    const m = new ResearchModel(research, host(10, ['kinetic-1', 'kinetic-2', 'kinetic-3']));
    expect(m.status('kinetic-5')).toBe('locked');
    m.buy('kinetic-4');
    expect(m.status('kinetic-5')).toBe('available');
    const before = m.points.available;
    m.buy('kinetic-5');
    expect(m.points.available).toBe(before - 2);
  });

  it('reset refunds everything and is a no-op when nothing is owned', () => {
    const h = host(5, ['logistics-1', 'logistics-2']);
    const m = new ResearchModel(research, h);
    expect(m.reset()).toBe(2);
    expect(h.profile.research).toEqual([]);
    expect(m.points.available).toBe(5);
    const commits = h.commits;
    expect(m.reset()).toBe(0);
    expect(h.commits).toBe(commits);
  });

  it('default selection is the first buyable node', () => {
    expect(new ResearchModel(research, host(1)).defaultSelection()).toBe('kinetic-1');
    expect(new ResearchModel(research, host(2, ['kinetic-1'])).defaultSelection()).toBe(
      'kinetic-2',
    );
    // nothing affordable: falls back to the first node
    expect(new ResearchModel(research, host(1, ['kinetic-1'])).defaultSelection()).toBe(
      'kinetic-1',
    );
  });
});
