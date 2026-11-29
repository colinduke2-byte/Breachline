/**
 * P5-61: achievements reference real content; the two new Challenges validate and their
 * rounds are playable data (Graveyard Shift is camo-heavy, Firewall allows Inferno + Cryo only).
 */
import { describe, expect, it } from 'vitest';
import { GRAVEYARD_SHIFT, challenges, graveyardShiftRounds } from '@data/challenges';
import { achievements } from '@data/progression';
import { standardContent } from '@data/standard';
import { validateAll } from '@data/validate';
import { copy } from './helpers';

const content = standardContent;
const ids = (list: readonly { id: string }[] | undefined): string[] =>
  (list ?? []).map((x) => x.id);

describe('P5-61 achievements', () => {
  it('has about ten, with unique ids and positive rewards', () => {
    expect(achievements.length).toBeGreaterThanOrEqual(10);
    expect(new Set(achievements.map((a) => a.id)).size).toBe(achievements.length);
    for (const a of achievements) {
      expect(a.name.length).toBeGreaterThan(0);
      expect(a.shards).toBeGreaterThan(0);
    }
  });

  it('every condition names a real map, unit, tower, challenge or difficulty', () => {
    for (const a of achievements) {
      const c = a.condition;
      if (c.kind === 'mapWin') expect(ids(content.maps)).toContain(c.mapId);
      else if (c.kind === 'popUnit') {
        expect(ids(content.units)).toContain(c.unitId);
        expect(c.count).toBeGreaterThan(0);
      } else if (c.kind === 'towerOnlyWin') {
        for (const t of c.towerIds) expect(ids(content.towers)).toContain(t);
        expect(ids(content.difficulties)).toContain(c.difficultyId);
      } else if (c.kind === 'challengeWin')
        expect(ids(content.challenges)).toContain(c.challengeId);
      else expect(c.days).toBe(7);
    }
  });

  it('covers every new map, new unit and the headline modes', () => {
    const text = JSON.stringify(achievements.map((a) => a.condition));
    for (const id of [
      'cinder-rift',
      'orbit-nine',
      'phantom',
      'aegis',
      'mender',
      'burrower',
      'hive-queen',
      'boss-rush',
      'graveyard-shift',
      'firewall',
      'gravity-well',
      'dailyStreak',
    ])
      expect(text).toContain(id);
  });
});

describe('P5-61 challenges', () => {
  it('the bundle validates with the new challenges, difficulty and round set', () => {
    const r = validateAll(copy(standardContent), { partial: true });
    expect(r.errors).toEqual([]);
  });

  it('Firewall allows only Inferno and Cryo', () => {
    const c = challenges.find((x) => x.id === 'firewall')!;
    expect(c.rules.allowedTowers).toEqual(['inferno', 'cryo-emitter']);
    for (const t of c.rules.allowedTowers!) expect(ids(content.towers)).toContain(t);
  });

  it('Graveyard Shift: camo from round 5, a Phantom every fifth round, plain opening', () => {
    const c = challenges.find((x) => x.id === 'graveyard-shift')!;
    expect(c.difficulty).toBe(GRAVEYARD_SHIFT.difficultyId);
    const rounds = graveyardShiftRounds.rounds;
    expect(rounds).toHaveLength(GRAVEYARD_SHIFT.finalRound);
    for (const r of rounds) {
      const camoAll = r.groups.every((g) => g.modifiers?.includes('camo'));
      const camoNone = r.groups.every((g) => !g.modifiers?.includes('camo'));
      if (r.round < GRAVEYARD_SHIFT.firstCamoRound) expect(camoNone).toBe(true);
      else expect(camoAll).toBe(true);
    }
    for (const [round] of GRAVEYARD_SHIFT.phantoms)
      expect(rounds[round - 1]!.groups.some((g) => g.unit === 'phantom')).toBe(true);
    expect(c.description).toContain('Orbit Nine');
    expect(ids(content.maps)).toContain(GRAVEYARD_SHIFT.recommendedMapId);
  });
});
