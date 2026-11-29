/**
 * P3-31: the standard Support Drops and Challenges (src/data/supportDrops.ts, challenges.ts).
 * validateAll, each drop in a headless world, each challenge's rules, Cash Crate in a challenge.
 */
import { describe, expect, it } from 'vitest';
import { challenges } from '@data/challenges';
import { standardContent } from '@data/standard';
import { supportDrops } from '@data/supportDrops';
import { loadContent, validateAll } from '@data/validate';
import { PROGRESSION, challengesUnlocked } from '@meta/progression';
import { defaultProfile } from '@meta/profile';
import { createWorld, type World, type WorldConfig } from '@sim/world';
import { collect, spawn } from './combat-helpers';
import { copy, exec, run } from './helpers';
import { roundPhase } from './p2-01-helpers';
import { p3World } from './p3-02-helpers';

const content = loadContent(copy(standardContent), { partial: true });
const ALL = { 'spike-strip': 5, 'orbital-strike': 5, 'shield-patch': 5, 'cash-crate': 5 };
const mk = (extra: Partial<WorldConfig> = {}, seed = 1): World =>
  createWorld({ content, mapId: 'dustfall-mine', difficultyId: 'medium', ...extra }, seed);
const why = (r: { ok: boolean; reason?: string }) => (r.ok ? null : r.reason);

describe('standard content', () => {
  it('validateAll passes with drops and challenges in the bundle', () => {
    const r = validateAll(copy(standardContent), { partial: true });
    expect(r.errors).toEqual([]);
    // 4 v1.0 drops + the 3 P5-65 ones; later Wave 5 cards may add more
    expect(r.content!.supportDrops.length).toBeGreaterThanOrEqual(4);
    // 5 v1.0 Challenges + Boss Rush (P5-41); later Wave 5 cards may add more
    expect(r.content!.challenges.length).toBeGreaterThanOrEqual(6);
    expect(r.content!.challenges.slice(0, 5).map((c) => c.id)).toEqual([
      'restricted-arsenal',
      'double-plating',
      'nonstop',
      'zero-tolerance',
      'austerity',
    ]);
  });

  it('drops: max 3 each, art keys, only Cash Crate is barred from challenges', () => {
    const original = supportDrops.slice(0, 4); // P5-65 appended three more (own test file)
    expect(original.map((d) => d.id)).toEqual([
      'spike-strip',
      'orbital-strike',
      'shield-patch',
      'cash-crate',
    ]);
    for (const d of original) {
      expect(d.maxPerMatch).toBe(3);
      expect(d.iconKey).toBe(`drop-${d.id}`);
    }
    expect(original.filter((d) => d.allowedInChallenges === false).map((d) => d.id)).toEqual([
      'cash-crate',
    ]);
  });

  it('a typical Medium win buys 1-2 drops', () => {
    const win = (60 + 30) * 1.5 + 60; // PROGRESSION: perRound 1 x 60 + winBonus 30, x1.5, + first win
    const repeat = (60 + 30) * 1.5;
    const cheapest = Math.min(...supportDrops.map((d) => d.shardCost));
    const dearest = Math.max(...supportDrops.map((d) => d.shardCost));
    expect(PROGRESSION.shards.firstWin.medium).toBe(60);
    expect(Math.floor(repeat / cheapest)).toBeLessThanOrEqual(2);
    expect(Math.floor(repeat / dearest)).toBeGreaterThanOrEqual(1);
    expect(Math.floor(win / cheapest)).toBeLessThanOrEqual(3);
  });

  it('challenges unlock with a Medium Standard win on the map', () => {
    expect(PROGRESSION.challengeUnlockDifficulty).toBe('medium');
    const none = defaultProfile();
    expect(challengesUnlocked(none, 'dustfall-mine')).toBe(false);
    const won = {
      medals: { 'dustfall-mine/medium/standard': { wins: 1 } },
    } as unknown as Parameters<typeof challengesUnlocked>[0];
    expect(challengesUnlocked(won, 'dustfall-mine')).toBe(true);
    for (const c of challenges) expect(c.iconKey).toBe('medal-challenge');
  });
});

