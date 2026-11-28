import { describe, expect, it } from 'vitest';
import { difficulties } from '../../src/data/difficulties';
import { defaultProfile } from '../../src/meta/profile';
import { challengesUnlocked, medalKey } from '../../src/meta/progression';
import { challengeEntry, medalSlots } from '../../src/game/ui/profile/mapMedals';

const ids = difficulties.map((d) => d.id);
const won = (mapId: string, difficultyId: string) => ({
  [medalKey({ mapId, difficultyId, mode: 'standard' })]: { wins: 1, bestRound: 40 },
});

describe('map-select medal slots', () => {
  it('a fresh profile shows an empty slot per difficulty', () => {
    const s = medalSlots(defaultProfile(0), 'dustfall-mine', ids);
    expect(s.map((x) => x.textureKey)).toEqual(ids.map(() => 'medal-empty'));
    expect(s.every((x) => x.kind === null)).toBe(true);
  });
  it('wins fill bronze / silver / gold by difficulty and per map', () => {
    const p = {
      ...defaultProfile(0),
      medals: { ...won('dustfall-mine', 'easy'), ...won('dustfall-mine', 'hard') },
    };
    const s = medalSlots(p, 'dustfall-mine', ids);
    expect(s.find((x) => x.difficultyId === 'easy')?.textureKey).toBe('medal-bronze');
    expect(s.find((x) => x.difficultyId === 'medium')?.textureKey).toBe('medal-empty');
    expect(s.find((x) => x.difficultyId === 'hard')?.textureKey).toBe('medal-gold');
    expect(medalSlots(p, 'verdant-hollow', ids).every((x) => x.kind === null)).toBe(true);
  });
  it('a loss record (wins 0) earns nothing', () => {
    const p = {
      ...defaultProfile(0),
      medals: {
        [medalKey({ mapId: 'a', difficultyId: 'easy', mode: 'standard' })]: {
          wins: 0,
          bestRound: 9,
        },
      },
    };
    expect(medalSlots(p, 'a', ids)[0]?.kind).toBeNull();
  });
});

describe('Challenges entry', () => {
  it('is locked until a Medium win on that map, and says how to unlock', () => {
    const fresh = defaultProfile(0);
    const e = challengeEntry(fresh, 'dustfall-mine', 'Dustfall Mine', 'Medium', 0);
    expect(e.unlocked).toBe(false);
    expect(e.text).toContain('Win Dustfall Mine on Medium');
    expect(challengesUnlocked(fresh, 'dustfall-mine')).toBe(false);
  });
  it('an Easy win does not unlock; a Medium win does (per map)', () => {
    const easy = { ...defaultProfile(0), medals: won('dustfall-mine', 'easy') };
    expect(challengeEntry(easy, 'dustfall-mine', 'D', 'Medium', 5).unlocked).toBe(false);
    const med = { ...defaultProfile(0), medals: won('dustfall-mine', 'medium') };
    expect(challengeEntry(med, 'dustfall-mine', 'D', 'Medium', 5).text).toContain('5 Challenges');
    expect(challengeEntry(med, 'dustfall-mine', 'D', 'Medium', 0).unlocked).toBe(true);
    expect(challengeEntry(med, 'verdant-hollow', 'V', 'Medium', 5).unlocked).toBe(false);
  });
});
