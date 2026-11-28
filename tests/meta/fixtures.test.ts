import { describe, expect, it } from 'vitest';
import { fastProgression } from '@data/examples/progression-tuning';
import { standardContent } from '@data/standard';
import { loadContent } from '@data/validate';
import {
  SAMPLE_PROFILE,
  SAMPLE_SUMMARY_LOSS,
  SAMPLE_SUMMARY_SANDBOX,
  SAMPLE_SUMMARY_WIN,
} from '@meta/fixtures';
import { ProfileSchema, ProgressionSchema, applyMatchOutcome, defaultProfile } from '@meta/index';

describe('meta reference example and fixtures', () => {
  it('the fast table validates and levels up faster', () => {
    const t = ProgressionSchema.parse(fastProgression);
    const content = loadContent(JSON.parse(JSON.stringify(standardContent)), { partial: true });
    const o = {
      mapId: 'dustfall-mine',
      difficultyId: 'easy',
      mode: 'standard' as const,
      result: 'lost' as const,
      round: 21,
      finalRound: 40,
      towerPops: {},
      towerCash: {},
    };
    expect(applyMatchOutcome(defaultProfile(), o, content, 0, t).profile.level).toBe(5);
    expect(applyMatchOutcome(defaultProfile(), o, content, 0).profile.level).toBe(1);
  });

  it('fixtures are valid and cover the screen states', () => {
    expect(ProfileSchema.safeParse(SAMPLE_PROFILE).success).toBe(true);
    expect(SAMPLE_PROFILE.level).toBe(3);
    expect(SAMPLE_SUMMARY_WIN.levelUps.length).toBeGreaterThan(0);
    expect(SAMPLE_SUMMARY_WIN.unlocks.length).toBeGreaterThan(0);
    expect(SAMPLE_SUMMARY_WIN.medal).toMatchObject({ kind: 'silver', isNew: true });
    expect(SAMPLE_SUMMARY_WIN.towers.some((t) => t.tiersUnlocked.length > 0)).toBe(true);
    expect(SAMPLE_SUMMARY_LOSS).toMatchObject({ result: 'lost', medal: null, levelUps: [] });
    expect(SAMPLE_SUMMARY_SANDBOX.awarded).toBe(false);
  });
});
