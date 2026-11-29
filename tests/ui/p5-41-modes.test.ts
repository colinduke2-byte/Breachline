/**
 * P5-41: mode records (best per day, Boss Rush best, migration), the card model, and a finished
 * Boss Rush / Daily match landing on the local board through MatchSession.
 */
import { describe, expect, it } from 'vitest';
import { BOSS_RUSH, dailyFor, dailyId, dailyAvailOf, dailySeed } from '@data/modes';
import { standardContent } from '@data/standard';
import {
  bestText,
  bossRushBestText,
  dailyCardModel,
  dailyMatchConfig,
  dailyStart,
  untilNextDaily,
} from '@game/scenes/dailyModel';
import { buildMatchContent, worldConfigFor, type MatchConfig } from '@game/matchContent';
import {
  MODE_RECORDS_KEY,
  MatchSession,
  defaultProfile,
  emptyModeRecords,
  loadModeRecords,
  migrateModeRecords,
  recordBossRush,
  recordDaily,
  recordModeMatch,
  saveModeRecords,
  scoreOf,
  type MatchSave,
  type MetaHost,
  type ModeStorage,
  type Profile,
} from '@meta/index';
import { createWorld } from '@sim/world';

class MemStorage implements ModeStorage {
  data = new Map<string, string>();
  getItem(k: string): string | null {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.data.set(k, v);
  }
}

describe('score and records', () => {
  it('rounds dominate; the same rounds break on time (sooner is better)', () => {
    expect(scoreOf(10, 900)).toBeGreaterThan(scoreOf(9, 1));
    expect(scoreOf(10, 300)).toBeGreaterThan(scoreOf(10, 600));
    expect(scoreOf(0, 5)).toBe(0);
    expect(scoreOf(25, 5000)).toBe(25 * BOSS_RUSH.score.pointsPerRound); // the bonus floors at 0
  });

  it('Boss Rush keeps the best run and counts plays', () => {
    let r = recordBossRush(emptyModeRecords(), { rounds: 8, seconds: 500, won: false });
    expect(r.bossRush).toMatchObject({ rounds: 8, plays: 1, won: false });
    r = recordBossRush(r, { rounds: 5, seconds: 100, won: false });
    expect(r.bossRush).toMatchObject({ rounds: 8, plays: 2 });
    r = recordBossRush(r, { rounds: 25, seconds: 1500, won: true });
    expect(r.bossRush).toMatchObject({ rounds: 25, won: true, plays: 3 });
  });

  it('daily: best per day, other days untouched, bad keys ignored, old days pruned', () => {
    let r = recordDaily(emptyModeRecords(), '2026-11-28', { rounds: 12, seconds: 400, won: false });
    r = recordDaily(r, '2026-11-28', { rounds: 14, seconds: 900, won: false });
    r = recordDaily(r, '2026-11-27', { rounds: 3, seconds: 100, won: false });
    expect(r.daily['2026-11-28']).toMatchObject({ rounds: 14, plays: 2 });
    expect(r.daily['2026-11-27']).toMatchObject({ rounds: 3, plays: 1 });
    expect(
      Object.keys(recordDaily(r, 'not-a-day', { rounds: 1, seconds: 1, won: false }).daily),
    ).toHaveLength(2);
    let many = emptyModeRecords();
    for (let i = 0; i < 130; i++) {
      const key = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
      many = recordDaily(many, key, { rounds: 1, seconds: 1, won: false });
    }
    const keys = Object.keys(many.daily).sort();
    expect(keys).toHaveLength(120);
    expect(keys[0]).toBe(new Date(Date.UTC(2026, 0, 11)).toISOString().slice(0, 10));
  });

  it('storage round trip; garbage, other versions and tampered scores are handled', () => {
    const st = new MemStorage();
    expect(loadModeRecords(st)).toEqual(emptyModeRecords());
    const rec = recordDaily(
      recordBossRush(emptyModeRecords(), { rounds: 7, seconds: 300, won: false }),
      '2026-11-28',
      { rounds: 9, seconds: 450, won: false },
    );
    expect(saveModeRecords(rec, st)).toBe(true);
    expect(loadModeRecords(st)).toEqual(rec);
    st.setItem(MODE_RECORDS_KEY, '{nope');
    expect(loadModeRecords(st)).toEqual(emptyModeRecords());
    for (const bad of [null, 5, [], { version: 99 }, { version: 0 }, { bossRush: {} }]) {
      expect(migrateModeRecords(bad)).toEqual(emptyModeRecords());
    }
    const forged = migrateModeRecords({
      version: 1,
      bossRush: { score: 9_999_999, rounds: 1, seconds: 10, won: true, plays: 2 },
      daily: { '2026-11-28': { rounds: -3, seconds: 1 }, x: { rounds: 1, seconds: 1 } },
    });
    expect(forged.bossRush?.score).toBe(scoreOf(1, 10));
    expect(forged.daily).toEqual({});
    expect(saveModeRecords(rec, null)).toBe(false);
    expect(loadModeRecords(null)).toEqual(emptyModeRecords());
  });

  it('recordModeMatch routes by challenge id and reports improvements', () => {
    const st = new MemStorage();
    expect(recordModeMatch('nonstop', { rounds: 5, seconds: 1, won: false }, st)).toBeNull();
    expect(recordModeMatch(undefined, { rounds: 5, seconds: 1, won: false }, st)).toBeNull();
    expect(st.data.size).toBe(0);
    const a = recordModeMatch('boss-rush', { rounds: 6, seconds: 300, won: false }, st)!;
    expect(a.improved).toBe(true);
    expect(
      recordModeMatch('boss-rush', { rounds: 4, seconds: 300, won: false }, st)!.improved,
    ).toBe(false);
    const d = recordModeMatch(dailyId('2026-11-28'), { rounds: 2, seconds: 50, won: false }, st)!;
    expect(d.best.rounds).toBe(2);
    const stored = loadModeRecords(st);
    expect(stored.bossRush?.rounds).toBe(6);
    expect(stored.daily['2026-11-28']?.rounds).toBe(2);
  });
});

