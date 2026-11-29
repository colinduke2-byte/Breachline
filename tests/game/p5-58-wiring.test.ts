/** P5-58: settings (reduceMotion + migration), Daily match hooks, challenge shards, view math. */
import { describe, expect, it } from 'vitest';
import { BOSS_RUSH } from '@data/modes/bossRush';
import { dailyAvailOf, dailyFor, dailySeed } from '@data/modes/daily';
import { standardContent } from '@data/standard';
import { loadContent } from '@data/validate';
import { contentForMatch, dailySeedOf, matchConfigFromParamsWithDaily } from '@game/matchContent';
import { PROGRESSION, RESEARCH_BONUS, matchShards } from '@meta/progression';
import {
  DEFAULT_SETTINGS,
  LEGACY_REDUCE_MOTION_KEY,
  SETTINGS_KEY,
  SettingsStore,
  effectiveReduceMotion,
  sanitizeSettings,
} from '@meta/settings';
import { ReduceMotionSetting } from '../../src/game/ui/settings/reduceMotion';
import { effectLine } from '../../src/game/ui/research/format';
import { droneVariantCode } from '../../src/game/views/DroneView';
import { shieldSweep } from '../../src/game/views/UnitFx';

const mem = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return {
    m,
    s: {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
    },
  };
};

describe('P5-58 Settings.reduceMotion', () => {
  it('defaults to null (follow the OS); a boolean is the player choice', () => {
    expect(DEFAULT_SETTINGS.reduceMotion).toBeNull();
    expect(sanitizeSettings({ reduceMotion: true }).reduceMotion).toBe(true);
    expect(sanitizeSettings({ reduceMotion: 'yes' }).reduceMotion).toBeNull();
    expect(effectiveReduceMotion({ reduceMotion: null }, true)).toBe(true);
    expect(effectiveReduceMotion({ reduceMotion: false }, true)).toBe(false);
  });

  it('migrates the P5-53 key once, and the saved field wins afterwards', () => {
    const a = mem({ [LEGACY_REDUCE_MOTION_KEY]: '1' });
    expect(new SettingsStore(a.s).get().reduceMotion).toBe(true);
    const b = mem({
      [LEGACY_REDUCE_MOTION_KEY]: '1',
      [SETTINGS_KEY]: JSON.stringify({ reduceMotion: false }),
    });
    expect(new SettingsStore(b.s).get().reduceMotion).toBe(false);
  });

  it('ReduceMotionSetting writes through the settings and never clobbers other fields', () => {
    const { m, s } = mem();
    new SettingsStore(s).set({ musicVolume: 0.2 });
    const rm = new ReduceMotionSetting(s, () => false);
    expect(rm.get()).toBe(false);
    rm.set(true);
    expect(rm.get()).toBe(true);
    const saved = JSON.parse(m.get(SETTINGS_KEY)!) as {
      musicVolume: number;
      reduceMotion: boolean;
    };
    expect(saved).toMatchObject({ musicVolume: 0.2, reduceMotion: true });
  });
});

describe('P5-58 Daily match hooks', () => {
  const key = '2026-11-29';
  const id = `daily-${key}`;

  it('a daily deep link resolves to the day map, challenge and fixed seed', () => {
    const cfg = matchConfigFromParamsWithDaily(
      new URLSearchParams(`challenge=${id}`),
      standardContent,
    );
    const day = dailyFor(key, dailyAvailOf(standardContent));
    expect(cfg).toMatchObject({
      mode: 'challenge',
      challengeId: id,
      mapId: day.mapId,
      difficultyId: day.difficultyId,
    });
    expect(dailySeedOf(cfg)).toBe(dailySeed(key));
    // the generated challenge is in the match content, so the world finds it
    const c = loadContent(contentForMatch(standardContent, cfg), { partial: true });
    expect(c.challenges.some((x) => x.id === id)).toBe(true);
    // &map= still wins
    const m = matchConfigFromParamsWithDaily(
      new URLSearchParams(`challenge=${id}&map=verdant-hollow`),
      standardContent,
    );
    expect(m.mapId).toBe('verdant-hollow');
  });

  it('other matches have no fixed seed and the same content', () => {
    const cfg = matchConfigFromParamsWithDaily(
      new URLSearchParams('map=dustfall-mine'),
      standardContent,
    );
    expect(dailySeedOf(cfg)).toBeNull();
    expect(contentForMatch(standardContent, cfg)).toBe(standardContent);
  });
});

describe('P5-58 meta', () => {
  const content = loadContent(JSON.parse(JSON.stringify(standardContent)), { partial: true });

  it('a challenge shardMultiplier replaces the difficulty one (Boss Rush)', () => {
    const o = {
      mapId: 'dustfall-mine',
      difficultyId: 'medium',
      mode: 'challenge' as const,
      challengeId: BOSS_RUSH.challengeId,
      result: 'won' as const,
      round: 25,
      finalRound: 25,
      towerPops: {},
      towerCash: {},
    };
    const rush = matchShards(o, content, false).base;
    const plain = matchShards({ ...o, challengeId: 'nonstop' }, content, false).base;
    expect(rush / plain).toBeCloseTo(BOSS_RUSH.match.shardMultiplier / 1.5, 1);
  });

  it('researchBonus is part of the validated progression table', () => {
    expect(PROGRESSION.researchBonus).toEqual({ medalKind: 'gold', pointsPerMap: 1 });
    expect(RESEARCH_BONUS).toBe(PROGRESSION.researchBonus);
  });

  it('every research effect kind has a text line', () => {
    const names = new Map<string, string>();
    for (const e of [
      { effect: 'heroXpMul', mul: 1.1 },
      { effect: 'abilityCooldownMul', mul: 0.92 },
      { effect: 'supportDropPowerMul', mul: 1.1 },
      { effect: 'startLives', add: 5 },
      { effect: 'roundBonus', add: 10 },
    ] as const)
      expect(effectLine(e, names)).not.toBe(e.effect);
    expect(effectLine({ effect: 'abilityCooldownMul', mul: 0.92 }, names)).toBe(
      '-8% ability cooldowns',
    );
  });
});

describe('P5-58 view math', () => {
  it('drone variant: the higher T1/T2 path wins, a tie goes to A, T3+ counts as 2', () => {
    expect(droneVariantCode(0, 0)).toBe(0);
    expect(droneVariantCode(1, 0)).toBe(1);
    expect(droneVariantCode(2, 1)).toBe(2);
    expect(droneVariantCode(0, 1)).toBe(3);
    expect(droneVariantCode(1, 2)).toBe(4);
    expect(droneVariantCode(2, 2)).toBe(2);
    expect(droneVariantCode(4, 2)).toBe(2);
  });

  it('shield sweep is the fraction left of a full turn', () => {
    expect(shieldSweep(0, 8)).toBe(0);
    expect(shieldSweep(4, 8)).toBeCloseTo(Math.PI, 9);
    expect(shieldSweep(9, 8)).toBeCloseTo(Math.PI * 2, 9);
    expect(shieldSweep(3, 0)).toBe(0);
  });
});
