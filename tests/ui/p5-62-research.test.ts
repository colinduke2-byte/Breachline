import { describe, expect, it } from 'vitest';
import {
  COMMAND_PENDING,
  RESEARCH_AVAILABLE_TOWERS,
  RESEARCH_TOWER_GATES,
  research,
  researchFor,
} from '@data/research';
import { progression } from '@data/progression';
import { standardContent } from '@data/standard';
import { loadContent } from '@data/validate';
import {
  PROGRESSION,
  applyMatchOutcome,
  buyResearch,
  legalResearch,
  levelForXp,
  medalBonusPoints,
  researchForMatch,
  researchPoints,
  type MatchOutcome,
} from '@meta/progression';
import { defaultProfile, migrateProfile } from '@meta/profile';
import type { Profile } from '@meta/schema';
import { RESEARCH_POINTS, RESEARCH_PRESETS } from '../../tools/balance/loadouts';
import { BRANCHES } from '../../src/game/ui/research/config';
import {
  branchContentHeight,
  clampScroll,
  layoutResearch,
} from '../../src/game/ui/research/layout';
import { RESEARCH_UI as U } from '../../src/game/ui/research/config';
import { rankInfo } from '../../src/game/ui/research/ranks';
import { ResearchModel, type ResearchHost } from '../../src/game/ui/research/model';

const content = loadContent(standardContent, { partial: true });

function host(level: number, owned: string[] = [], medals: Profile['medals'] = {}) {
  const h = {
    profile: { ...defaultProfile(0), level, research: owned, medals } as Profile,
    now: () => 99,
    commits: 0,
    commit(next: Profile) {
      h.profile = next;
      h.commits++;
    },
  };
  return h satisfies ResearchHost & { commits: number };
}

const closure = (id: string, seen = new Set<string>()): Set<string> => {
  const n = research.find((x) => x.id === id);
  for (const r of n?.requires ?? []) {
    seen.add(r);
    closure(r, seen);
  }
  return seen;
};
const costOf = (ids: Iterable<string>) =>
  [...ids].reduce((s, id) => s + (research.find((n) => n.id === id)?.cost ?? 0), 0);

