/**
 * P5-64: medal records for Breach and the modes. Acceptance: each map x {Easy, Medium, Hard,
 * Breach} has a medal slot with a bronze / silver / gold / black style, each mode has a medal
 * scored from its best run, Breach unlocks on a Hard win, Deflation records its own best, and old
 * mode records migrate.
 */
import { describe, expect, it } from 'vitest';
import { DIFFICULTY_MEDAL_STYLE, MEDAL_STYLE_ORDER, MODE_MEDALS } from '@data/difficulties';
import { standardContent } from '@data/standard';
import {
  MODE_RECORDS_KEY,
  applyMatchOutcome,
  matchShards,
  MODE_RECORDS_VERSION,
  breachUnlocked,
  defaultProfile,
  emptyModeRecords,
  loadModeRecords,
  mapMedalStyle,
  medalBoard,
  medalKey,
  medalKindFor,
  migrateModeRecords,
  modeMedalStyle,
  modeMedals,
  recordDeflation,
  recordModeMatch,
  standardMedals,
  type ModeBest,
  type ModeStorage,
  type Profile,
} from '@meta/index';

class MemStorage implements ModeStorage {
  data = new Map<string, string>();
  getItem(k: string): string | null {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.data.set(k, v);
  }
}

const win = (mapId: string, difficultyId: string) => ({
  [medalKey({ mapId, difficultyId, mode: 'standard' })]: { wins: 1, bestRound: 80 },
});
const withMedals = (m: Profile['medals']): Profile => ({ ...defaultProfile(0), medals: m });
const best = (rounds: number, seconds: number, won: boolean): ModeBest => ({
  score: 0,
  rounds,
  seconds,
  won,
  plays: 1,
});

describe('Standard medals', () => {
  it('styles climb bronze, silver, gold, black with the difficulty', () => {
    expect(MEDAL_STYLE_ORDER).toEqual(['bronze', 'silver', 'gold', 'black']);
    expect(['easy', 'medium', 'hard', 'breach'].map((d) => DIFFICULTY_MEDAL_STYLE[d])).toEqual([
      'bronze',
      'silver',
      'gold',
      'black',
    ]);
  });

  it('a fresh profile has four empty slots per map, Breach last', () => {
    const s = standardMedals(defaultProfile(0), 'dustfall-mine');
    expect(s.map((x) => x.difficultyId)).toEqual(['easy', 'medium', 'hard', 'breach']);
    expect(s.every((x) => x.style === null && x.textureKey === 'medal-empty')).toBe(true);
    expect(mapMedalStyle(defaultProfile(0), 'dustfall-mine')).toBeNull();
  });

  it('a Breach win fills the black slot (gold art until medal-black exists), per map', () => {
    const p = withMedals({ ...win('dustfall-mine', 'hard'), ...win('dustfall-mine', 'breach') });
    const s = standardMedals(p, 'dustfall-mine');
    expect(s.map((x) => x.style)).toEqual([null, null, 'gold', 'black']);
    expect(s[3]!.textureKey).toBe('medal-gold');
    expect(mapMedalStyle(p, 'dustfall-mine')).toBe('black');
    expect(mapMedalStyle(p, 'verdant-hollow')).toBeNull();
  });

  it('a loss record earns nothing; the map badge is the highest tier', () => {
    const p = withMedals({
      ...win('a', 'easy'),
      ...win('a', 'medium'),
      [medalKey({ mapId: 'a', difficultyId: 'breach', mode: 'standard' })]: {
        wins: 0,
        bestRound: 70,
      },
    });
    const s = standardMedals(p, 'a');
    expect(s[3]).toMatchObject({ style: null, bestRound: 70 });
    expect(mapMedalStyle(p, 'a')).toBe('silver');
  });

  it('the progression medal kind for a Breach win is a drawable art kind', () => {
    expect(medalKindFor({ mapId: 'a', difficultyId: 'breach', mode: 'standard' })).toBe('gold');
    expect(medalKindFor({ mapId: 'a', difficultyId: 'hard', mode: 'standard' })).toBe('gold');
    expect(medalKindFor({ mapId: 'a', difficultyId: 'nope', mode: 'standard' })).toBeNull();
    expect(medalKindFor({ mapId: 'a', difficultyId: 'breach', mode: 'sandbox' })).toBeNull();
  });
});

describe('Breach match outcome', () => {
  const content = {
    towers: [],
    heroes: [],
    research: [],
    supportDrops: [],
    challenges: [],
    difficulties: standardContent.difficulties as never[],
  };
  const outcome = (difficultyId: string) => ({
    mapId: 'dustfall-mine',
    difficultyId,
    mode: 'standard' as const,
    result: 'won' as const,
    round: 80,
    finalRound: 80,
    towerPops: {},
    towerCash: {},
  });

  it('pays twice the Hard shards per round and records a Breach medal on a win', () => {
    const h = matchShards(outcome('hard') as never, content, false);
    const b = matchShards(outcome('breach') as never, content, false);
    expect(b.base).toBe(h.base * 2);
    const r = applyMatchOutcome(defaultProfile(0), outcome('breach') as never, content as never, 1);
    expect(r.summary.medal).toMatchObject({ kind: 'gold', isNew: true });
    expect(r.profile.medals[medalKey(outcome('breach'))]).toMatchObject({ wins: 1 });
    expect(breachUnlocked(r.profile)).toBe(false); // a Breach win alone does not need Hard
    expect(standardMedals(r.profile, 'dustfall-mine')[3]!.style).toBe('black');
  });
});

