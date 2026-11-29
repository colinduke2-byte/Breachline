import { describe, expect, it } from 'vitest';
import { progression } from '@data/progression';
import { standardContent } from '@data/standard';
import { loadContent } from '@data/validate';
import type { GameContent } from '@data/schemas';
import {
  PROGRESSION,
  ProgressionSchema,
  applyMatchOutcome,
  buyResearch,
  buySupportDrop,
  canBuyResearch,
  challengesUnlocked,
  consumeSupportDrops,
  defaultProfile,
  isUnlocked,
  levelForXp,
  levelProgress,
  matchXp,
  medalEarned,
  medalKey,
  researchForMatch,
  researchPoints,
  roundsSurvived,
  towerXpGain,
  unlocksBetween,
  worldInputsFor,
  type MatchOutcome,
  type Profile,
} from '@meta/index';

const content: GameContent = loadContent(JSON.parse(JSON.stringify(standardContent)), {
  partial: true,
});

/** Content with research + drops for the purchase tests (P3-02 / Sonnet fill the real ones). */
const extra: GameContent = {
  ...content,
  research: [
    {
      id: 'k1',
      name: 'K1',
      description: 'd',
      branch: 'kinetic',
      cost: 1,
      requires: [],
      effects: [{ effect: 'startCash', add: 50 }],
    },
    {
      id: 'k2',
      name: 'K2',
      description: 'd',
      branch: 'kinetic',
      cost: 2,
      requires: ['k1'],
      effects: [{ effect: 'startCash', add: 50 }],
    },
  ],
  supportDrops: [
    {
      id: 'cash-crate',
      name: 'Cash Crate',
      description: 'd',
      shardCost: 40,
      maxPerMatch: 3,
      targeting: 'none',
      allowedInChallenges: false,
      effects: [{ effect: 'cash', add: 500 }] as never,
      iconKey: 'drop-cash-crate',
    },
  ],
};

const outcome = (o: Partial<MatchOutcome>): MatchOutcome => ({
  mapId: 'dustfall-mine',
  difficultyId: 'medium',
  mode: 'standard',
  result: 'lost',
  round: 30,
  finalRound: 60,
  towerPops: {},
  towerCash: {},
  ...o,
});

describe('progression table', () => {
  it('validates against ProgressionSchema', () => {
    expect(ProgressionSchema.safeParse(progression).success).toBe(true);
  });
  it('rejects a non-increasing or wrong-length level table', () => {
    expect(ProgressionSchema.safeParse({ ...progression, levelXp: [1, 2] }).success).toBe(false);
    const bad = [...progression.levelXp];
    bad[3] = bad[2]!;
    expect(ProgressionSchema.safeParse({ ...progression, levelXp: bad }).success).toBe(false);
  });
});

describe('levels', () => {
  it('levelForXp follows the thresholds and caps at maxLevel', () => {
    expect(levelForXp(0)).toBe(1);
    expect(levelForXp(299)).toBe(1);
    expect(levelForXp(300)).toBe(2);
    expect(levelForXp(8499)).toBe(9);
    expect(levelForXp(8500)).toBe(10);
    expect(levelForXp(1e9)).toBe(PROGRESSION.maxLevel);
  });
  it('levelProgress gives the bar, null span at max', () => {
    expect(levelProgress(400)).toEqual({ level: 2, into: 100, span: 450 });
    expect(levelProgress(9000).span).toBe(2100); // P5-62: level 10 is no longer the cap
    expect(levelProgress(1e6).span).toBeNull();
  });
});

describe('unlocks (PLAN §1.7)', () => {
  it('start with Pulse, Scatter, Sniper; Missile 2 … Laser 7', () => {
    const at1 = content.towers
      .filter((t) => isUnlocked(content, { level: 1 }, t.id))
      .map((t) => t.id);
    expect(at1.sort()).toEqual(['pulse-turret', 'rail-sniper', 'scatter-node']);
    const V1 = new Set([
      'missile-battery',
      'cryo-emitter',
      'arc-coil',
      'vega',
      'drone-bay',
      'ore-extractor',
      'laser-lance',
      'juno',
    ]);
    // wave 5 towers unlock later in the same span; this pins the v1.0 order only
    expect(
      unlocksBetween(content, 1, 10)
        .filter((u) => V1.has(u.id))
        .map((u) => [u.id, u.level]),
    ).toEqual([
      ['missile-battery', 2],
      ['cryo-emitter', 3],
      ['arc-coil', 4],
      ['vega', 4], // hero (P3-30)
      ['drone-bay', 5],
      ['ore-extractor', 6],
      ['laser-lance', 7],
      ['juno', 7], // hero (P5-40)
    ]);
    expect(isUnlocked(content, { level: 1 }, 'laser-lance', true)).toBe(true);
  });

  it('a typical first 10 games reach every unlock (level 7) and stay below max', () => {
    // Easy losses → Easy win → Medium losses → Medium wins → a Hard attempt.
    const games: Partial<MatchOutcome>[] = [
      { difficultyId: 'easy', finalRound: 40, round: 22 },
      { difficultyId: 'easy', finalRound: 40, round: 31 },
      { difficultyId: 'easy', finalRound: 40, round: 40, result: 'won' },
      { round: 28 },
      { round: 41 },
      { round: 52 },
      { round: 60, result: 'won' },
      { difficultyId: 'hard', finalRound: 80, round: 35 },
      { mapId: 'verdant-hollow', round: 47 },
      { mapId: 'verdant-hollow', round: 60, result: 'won' },
    ];
    let p = defaultProfile();
    const levels: number[] = [];
    for (const g of games) {
      p = applyMatchOutcome(p, outcome(g), content, 0).profile;
      levels.push(p.level);
    }
    expect(levels[games.length - 1]).toBeGreaterThanOrEqual(7);
    expect(levels[games.length - 1]).toBeLessThan(PROGRESSION.maxLevel);
    expect(levels[4]).toBeLessThan(7); // not everything after 5 games
    const unlocked = content.towers.every((t) => isUnlocked(content, p, t.id));
    expect(unlocked).toBe(true);
  });
});