describe('card model', () => {
  const noon = Date.UTC(2026, 10, 28, 12, 0, 0);

  it("shows today's challenge (UTC day of `now`), the local best and the time left", () => {
    const empty = dailyCardModel(standardContent, noon, emptyModeRecords());
    expect(empty.key).toBe('2026-11-28');
    expect(empty.daily).toEqual(dailyFor('2026-11-28', dailyAvailOf(standardContent)));
    expect(empty.best).toBe('Not played yet');
    expect(empty.resets).toBe('New challenge in 12h 0m');
    expect(empty.description).toContain('Banned:');
    const played = dailyCardModel(
      standardContent,
      noon,
      recordDaily(emptyModeRecords(), '2026-11-28', { rounds: 12, seconds: 245, won: false }),
    );
    expect(played.best).toContain('12 rounds');
    expect(played.best).toContain('4:05');
    // The next UTC day is a new card with no best.
    const next = dailyCardModel(
      standardContent,
      noon + 86_400_000,
      recordDaily(emptyModeRecords(), '2026-11-28', { rounds: 12, seconds: 245, won: false }),
    );
    expect(next.key).toBe('2026-11-29');
    expect(next.best).toBe('Not played yet');
  });

  it('time to the next daily', () => {
    expect(untilNextDaily(Date.UTC(2026, 10, 28, 0, 0, 0))).toBe('24h 0m');
    expect(untilNextDaily(Date.UTC(2026, 10, 28, 23, 30, 0))).toBe('30m');
  });

  it('best text: cleared vs best-of-a-loss; Boss Rush line', () => {
    expect(bestText(null)).toBe('Not played yet');
    const won = recordBossRush(emptyModeRecords(), { rounds: 25, seconds: 1100, won: true });
    expect(bestText(won.bossRush)).toMatch(/^Cleared in 18:20 \(score 25,/);
    expect(bossRushBestText(emptyModeRecords())).toBe('25 rounds. Not played yet');
  });

  it("start data: the daily map and difficulty, mode challenge, its content and the day's seed", () => {
    const m = dailyCardModel(standardContent, noon, emptyModeRecords());
    const cfg = dailyMatchConfig(m.daily);
    expect(cfg).toEqual({
      mapId: m.daily.mapId,
      difficultyId: m.daily.difficultyId,
      mode: 'challenge',
      challengeId: 'daily-2026-11-28',
    });
    const s = dailyStart(standardContent, m.daily);
    expect(s.seed).toBe(dailySeed('2026-11-28'));
    expect(s.content.challenges!.map((c) => c.id)).toContain('daily-2026-11-28');
    // The world the Game scene would build from it is the day's challenge.
    const content = buildMatchContent(s.content);
    const w = createWorld(worldConfigFor(content, s.config), s.seed);
    expect(w.challenge?.id).toBe('daily-2026-11-28');
    expect(w.content.map.id).toBe(m.daily.mapId);
  });
});

class FakeHost implements MetaHost {
  profile: Profile = defaultProfile();
  commit(p: Profile): void {
    this.profile = p;
  }
  saveMatch(_s: MatchSave): void {}
  clearMatch(): void {}
  now(): number {
    return 100;
  }
}

function playOut(w: ReturnType<typeof createWorld>): void {
  let guard = 0;
  while (w.state.phase !== 'lost' && w.state.phase !== 'won' && guard++ < 60 * 3000) {
    if (w.state.phase === 'build') w.enqueue({ type: 'startRound' });
    w.tick();
  }
}

describe('MatchSession records mode results', () => {
  const content = buildMatchContent(withDaily());
  function withDaily() {
    return {
      ...standardContent,
      challenges: [
        ...(standardContent.challenges ?? []),
        dailyFor('2026-11-28', dailyAvailOf(standardContent)).challenge,
      ],
    };
  }

  it('a lost Boss Rush is recorded with rounds survived and sim time', () => {
    const cfg: MatchConfig = {
      mapId: 'dustfall-mine',
      difficultyId: BOSS_RUSH.difficultyId, // P5-58
      mode: 'challenge',
      challengeId: 'boss-rush',
    };
    const st = new MemStorage();
    const session = new MatchSession(new FakeHost(), {
      config: cfg,
      inputs: {},
      modeRecordStorage: st,
    });
    const w = createWorld(worldConfigFor(content, cfg), 3);
    session.attach(w);
    playOut(w);
    expect(w.state.phase).toBe('lost');
    expect(session.modeRecord?.best).toMatchObject({
      rounds: w.state.round - 1,
      won: false,
      plays: 1,
    });
    expect(session.modeRecord?.best.seconds).toBeCloseTo(w.state.tick / 60, 5);
    expect(loadModeRecords(st).bossRush).toEqual(session.modeRecord!.best);
  });

  it('a won daily (final round capped, lives infinite) is recorded under its day only', () => {
    const d = dailyFor('2026-11-28', dailyAvailOf(standardContent));
    const cfg: MatchConfig = dailyMatchConfig(d);
    const quick = buildMatchContent(withDaily(), { finalRound: 1 });
    const st = new MemStorage();
    const session = new MatchSession(new FakeHost(), {
      config: cfg,
      inputs: {},
      modeRecordStorage: st,
    });
    const w = createWorld(worldConfigFor(quick, cfg, { rules: { infiniteLives: true } }), d.seed);
    session.attach(w);
    playOut(w);
    expect(w.state.phase).toBe('won');
    const rec = loadModeRecords(st);
    expect(rec.bossRush).toBeNull();
    expect(rec.daily['2026-11-28']).toMatchObject({ rounds: 1, won: true, plays: 1 });
  });

  it('other matches and Standard wins leave the board alone; null storage shows the score but keeps nothing', () => {
    const std: MatchConfig = { mapId: 'dustfall-mine', difficultyId: 'medium', mode: 'standard' };
    const st = new MemStorage();
    const session = new MatchSession(new FakeHost(), {
      config: std,
      inputs: {},
      modeRecordStorage: st,
    });
    const w = createWorld(
      worldConfigFor(buildMatchContent(standardContent, { finalRound: 1 }), std, {
        rules: { infiniteLives: true },
      }),
      1,
    );
    session.attach(w);
    playOut(w);
    expect(session.modeRecord).toBeNull();
    expect(st.data.size).toBe(0);
    const cfg: MatchConfig = {
      mapId: 'dustfall-mine',
      difficultyId: BOSS_RUSH.difficultyId, // P5-58
      mode: 'challenge',
      challengeId: 'boss-rush',
    };
    const s2 = new MatchSession(new FakeHost(), {
      config: cfg,
      inputs: {},
      modeRecordStorage: null,
    });
    const w2 = createWorld(worldConfigFor(content, cfg), 3);
    s2.attach(w2);
    playOut(w2);
    expect(s2.modeRecord).toMatchObject({ best: { plays: 1, won: false }, improved: true });
    expect(loadModeRecords(null)).toEqual(emptyModeRecords());
  });
});
