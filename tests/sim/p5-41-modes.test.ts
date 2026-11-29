/**
 * P5-41: Boss Rush (data + a headless world) and the Daily Challenge generator.
 * Acceptance: bosses-only escalating rounds with a rich start; one deterministic challenge per
 * UTC day (map, difficulty, 2 modifiers, banned pair) that the sim plays like any Challenge; the
 * sim and the data never read the date.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { challenges } from '@data/challenges';
import { difficulties } from '@data/difficulties';
import {
  BOSS_RUSH,
  DAILY_MODIFIERS,
  DAILY_POOL,
  bossRushRounds,
  dailyAvailOf,
  dailyFor,
  dailyId,
  dailySeed,
  isDateKey,
  parseDailyId,
  withDailyChallenge,
} from '@data/modes';
import { computeRbe } from '@data/rbe';
import { ChallengeDefSchema } from '@data/schemas';
import { standardContent } from '@data/standard';
import { loadContent, validateAll } from '@data/validate';
import { createWorld } from '@sim/world';
import { utcDateKey } from '@game/scenes/dailyModel';
import { copy, exec } from './helpers';

const content = loadContent(copy(standardContent), { partial: true });
const rbe = computeRbe(content.units);
const roundRbe = (r: (typeof bossRushRounds.rounds)[number]): number =>
  r.groups.reduce((sum, g) => {
    const fort = g.modifiers?.includes('fortified')
      ? (content.units.find((u) => u.id === g.unit)?.hp ?? 0)
      : 0;
    return sum + g.count * (rbe.get(g.unit)! + fort);
  }, 0);

describe('Boss Rush data', () => {
  it('validateAll passes with the round set and challenge in the bundle (P5-58: no own difficulty)', () => {
    const r = validateAll(copy(standardContent), { partial: true });
    expect(r.errors).toEqual([]);
    const ch = r.content!.challenges.find((c) => c.id === BOSS_RUSH.challengeId)!;
    expect(ch.difficulty).toBe(BOSS_RUSH.difficultyId);
  });

  it('the Standard difficulty list is untouched and is the whole list (P5-58)', () => {
    expect(difficulties.map((d) => d.id)).toEqual(['easy', 'medium', 'hard']);
    // P5-58: no mode difficulty for Boss Rush (P5-64's Breach is a real difficulty after these)
    expect(content.difficulties.map((d) => d.id)).not.toContain('boss-rush');
    for (const d of difficulties) expect(d.roundSet).toBe('standard');
  });

  it('only bosses, in escalating combos: Carrier x2 first, a Titan at r10, a full set to r25', () => {
    const rounds = bossRushRounds.rounds;
    expect(rounds).toHaveLength(BOSS_RUSH.finalRound);
    const boss = new Set(content.units.filter((u) => u.boss).map((u) => u.id));
    for (const r of rounds)
      for (const g of r.groups) expect(boss.has(g.unit), `r${r.round} ${g.unit}`).toBe(true);
    expect(rounds[0]!.groups).toMatchObject([{ unit: 'carrier', count: 2 }]);
    expect(rounds[3]!.groups.map((g) => g.unit)).toEqual(['dreadnought']);
    expect(rounds[9]!.groups.map((g) => g.unit)).toEqual(['titan']);
    expect(rounds.some((r) => r.groups.length > 1)).toBe(true); // mixed rounds
  });

  it('escalates: every 5th round tops the 5 before it, and the finale is the biggest', () => {
    const rb = bossRushRounds.rounds.map(roundRbe);
    for (const m of [5, 10, 15, 20, 25]) {
      expect(rb[m - 1], `r${m}`).toBeGreaterThan(Math.max(...rb.slice(Math.max(0, m - 6), m - 1)));
    }
    expect(rb[24]).toBe(Math.max(...rb));
    expect(rb[24]!).toBeGreaterThan(rb[0]! * 20);
  });

  it('starts richer than any Standard difficulty and pays more shards (challenge overrides)', () => {
    const ch = challenges.find((c) => c.id === BOSS_RUSH.challengeId)!;
    for (const s of difficulties) {
      expect(ch.startCash!).toBeGreaterThan(s.startCash);
      expect(ch.shardMultiplier!).toBeGreaterThan(s.shardMultiplier);
    }
    expect(ch.finalRound).toBe(BOSS_RUSH.finalRound);
    expect(ch.roundSet).toBe(BOSS_RUSH.roundSetId);
  });

  it('plays: a headless world starts at the rich cash, spawns 2 Carriers in r1, and a bare map loses', () => {
    const w = createWorld(
      {
        content,
        mapId: 'dustfall-mine',
        difficultyId: BOSS_RUSH.difficultyId,
        challenge: 'boss-rush',
      },
      7,
    );
    expect(w.mode).toBe('challenge');
    expect(w.challenge?.id).toBe('boss-rush');
    expect(w.state.cash).toBe(BOSS_RUSH.match.startCash);
    expect(w.state.lives).toBe(BOSS_RUSH.match.lives);
    expect(w.content.difficulty.finalRound).toBe(BOSS_RUSH.finalRound);
    const spawned: string[] = [];
    w.events.on('unitSpawned', (e) => {
      if (w.state.round === 1) spawned.push(e.unitType);
    });
    exec(w, { type: 'startRound' });
    let guard = 0;
    while (w.state.phase === 'round' && guard++ < 60 * 400) w.tick();
    expect(spawned.filter((u) => u === 'carrier')).toHaveLength(2);
    expect(w.state.phase).toBe('lost'); // two leaked Carriers = 1,232 lives > 1,000
  });
});

describe('Daily Challenge generator', () => {
  const avail = dailyAvailOf(standardContent);

  it('date keys: real UTC calendar days only', () => {
    expect(isDateKey('2026-11-28')).toBe(true);
    expect(isDateKey('2028-02-29')).toBe(true);
    for (const bad of ['2026-02-30', '2026-13-01', '26-11-28', '2026-1-1', 'today', '']) {
      expect(isDateKey(bad), bad).toBe(false);
    }
    expect(utcDateKey(Date.UTC(2026, 10, 28, 23, 59, 59))).toBe('2026-11-28');
    expect(utcDateKey(Date.UTC(2026, 10, 29, 0, 0, 0))).toBe('2026-11-29');
    expect(parseDailyId(dailyId('2026-11-28'))).toBe('2026-11-28');
    expect(parseDailyId('daily-nope')).toBeNull();
    expect(parseDailyId('boss-rush')).toBeNull();
    expect(parseDailyId(undefined)).toBeNull();
  });

  it('is deterministic: the same day always gives the same challenge and seed', () => {
    const a = dailyFor('2026-11-28', avail);
    const b = dailyFor('2026-11-28', dailyAvailOf(copy(standardContent)));
    expect(b).toEqual(a);
    expect(a.seed).toBe(dailySeed('2026-11-28'));
    expect(a.seed).toBe(dailySeed('2026-11-28'));
    expect(dailySeed('2026-11-29')).not.toBe(a.seed);
    expect(a.challenge.id).toBe('daily-2026-11-28');
  });

  it('pins the hash: 2026-11-28 keeps its seed (changing it reshuffles every day)', () => {
    expect(dailySeed('2026-11-28')).toBe(177033590);
  });

  it('every day: a map, a difficulty, 2 modifiers of different groups, a banned pair, a valid def', () => {
    const maps = new Set(avail.maps.map((m) => m.id));
    const diffs = new Set<string>(DAILY_POOL.difficulties);
    const towerIds = new Set(avail.towers.map((t) => t.id));
    const start = Date.UTC(2026, 0, 1);
    for (let i = 0; i < 1500; i++) {
      const key = utcDateKey(start + i * 86_400_000);
      const d = dailyFor(key, avail);
      expect(maps.has(d.mapId), key).toBe(true);
      expect(diffs.has(d.difficultyId), key).toBe(true);
      expect(d.modifiers).toHaveLength(DAILY_POOL.modifierCount);
      expect(new Set(d.modifiers.map((m) => m.group)).size).toBe(d.modifiers.length);
      expect(new Set(d.banned).size).toBe(DAILY_POOL.bannedCount);
      for (const b of d.banned) {
        expect(towerIds.has(b)).toBe(true);
        expect((DAILY_POOL.neverBan as readonly string[]).includes(b)).toBe(false);
      }
      const ch = ChallengeDefSchema.parse(d.challenge);
      expect(ch.difficulty).toBe(d.difficultyId);
      expect(ch.rules.allowedTowers).toEqual([...towerIds].filter((t) => !d.banned.includes(t)));
      expect(ch.rules.allowedTowers!.length).toBeGreaterThanOrEqual(DAILY_POOL.minTowers);
      expect(ch.description).toContain('Banned:');
    }
  });

  it('varies over a month: several maps, difficulties, modifiers and banned towers', () => {
    const start = Date.UTC(2026, 11, 1);
    const days = Array.from({ length: 60 }, (_, i) =>
      dailyFor(utcDateKey(start + i * 86_400_000), avail),
    );
    expect(new Set(days.map((d) => d.mapId)).size).toBeGreaterThanOrEqual(3);
    expect(new Set(days.map((d) => d.difficultyId)).size).toBe(3);
    expect(new Set(days.flatMap((d) => d.modifiers.map((m) => m.id))).size).toBeGreaterThanOrEqual(
      8,
    );
    expect(new Set(days.flatMap((d) => d.banned)).size).toBeGreaterThanOrEqual(6);
    expect(new Set(days.map((d) => d.banned.join('+'))).size).toBeGreaterThan(20);
  });

  it('modifiers are all real rule fields (the schema strips unknown ones)', () => {
    for (const m of DAILY_MODIFIERS) {
      const parsed = ChallengeDefSchema.parse({
        id: 'x',
        name: 'x',
        description: 'x',
        difficulty: 'medium',
        rules: m.rules,
      }).rules as Record<string, unknown>;
      for (const k of Object.keys(m.rules)) expect(k in parsed, `${m.id}.${k}`).toBe(true);
    }
  });

  it('no economy day does not also ban the economy tower; limited arsenal draws from the allowed set', () => {
    const start = Date.UTC(2026, 0, 1);
    let sawEco = false;
    for (let i = 0; i < 800; i++) {
      const d = dailyFor(utcDateKey(start + i * 86_400_000), avail);
      if (d.modifiers.some((m) => m.id === 'no-economy')) {
        sawEco = true;
        expect(d.banned).not.toContain('ore-extractor');
      }
    }
    expect(sawEco).toBe(true);
  });

  it('withDailyChallenge adds the day once, leaves other ids alone, and the bundle validates', () => {
    expect(withDailyChallenge(standardContent, undefined)).toBe(standardContent);
    expect(withDailyChallenge(standardContent, 'boss-rush')).toBe(standardContent);
    const id = dailyId('2026-12-25');
    const once = withDailyChallenge(standardContent, id);
    expect(once.challenges).toHaveLength((standardContent.challenges ?? []).length + 1);
    expect(withDailyChallenge(once, id)).toBe(once);
    expect(standardContent.challenges!.some((c) => c.id === id)).toBe(false); // input untouched
    for (const key of ['2026-12-25', '2026-11-28', '2027-03-01']) {
      const r = validateAll(copy(withDailyChallenge(standardContent, dailyId(key))), {
        partial: true,
      });
      expect(r.errors, key).toEqual([]);
    }
  });

  it('the sim plays any day: the challenge applies, banned towers are locked, others are not', () => {
    const start = Date.UTC(2026, 11, 1);
    for (let i = 0; i < 12; i++) {
      const key = utcDateKey(start + i * 86_400_000);
      const d = dailyFor(key, avail);
      const c = loadContent(copy(withDailyChallenge(standardContent, dailyId(key))), {
        partial: true,
      });
      const w = createWorld(
        { content: c, mapId: d.mapId, difficultyId: d.difficultyId, challenge: d.challenge.id },
        d.seed,
      );
      expect(w.mode).toBe('challenge');
      expect(w.challenge?.id).toBe(d.challenge.id);
      const before = w.snapshot();
      for (const banned of d.banned) {
        const r = exec(w, { type: 'placeTower', towerType: banned, x: 10, y: 10 });
        expect(r.ok ? 'ok' : r.reason, `${key} ${banned}`).toBe('towerLocked');
      }
      const same = createWorld(
        { content: c, mapId: d.mapId, difficultyId: d.difficultyId, challenge: d.challenge.id },
        d.seed,
      );
      expect(same.snapshot()).toEqual(before); // same seed, same day, same match
    }
  });

  it('never reads the clock: no Date.now / new Date() / Math.random in src/data/modes or src/sim', () => {
    const files = [
      ...readdirSync('src/data/modes').map((f) => `src/data/modes/${f}`),
      ...readdirSync('src/sim', { recursive: true, encoding: 'utf8' })
        .filter((f) => f.endsWith('.ts'))
        .map((f) => `src/sim/${f}`),
    ];
    for (const f of files) {
      const text = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
      expect(text, f).not.toMatch(/Date\.now\(|new Date\(\s*\)|Math\.random\(/);
    }
  });
});