describe('match XP and shards', () => {
  it('rounds survived per result kind', () => {
    expect(roundsSurvived({ result: 'won', round: 60, finalRound: 60 })).toBe(60);
    expect(roundsSurvived({ result: 'lost', round: 30, finalRound: 60 })).toBe(29);
    expect(roundsSurvived({ result: 'lost', round: 0, finalRound: 60 })).toBe(0);
    expect(roundsSurvived({ result: 'freeplayEnd', round: 66, finalRound: 60 })).toBe(5);
  });

  it('XP scales by difficulty, win bonus, challenge; sandbox pays nothing', () => {
    expect(matchXp(outcome({ difficultyId: 'easy', round: 11 }))).toBe(100);
    expect(matchXp(outcome({ round: 11 }))).toBe(125);
    expect(matchXp(outcome({ result: 'won', round: 60 }))).toBe(Math.round((600 + 200) * 1.25));
    expect(matchXp(outcome({ mode: 'challenge', challengeId: 'c', round: 11 }))).toBe(
      Math.round(100 * 1.25 * 1.5),
    );
    expect(matchXp(outcome({ mode: 'sandbox', round: 50 }))).toBe(0);
    expect(matchXp(outcome({ result: 'freeplayEnd', round: 71 }))).toBe(Math.round(5 * 10 * 1.25));
  });

  it('shards = base × difficulty multiplier + first-win bonus (first win only)', () => {
    const p = defaultProfile();
    const win = outcome({ difficultyId: 'hard', finalRound: 80, round: 80, result: 'won' });
    const a = applyMatchOutcome(p, win, content, 0);
    expect(a.summary.shards.base).toBe(Math.round((80 + 30) * 2));
    expect(a.summary.shards.firstWinBonus).toBe(100);
    expect(a.summary.medal).toEqual({
      kind: 'gold',
      key: 'dustfall-mine/hard/standard',
      isNew: true,
    });
    const b = applyMatchOutcome(a.profile, win, content, 0);
    expect(b.summary.shards.firstWinBonus).toBe(0);
    expect(b.summary.medal?.isNew).toBe(false);
    expect(b.profile.shards).toBe(a.summary.shards.total + b.summary.shards.total);
    expect(b.profile.medals['dustfall-mine/hard/standard']).toEqual({ wins: 2, bestRound: 80 });
  });

  it('a loss records bestRound but no medal; challenges unlock after a Medium win', () => {
    let p = applyMatchOutcome(defaultProfile(), outcome({ round: 33 }), content, 0).profile;
    const ref = { mapId: 'dustfall-mine', difficultyId: 'medium', mode: 'standard' as const };
    expect(p.medals[medalKey(ref)]).toEqual({ wins: 0, bestRound: 33 });
    expect(medalEarned(p, ref)).toBeNull();
    expect(challengesUnlocked(p, 'dustfall-mine')).toBe(false);
    p = applyMatchOutcome(p, outcome({ round: 60, result: 'won' }), content, 0).profile;
    expect(medalEarned(p, ref)).toBe('silver');
    expect(challengesUnlocked(p, 'dustfall-mine')).toBe(true);
    expect(challengesUnlocked(p, 'verdant-hollow')).toBe(false);
  });

  it('level-ups report levels, research points and unlocks', () => {
    const p: Profile = { ...defaultProfile(), xp: 250 };
    const r = applyMatchOutcome(p, outcome({ round: 60, result: 'won' }), content, 7);
    // 250 + 1000 = 1250 → level 3
    expect(r.summary.xp).toMatchObject({
      gained: 1000,
      before: 250,
      after: 1250,
      levelBefore: 1,
      levelAfter: 3,
    });
    expect(r.summary.levelUps).toEqual([2, 3]);
    expect(r.summary.researchPointsGained).toBe(2);
    expect(r.summary.unlocks.map((u) => u.id)).toEqual(['missile-battery', 'cryo-emitter']);
    expect(r.profile.unlocks).toEqual(['missile-battery', 'cryo-emitter']);
    expect(r.profile.updatedAt).toBe(7);
    expect(r.profile.stats).toMatchObject({ matches: 1, wins: 1, bestRound: 60, xpEarned: 1000 });
  });

  it('sandbox returns the profile unchanged', () => {
    const p = defaultProfile();
    const r = applyMatchOutcome(
      p,
      outcome({ mode: 'sandbox', towerPops: { 'pulse-turret': 999 } }),
      content,
      0,
    );
    expect(r.profile).toBe(p);
    expect(r.summary.awarded).toBe(false);
  });
});

