/** P4-01: dominance flags, unused towers, wall rounds and PLAN §3.5 targets on synthetic runs. */
import { describe, expect, it } from 'vitest';
import { analyze, groupStats, pooledShare, success, wallRounds } from '../../tools/balance/analyze';
import type { BotDef } from '../../tools/balance/types';
import { clean, fakeResult } from './helpers';

const bot = (id: string, extra: Partial<BotDef> = {}): BotDef => ({
  id,
  name: id,
  summary: id,
  goals: [],
  repeat: [],
  hero: null,
  research: 'none',
  ...extra,
});
const TOWERS = ['pulse-turret', 'rail-sniper', 'laser-lance', 'scatter-node'];

describe('balance analysis (P4-01)', () => {
  it('flags a tower above 60% of winning damage and lists towers no winner used', () => {
    const rs = [
      fakeResult({
        bot: 'a',
        losses: clean(80),
        won: true,
        damage: { 'laser-lance': 90, 'pulse-turret': 10 },
        placed: { 'laser-lance': 3, 'pulse-turret': 2 },
      }),
      fakeResult({
        bot: 'b',
        losses: clean(80),
        won: true,
        damage: { 'laser-lance': 50, 'rail-sniper': 50 },
        placed: { 'laser-lance': 1, 'rail-sniper': 2 },
      }),
      // A loser's damage never counts toward dominance.
      fakeResult({ bot: 'c', losses: [...clean(10), 100], damage: { 'scatter-node': 1000 } }),
    ];
    const a = analyze(rs, TOWERS, [bot('a'), bot('b'), bot('c')]);
    const all = a.dominance.find((f) => f.scope === 'all');
    expect(all?.tower).toBe('laser-lance');
    expect(all?.share).toBeCloseTo(0.7, 5); // mean of 0.9 and 0.5: runs weigh equally
    expect(a.unused.find((u) => u.scope === 'all')?.towers).toEqual(['scatter-node']);
  });

  it('pools shares with equal run weight and ignores (none)', () => {
    const s = pooledShare([
      fakeResult({ losses: [0], damage: { x: 1, '(none)': 99 } }),
      fakeResult({ losses: [0], damage: { y: 3 } }),
    ]);
    expect(s).toEqual({ x: 0.5, y: 0.5 });
  });

  it('calls a wall round when >= 70% of the runs that played it lose >= 25% (dying counts)', () => {
    const rs = [
      fakeResult({ bot: 'a', losses: [0, 30, 0] }),
      fakeResult({ bot: 'b', losses: [0, 25, 0] }),
      fakeResult({ bot: 'c', losses: [0, 10, 0] }), // 10% < 25%
      fakeResult({ bot: 'd', losses: [80, 30] }), // dies in r2 with < 25% lost that round
    ];
    const w = wallRounds(rs);
    expect(w.map((x) => x.round)).toEqual([2]);
    expect(w[0]).toMatchObject({ hit: 3, of: 4 });
    // Only 2 of 4 hit in r1 (d lost 80 ≥ 25, others 0): not a wall.
    expect(w.some((x) => x.round === 1)).toBe(false);
  });

  it('needs at least 3 runs to call a wall', () => {
    expect(wallRounds([fakeResult({ losses: [50] }), fakeResult({ losses: [50] })])).toEqual([]);
  });

  it('skips rounds below the reported range', () => {
    const rs = [1, 2, 3].map((s) => fakeResult({ seed: s, losses: [50, 0], rounds: [2, 2] }));
    expect(wallRounds(rs)).toEqual([]);
    expect(groupStats(rs).livesLostByRound).toEqual({ 2: 0 });
  });

  it('treats a partial run that survives its range as a success and skips targets', () => {
    const r = fakeResult({
      losses: clean(15),
      rounds: [1, 15],
      difficulty: 'medium',
      finalRound: 60,
    });
    expect(success(r)).toBe(true);
    expect(analyze([r], TOWERS, [bot('b')]).targets).toEqual([]);
  });

  it('evaluates the Hard targets: naive window, generalist wins, no solo winner', () => {
    const bots = [
      bot('generalist'),
      bot('naive', { control: true }),
      bot('solo', { singleTower: true }),
    ];
    const rs = [
      fakeResult({
        bot: 'generalist',
        losses: clean(80),
        won: true,
        damage: { 'pulse-turret': 1, 'rail-sniper': 1 },
      }),
      fakeResult({ bot: 'naive', losses: [...clean(29), 100] }),
      fakeResult({ bot: 'solo', losses: clean(80), won: true, damage: { 'pulse-turret': 1 } }),
    ];
    const t = analyze(rs, TOWERS, bots).targets;
    const by = (s: string) => t.find((x) => x.target.includes(s))!;
    expect(by('naive bot dies').pass).toBe(true);
    expect(by('naive bot dies').detail).toBe('median death r30');
    expect(by('mixed strategy').pass).toBe(true);
    expect(by('no single tower type').pass).toBe(false);
  });

  it('evaluates Easy (most bots) and Medium (>= 2 strategies, control excluded)', () => {
    const bots = [bot('a'), bot('b'), bot('naive', { control: true })];
    const win = (b: string, d: string) =>
      fakeResult({
        bot: b,
        difficulty: d,
        losses: clean(d === 'easy' ? 40 : 60),
        won: true,
        finalRound: d === 'easy' ? 40 : 60,
      });
    const lose = (b: string, d: string) =>
      fakeResult({ bot: b, difficulty: d, losses: [200], startLives: 150 });
    const t = analyze(
      [
        win('a', 'easy'),
        win('b', 'easy'),
        lose('naive', 'easy'),
        win('a', 'medium'),
        lose('b', 'medium'),
        win('naive', 'medium'),
      ],
      TOWERS,
      bots,
    ).targets;
    expect(t.find((x) => x.difficulty === 'easy')?.pass).toBe(true); // 2/3
    expect(t.find((x) => x.difficulty === 'medium')?.pass).toBe(false); // naive does not count
  });

  it('a bot wins a cell with at least half its seeds', () => {
    const rs = [
      fakeResult({ seed: 1, losses: clean(80), won: true }),
      fakeResult({ seed: 2, losses: [...clean(39), 100] }),
    ];
    const g = groupStats(rs);
    expect(g).toMatchObject({ wins: 1, runs: 2, wonCell: true, deaths: [40], medianReached: 40 });
  });
});