describe('each drop in a headless world', () => {
  it('Shield Patch +25 lives, Cash Crate +$500', () => {
    const w = mk({ supportDropInventory: ALL });
    const lives = w.state.lives;
    const cash = w.state.cash;
    expect(exec(w, { type: 'useSupportDrop', dropId: 'shield-patch' }).ok).toBe(true);
    expect(exec(w, { type: 'useSupportDrop', dropId: 'cash-crate' }).ok).toBe(true);
    expect(w.state.lives).toBe(lives + 25);
    expect(w.state.cash).toBe(cash + 500);
  });

  // The range map (p3-02-helpers) has a known straight lane: ground y = 450, x = distance.
  const range = (extra: Partial<WorldConfig> = {}) =>
    p3World(extra, (raw) => {
      raw.supportDrops = copy(supportDrops);
    });

  it('Orbital Strike needs a point, hits the circle, credits no tower', () => {
    const w = range({ supportDropInventory: ALL });
    expect(why(w.check({ type: 'useSupportDrop', dropId: 'orbital-strike' }))).toBe(
      'targetRequired',
    );
    spawn(w, 'spark', 600);
    spawn(w, 'spark', 900);
    const pops = collect(w, 'layerPopped');
    expect(exec(w, { type: 'useSupportDrop', dropId: 'orbital-strike', x: 610, y: 450 }).ok).toBe(
      true,
    );
    expect(pops).toHaveLength(1);
    expect(pops[0]!.towerId).toBe(-1);
  });

  it('Spike Strip lays a hazard on the track and pops 20 layers', () => {
    const w = range({ supportDropInventory: ALL });
    expect(why(w.check({ type: 'useSupportDrop', dropId: 'spike-strip' }))).toBe('targetRequired');
    expect(exec(w, { type: 'useSupportDrop', dropId: 'spike-strip', x: 600, y: 450 }).ok).toBe(
      true,
    );
    expect(w.state.hazards).toHaveLength(1);
    for (let i = 0; i < 30; i++) spawn(w, 'spark', 560 - i * 3);
    const pops = collect(w, 'layerPopped');
    roundPhase(w);
    run(w, 60 * 3);
    expect(pops).toHaveLength(20);
  });
});

describe('each challenge', () => {
  const ON = (id: string, difficultyId = 'medium') => ({ challenge: id, difficultyId });

  it('Restricted Arsenal picks 3 towers', () => {
    expect(mk(ON('restricted-arsenal')).state.allowedTowers).toHaveLength(3);
  });
  it('Double Plating doubles HP and fortifies bosses', () => {
    const w = mk(ON('double-plating'));
    expect(w.ruleMods.unitHpMul).toBe(2);
    expect(w.ruleMods.forceFortifiedBosses).toBe(true);
  });
  it('Nonstop and forced auto-start', () => {
    const w = mk(ON('nonstop', 'hard'));
    expect(w.ruleMods.nonstop).toBe(true);
    expect(w.ruleMods.forceAutoStart).toBe(true);
  });
  it('Zero Tolerance: 1 life, hard rules, no life gain', () => {
    const w = mk(ON('zero-tolerance', 'hard'));
    expect(w.state.lives).toBe(1);
    expect(w.ruleMods.noLifeGain).toBe(true);
    expect(w.challenge?.difficulty).toBe('hard');
  });
  it('Austerity bans economy towers and selling', () => {
    const w = mk(ON('austerity', 'hard'));
    expect(w.ruleMods.bannedCategories).toEqual(['economy']);
    expect(w.ruleMods.sellingDisabled).toBe(true);
    expect(
      why(w.check({ type: 'placeTower', towerType: 'ore-extractor', x: 100, y: 100 })),
    ).not.toBeNull();
  });
});

describe('challenge restrictions', () => {
  it('rejects Cash Crate in a challenge, allows the others (not Shield Patch under Zero Tolerance)', () => {
    const w = mk({
      mode: 'challenge',
      challenge: 'austerity',
      difficultyId: 'hard',
      supportDropInventory: ALL,
    });
    expect(why(w.check({ type: 'useSupportDrop', dropId: 'cash-crate' }))).toBe(
      'supportDropUnavailable',
    );
    expect(w.check({ type: 'useSupportDrop', dropId: 'shield-patch' }).ok).toBe(true);
    const z = mk({ challenge: 'zero-tolerance', difficultyId: 'hard', supportDropInventory: ALL });
    expect(why(z.check({ type: 'useSupportDrop', dropId: 'shield-patch' }))).toBe(
      'supportDropUnavailable',
    );
  });
});