describe('tower XP (P5-56: Pulse T3 250 / T4 900, cap 450 per match)', () => {
  it('pops and economy cash both count, capped per match', () => {
    expect(towerXpGain(100, 0)).toBe(20);
    expect(towerXpGain(0, 500)).toBe(50);
    expect(towerXpGain(1e6, 0)).toBe(PROGRESSION.towerXp.maxPerMatch);
  });

  it('a heavily used tower opens T3 in its first game and T4 in its second (never in one)', () => {
    let p = defaultProfile();
    const tiers: string[][] = [];
    for (let g = 0; g < 4; g++) {
      const r = applyMatchOutcome(p, outcome({ towerPops: { 'pulse-turret': 5000 } }), content, 0);
      p = r.profile;
      tiers.push(r.summary.towers[0]!.tiersUnlocked.map((t) => `${t.path}:${t.tier}`));
    }
    // P5-56 cap 450/match + P6-11 path C and T5 (T3 250, T4 900; G6-fix-t5: T5 1350, was 1800,
    // so the T5 opens one game after T4 instead of two)
    expect(tiers).toEqual([
      ['0:3', '1:3', '2:3'],
      ['0:4', '1:4', '2:4'],
      ['0:5', '1:5', '2:5'],
      [],
    ]);
    expect(p.towerXp['pulse-turret']).toBe(4 * PROGRESSION.towerXp.maxPerMatch);
    expect(p.stats.pops).toBe(20000);
  });

  it('unknown tower types (heroes, removed towers) are ignored', () => {
    const r = applyMatchOutcome(
      defaultProfile(),
      outcome({ towerPops: { 'no-such': 50 } }),
      content,
      0,
    );
    expect(r.summary.towers).toEqual([]);
    expect(r.profile.towerXp).toEqual({});
  });
});

describe('research and Support Drops', () => {
  it('1 point per level; requires and points are enforced', () => {
    const p: Profile = { ...defaultProfile(), xp: 300, level: 2 };
    expect(researchPoints(p, extra)).toEqual({ total: 2, spent: 0, available: 2 });
    expect(canBuyResearch(p, extra, 'k2')).toBe('requiresMissing');
    expect(canBuyResearch(p, extra, 'nope')).toBe('unknownNode');
    const a = buyResearch(p, extra, 'k1', 0);
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    expect(canBuyResearch(a.profile, extra, 'k1')).toBe('owned');
    expect(canBuyResearch(a.profile, extra, 'k2')).toBe('notEnoughPoints');
  });

  it('research for the match is in content order and drops unknown ids', () => {
    expect(researchForMatch({ research: ['k2', 'gone', 'k1'] }, extra)).toEqual(['k1', 'k2']);
  });

  it('drops cost shards and are consumed (never below 0)', () => {
    const p: Profile = { ...defaultProfile(), shards: 100 };
    const a = buySupportDrop(p, extra, 'cash-crate', 0);
    expect(a.ok && a.profile.shards).toBe(60);
    if (!a.ok) return;
    const b = buySupportDrop(a.profile, extra, 'cash-crate', 0);
    expect(b.ok).toBe(true);
    if (!b.ok) return;
    expect(buySupportDrop(b.profile, extra, 'cash-crate', 0)).toEqual({
      ok: false,
      reason: 'notEnoughShards',
    });
    expect(buySupportDrop(b.profile, extra, 'x', 0)).toEqual({ ok: false, reason: 'unknownDrop' });
    expect(consumeSupportDrops(b.profile, { 'cash-crate': 5 }, 0).supportDrops['cash-crate']).toBe(
      0,
    );
  });
});

describe('worldInputsFor', () => {
  it('passes level, tower XP, research and inventory; sandbox gets the sim default', () => {
    const p: Profile = {
      ...defaultProfile(),
      xp: 800,
      level: 3,
      towerXp: { 'pulse-turret': 320 },
      research: ['k1'],
      supportDrops: { 'cash-crate': 2, removed: 4 },
    };
    expect(worldInputsFor(p, extra, 'standard', { unlockAll: false })).toEqual({
      unlocks: {
        unlockAll: false,
        playerLevel: 3,
        towerXp: { 'pulse-turret': 320 },
        xpRates: { ...PROGRESSION.towerXp }, // P5-56
      },
      research: ['k1'],
      supportDropInventory: { 'cash-crate': 2 },
    });
    expect(worldInputsFor(p, extra, 'standard', { unlockAll: true }).unlocks?.unlockAll).toBe(true);
    expect(worldInputsFor(p, extra, 'sandbox', { unlockAll: false })).toEqual({});
  });
});