describe('balance report rendering (P4-01)', () => {
  it('renders summary, targets, flags and details for each loadout', async () => {
    const { renderMarkdown } = await import('../../tools/balance/report');
    const rs = [1, 2, 3].map((seed) =>
      fakeResult({ seed, bot: 'a', losses: [...clean(25), 100], damage: { 'scatter-node': 5 } }),
    );
    const a = analyze(rs, TOWERS, [bot('a')]);
    const md = renderMarkdown(
      {
        title: 't',
        command: 'npm run balance',
        contentHash: 'h',
        maps: ['m'],
        difficulties: ['hard'],
        bots: ['a'],
        seeds: [1, 2, 3],
        rounds: [1, 80],
        loadouts: ['none'],
        workers: 0,
        wallMs: 1,
        matches: 3,
      },
      [{ loadout: 'none', analysis: a }],
      [bot('a')],
    );
    for (const h of [
      '## Summary',
      '## Targets',
      '### Dominance',
      '### Wall rounds',
      '### m · hard',
    ])
      expect(md).toContain(h);
    expect(md).toContain('| m · hard | r26 |');
    expect(md).toContain('| none | m | hard | r26 | 3/3 |'); // the death round is a wall
    expect(md).toContain('Pulse (bought by a)'); // fakeResult places a Pulse
    expect(md).toContain('## Match length');
    expect(md).toContain('| m · hard | (10 min, no wins) |'); // simSeconds 600, nobody won
  });
});

describe('match length (P5-60, G4 F8 tail)', () => {
  it('is the median round time of the winning runs, else of every run', () => {
    const won = (seed: number, s: number) => ({
      ...fakeResult({ seed, losses: clean(80), won: true }),
      simSeconds: s,
    });
    const lost = { ...fakeResult({ seed: 9, losses: [...clean(19), 100] }), simSeconds: 60 };
    expect(groupStats([won(1, 3000), won(2, 3600), won(3, 4200), lost])).toMatchObject({
      durationMin: 60,
      durationOfWins: true,
    });
    expect(groupStats([lost])).toMatchObject({ durationMin: 1, durationOfWins: false });
  });
});