describe('Breach unlock', () => {
  it('needs a Hard win on any map; Easy, Medium and lost Hard runs do not count', () => {
    expect(breachUnlocked(defaultProfile(0))).toBe(false);
    expect(breachUnlocked(withMedals({ ...win('a', 'easy'), ...win('b', 'medium') }))).toBe(false);
    const lost = {
      [medalKey({ mapId: 'a', difficultyId: 'hard', mode: 'standard' })]: {
        wins: 0,
        bestRound: 79,
      },
    };
    expect(breachUnlocked(withMedals(lost))).toBe(false);
    expect(breachUnlocked(withMedals(win('rimeholm-colony', 'hard')))).toBe(true);
    // a Hard challenge win is not a Standard Hard win
    const ch = {
      [medalKey({ mapId: 'a', difficultyId: 'hard', mode: 'challenge', challengeId: 'nonstop' })]: {
        wins: 1,
        bestRound: 80,
      },
    };
    expect(breachUnlocked(withMedals(ch))).toBe(false);
  });
});

describe('Mode medals', () => {
  const t = MODE_MEDALS['boss-rush']!;

  it('bronze and silver by share of rounds, gold for a win, black for a fast win', () => {
    const r = (n: number) => Math.ceil(n * t.finalRound);
    expect(modeMedalStyle('boss-rush', best(1, 99, false))).toBeNull();
    expect(modeMedalStyle('boss-rush', best(r(t.bronze), 99, false))).toBe('bronze');
    expect(modeMedalStyle('boss-rush', best(r(t.silver), 99, false))).toBe('silver');
    expect(modeMedalStyle('boss-rush', best(t.finalRound - 1, 99, false))).toBe('silver');
    expect(modeMedalStyle('boss-rush', best(t.finalRound, t.blackSeconds + 1, true))).toBe('gold');
    expect(modeMedalStyle('boss-rush', best(t.finalRound, t.blackSeconds, true))).toBe('black');
    expect(modeMedalStyle('boss-rush', null)).toBeNull();
    expect(modeMedalStyle('not-a-mode', best(99, 1, true))).toBeNull();
  });

  it('every mode medal has its own kind and a round count that matches its data', () => {
    expect(new Set(Object.values(MODE_MEDALS).map((m) => m.kind)).size).toBe(
      Object.keys(MODE_MEDALS).length,
    );
    for (const m of Object.values(MODE_MEDALS)) {
      expect(m.bronze).toBeLessThan(m.silver);
      expect(m.silver).toBeLessThan(1);
    }
  });

  it('modeMedals lists Boss Rush and Deflation from the records', () => {
    expect(modeMedals(emptyModeRecords()).map((m) => [m.modeId, m.style])).toEqual([
      ['boss-rush', null],
      ['deflation', null],
    ]);
    const rec = recordDeflation(emptyModeRecords(), { rounds: 30, seconds: 1000, won: true });
    const d = modeMedals(rec).find((m) => m.modeId === 'deflation')!;
    expect(d).toMatchObject({ style: 'black', bestRounds: 30, finalRound: 30 });
  });

  it('medalBoard bundles slots, the Breach lock and the mode medals for the UI', () => {
    const p = withMedals(win('dustfall-mine', 'hard'));
    const b = medalBoard(p, emptyModeRecords(), ['dustfall-mine', 'orbit-nine']);
    expect(b.breachUnlocked).toBe(true);
    expect(b.maps.map((m) => m.mapId)).toEqual(['dustfall-mine', 'orbit-nine']);
    expect(b.maps[0]!.highest).toBe('gold');
    expect(b.maps[1]!.highest).toBeNull();
    expect(b.modes).toHaveLength(2);
  });
});

describe('Deflation records', () => {
  it('recordModeMatch routes the deflation challenge to its own best', () => {
    const st = new MemStorage();
    const a = recordModeMatch('deflation', { rounds: 12, seconds: 600, won: false }, st)!;
    expect(a.improved).toBe(true);
    expect(
      recordModeMatch('deflation', { rounds: 9, seconds: 100, won: false }, st)!.improved,
    ).toBe(false);
    recordModeMatch('boss-rush', { rounds: 3, seconds: 100, won: false }, st);
    const stored = loadModeRecords(st);
    expect(stored.deflation).toMatchObject({ rounds: 12, plays: 2 });
    expect(stored.bossRush).toMatchObject({ rounds: 3, plays: 1 });
  });

  it('a v1 board migrates with an empty Deflation record and keeps the rest', () => {
    expect(MODE_RECORDS_VERSION).toBe(2);
    const v1 = {
      version: 1,
      bossRush: { score: 1, rounds: 8, seconds: 400, won: false, plays: 3 },
      daily: {},
    };
    const m = migrateModeRecords(v1);
    expect(m.version).toBe(2);
    expect(m.deflation).toBeNull();
    expect(m.bossRush).toMatchObject({ rounds: 8, plays: 3 });
    const st = new MemStorage();
    st.setItem(MODE_RECORDS_KEY, JSON.stringify(v1));
    expect(loadModeRecords(st).bossRush?.rounds).toBe(8);
  });

  it('a forged Deflation score is re-derived', () => {
    const m = migrateModeRecords({
      version: 2,
      deflation: { score: 9e9, rounds: 2, seconds: 1, won: true, plays: 1 },
      daily: {},
    });
    expect(m.deflation!.score).toBeLessThan(5000);
  });
});