describe('tree size and shape (P5-62)', () => {
  it('has about 50 nodes: 40 active plus the staged Command branch', () => {
    expect(research.length).toBeGreaterThanOrEqual(40);
    expect(research.length + COMMAND_PENDING.length).toBeGreaterThanOrEqual(46);
    expect(research.length + COMMAND_PENDING.length).toBeLessThanOrEqual(56);
  });

  it('has 5 branches (Command is staged, see docs/requests.md) with 8+ nodes each', () => {
    expect(BRANCHES.map((b) => b.id)).toEqual([
      'kinetic',
      'ordnance',
      'tech',
      'logistics',
      'command',
    ]);
    for (const b of ['kinetic', 'ordnance', 'tech', 'logistics'] as const)
      expect(research.filter((n) => n.branch === b).length).toBeGreaterThanOrEqual(8);
    expect(COMMAND_PENDING.length).toBeGreaterThanOrEqual(7);
    expect(COMMAND_PENDING.every((n) => n.branch === 'command')).toBe(true);
  });

  it('every branch has a capstone that needs at least 8 points in its ancestors', () => {
    for (const b of ['kinetic', 'ordnance', 'tech', 'logistics'] as const) {
      const cap = research.find((n) => n.id === `${b}-10`)!;
      expect(cap.cost).toBeGreaterThanOrEqual(2);
      expect(costOf(closure(cap.id))).toBeGreaterThanOrEqual(8);
      // nothing in the branch is deeper than the capstone
      const depths = layoutResearch(research);
      const capRow = depths.get(cap.id)!.row;
      for (const n of research.filter((x) => x.branch === b))
        expect(depths.get(n.id)!.row).toBeLessThanOrEqual(capRow);
    }
  });

  it('the staged Command capstone also needs 8+ points before it, using hero ids that exist', () => {
    const byId = new Map(COMMAND_PENDING.map((n) => [n.id, n]));
    const seen = new Set<string>();
    const walk = (id: string) => {
      for (const r of byId.get(id)!.requires) {
        seen.add(r);
        walk(r);
      }
    };
    const cap = COMMAND_PENDING.find((n) => n.requires.length === 2)!;
    walk(cap.id);
    expect([...seen].reduce((s, id) => s + byId.get(id)!.cost, 0)).toBeGreaterThanOrEqual(8);
    const heroes = new Set((standardContent.heroes ?? []).map((h) => h.id));
    for (const n of COMMAND_PENDING)
      for (const e of n.effects)
        if (e.effect === 'towerBuff')
          for (const t of e.selector.towerIds ?? []) expect(heroes.has(t)).toBe(true);
  });

  it('has multi-rank nodes of 1 to 3 ranks that chain through requires', () => {
    const multi = research.filter((n) => (rankInfo(research, n.id)?.total ?? 1) > 1);
    expect(multi.length).toBeGreaterThanOrEqual(6);
    for (const n of multi) {
      const r = rankInfo(research, n.id)!;
      expect(r.total).toBeLessThanOrEqual(3);
      if (r.prev) {
        expect(n.requires).toContain(r.prev);
        expect(rankInfo(research, r.prev)!.next).toBe(n.id);
      }
    }
    const qc = rankInfo(research, 'kinetic-9')!;
    expect(qc).toMatchObject({ family: 'Quick Cycling', rank: 3, total: 3, prev: 'kinetic-8' });
    expect(rankInfo(research, 'kinetic-1')).toBeNull();
  });

  it('stays within the limits: mul <= 1.10, no pathMods, unique stackKeys, unique ids', () => {
    const keys: string[] = [];
    for (const n of [...research, ...COMMAND_PENDING])
      for (const e of n.effects)
        if (e.effect === 'towerBuff') {
          keys.push(e.buff.stackKey);
          expect(e.buff.pathMods).toBeUndefined();
          expect(e.selector.scope).toBe('global');
          for (const m of Object.values(e.buff.mul)) expect(m).toBeLessThanOrEqual(1.1);
        }
    expect(new Set(keys).size).toBe(keys.length);
    const ids = [...research, ...COMMAND_PENDING].map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('is within the real bundle validation', () => {
    expect(content.research.map((n) => n.id)).toEqual(research.map((n) => n.id));
  });
});

describe('Wave 5 tower nodes are hidden until the tower exists', () => {
  it('has one node per new tower, inactive without the tower', () => {
    expect(RESEARCH_TOWER_GATES.map((g) => g.towerId).sort()).toEqual([
      'gravity-well',
      'inferno',
      'radar',
    ]);
    const V1 = RESEARCH_AVAILABLE_TOWERS.filter(
      (t) => !RESEARCH_TOWER_GATES.some((g) => g.towerId === t),
    );
    const base = researchFor(V1).map((n) => n.id);
    for (const g of RESEARCH_TOWER_GATES) expect(base).not.toContain(g.nodeId);
  });

  it('adds each gated node when its tower is present, referencing the tower id', () => {
    const all = researchFor([
      ...new Set([...RESEARCH_AVAILABLE_TOWERS, 'gravity-well', 'radar', 'inferno']),
    ]);
    const shown = RESEARCH_TOWER_GATES.filter((g) =>
      RESEARCH_AVAILABLE_TOWERS.includes(g.towerId),
    ).length;
    expect(all).toHaveLength(research.length + 3 - shown);
    for (const g of RESEARCH_TOWER_GATES) {
      const n = all.find((x) => x.id === g.nodeId)!;
      const e = n.effects[0]!;
      expect(e.effect === 'towerBuff' && e.selector.towerIds).toEqual([g.towerId]);
      expect(n.requires.every((r) => all.some((x) => x.id === r))).toBe(true);
    }
  });

  it('flags a bundle that has a Wave 5 tower whose node is still hidden', () => {
    const present = new Set((standardContent.towers ?? []).map((t) => t.id));
    for (const g of RESEARCH_TOWER_GATES)
      expect(
        research.some((n) => n.id === g.nodeId),
        g.towerId,
      ).toBe(present.has(g.towerId));
  });
});

describe('points and levels', () => {
  it('max level is 30 with a strictly rising curve whose levels 2-10 are unchanged', () => {
    expect(PROGRESSION.maxLevel).toBe(30);
    expect(progression.levelXp).toHaveLength(29);
    expect(progression.levelXp.slice(0, 9)).toEqual([
      300, 750, 1300, 2000, 2800, 3800, 5000, 6500, 8500,
    ]);
    expect(levelForXp(8500)).toBe(10);
    expect(levelForXp(1e9)).toBe(30);
    const gaps = progression.levelXp.map((v, i) => v - (progression.levelXp[i - 1] ?? 0));
    // early levels are fast, later ones cost a few games each (a Hard win is about 1,500 XP)
    expect(gaps[0]).toBeLessThanOrEqual(300);
    expect(gaps[gaps.length - 1]).toBeLessThanOrEqual(4500);
    for (let i = 1; i < gaps.length; i++) expect(gaps[i]).toBeGreaterThanOrEqual(gaps[i - 1]!);
  });

  it('1 point per level: 30 at max, and total points are about 70% of the tree', () => {
    const p = { ...defaultProfile(0), level: 30 };
    const total = researchPoints(p, { research }).total;
    expect(total).toBe(30 + 0);
    const tree = research.reduce((s, n) => s + n.cost, 0);
    const maps = (standardContent.maps ?? []).length;
    const ratio = (total + maps) / tree; // every map gold
    expect(ratio).toBeGreaterThan(0.6);
    expect(ratio).toBeLessThan(0.85);
    expect(total).toBeLessThan(tree); // choices matter
  });

  it('a gold (Hard Standard) medal gives +1 once per map, other medals give nothing', () => {
    const win = { wins: 1, bestRound: 80 };
    const medals = {
      'dustfall-mine/hard/standard': win,
      'verdant-hollow/hard/standard': { wins: 5, bestRound: 80 },
      'rimeholm-colony/medium/standard': win,
      'rimeholm-colony/easy/standard': win,
      'dustfall-mine/hard/freeplay': win,
      'dustfall-mine/challenge/c1': win,
      'cinder-rift/hard/standard': { wins: 0, bestRound: 50 },
    };
    expect(medalBonusPoints({ medals })).toBe(2);
    const p = { ...defaultProfile(0), level: 4, medals };
    expect(researchPoints(p, { research }).total).toBe(6);
  });

  it('a first gold win pays +1 research point in the match-end summary, a repeat does not', () => {
    const o = (over: Partial<MatchOutcome> = {}): MatchOutcome => ({
      mapId: 'dustfall-mine',
      difficultyId: 'hard',
      mode: 'standard',
      result: 'won',
      round: 80,
      finalRound: 80,
      towerPops: {},
      towerCash: {},
      ...over,
    });
    const first = applyMatchOutcome(defaultProfile(0), o(), content, 1);
    const levels = first.summary.levelUps.length;
    expect(first.summary.researchPointsGained).toBe(levels + 1);
    const again = applyMatchOutcome(first.profile, o(), content, 2);
    expect(again.summary.researchPointsGained).toBe(again.summary.levelUps.length);
    const med = applyMatchOutcome(defaultProfile(0), o({ difficultyId: 'medium' }), content, 1);
    expect(med.summary.researchPointsGained).toBe(med.summary.levelUps.length);
  });
});

describe('legal research, migration and respec', () => {
  it('keeps old spent points for nodes that still stand (no refund, nothing lost)', () => {
    const owned = ['kinetic-1', 'kinetic-2', 'kinetic-3', 'logistics-1', 'logistics-2'];
    const p = { ...defaultProfile(0), level: 10, research: owned };
    expect(legalResearch(p, { research })).toEqual(owned);
    expect(researchPoints(p, { research })).toEqual({ total: 10, spent: 5, available: 5 });
  });

  it('refunds removed nodes, broken chains and over-budget buys', () => {
    const p = {
      ...defaultProfile(0),
      level: 3,
      research: ['gone-node', 'kinetic-2', 'kinetic-1', 'tech-5', 'logistics-1', 'logistics-3'],
    };
    // gone-node unknown; kinetic-2 needs kinetic-1 (bought after: still ok); tech-5 broken chain;
    // 3 points: kinetic-1, kinetic-2, logistics-1 fit, logistics-3 is over budget
    expect(legalResearch(p, { research })).toEqual(['kinetic-1', 'kinetic-2', 'logistics-1']);
    expect(researchForMatch(p, { research })).toEqual(['kinetic-1', 'kinetic-2', 'logistics-1']);
  });

  it('the model refunds an illegal save once on open (sync) and then does nothing', () => {
    const h = host(2, ['tech-5', 'kinetic-1', 'ghost']);
    const m = new ResearchModel(research, h);
    expect(m.sync()).toBe(2);
    expect(h.profile.research).toEqual(['kinetic-1']);
    expect(h.commits).toBe(1);
    expect(m.sync()).toBe(0);
    expect(h.commits).toBe(1);
    expect(m.points.available).toBe(1);
  });

  it('respec is free: it refunds every point, any number of times', () => {
    const h = host(6, ['kinetic-1', 'kinetic-2', 'kinetic-8']);
    const m = new ResearchModel(research, h);
    expect(m.reset()).toBe(3);
    expect(h.profile.research).toEqual([]);
    expect(m.points).toEqual({ total: 6, spent: 0, available: 6 });
    expect(m.buy('kinetic-1')).toEqual({ ok: true });
    expect(m.reset()).toBe(1);
  });

  it('a version-1 profile with old research migrates unchanged and still validates', () => {
    const old = {
      ...defaultProfile(0),
      xp: 8500,
      level: 10,
      research: ['kinetic-1', 'tech-1'],
    };
    const r = migrateProfile(old);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.profile.research).toEqual(['kinetic-1', 'tech-1']);
    expect(r.profile.level).toBe(10);
    expect(researchPoints(r.profile, { research }).available).toBe(8);
  });

  it('buying walks a rank chain in order', () => {
    const p = { ...defaultProfile(0), level: 10, research: ['kinetic-1', 'kinetic-2'] };
    expect(buyResearch(p, { research }, 'kinetic-9', 0)).toMatchObject({
      ok: false,
      reason: 'requiresMissing',
    });
    const a = buyResearch(p, { research }, 'kinetic-8', 0);
    expect(a.ok).toBe(true);
  });
});

describe('balance runner presets', () => {
  it('every preset is still a legal 10-point build (the default loadout is unchanged)', () => {
    expect(RESEARCH_POINTS).toBe(10);
    for (const [name, ids] of Object.entries(RESEARCH_PRESETS)) {
      const p = { ...defaultProfile(0), level: 10, research: [...ids] };
      expect(legalResearch(p, { research }), name).toEqual([...ids]);
    }
  });
});

describe('pannable tree geometry', () => {
  it('a branch taller than the viewport scrolls, clamped to its content', () => {
    const h = branchContentHeight(research, 'kinetic');
    expect(h).toBeGreaterThan(U.viewport.h);
    expect(clampScroll(-50, h)).toBe(0);
    expect(clampScroll(1e6, h)).toBe(h - U.viewport.h);
    expect(clampScroll(100, 100)).toBe(0);
  });
  it('the last row of every branch can be scrolled fully into view', () => {
    const pos = layoutResearch(research);
    for (const b of ['kinetic', 'ordnance', 'tech', 'logistics']) {
      const h = branchContentHeight(research, b, pos);
      const maxScroll = clampScroll(1e6, h);
      for (const n of research.filter((x) => x.branch === b)) {
        const y = pos.get(n.id)!.y - maxScroll;
        expect(y + U.nodeSize / 2 + 70).toBeLessThanOrEqual(U.viewport.h);
      }
    }
  });
});
