/** P4-24: the runner plays Challenges (CLI option, rule-aware bots, Nonstop chaining). */
import { describe, expect, it } from 'vitest';
import { buildSpecs, parseArgs } from '../../tools/balance/cli';
import { runMatch, standardGameContent } from '../../tools/balance/match';
import type { MatchSpec } from '../../tools/balance/types';

const content = standardGameContent();
const base: MatchSpec = {
  map: 'dustfall-mine',
  difficulty: 'austerity',
  challenge: 'austerity',
  bot: 'generalist',
  seed: 1,
  rounds: [1, 8],
  hero: null,
  research: [],
  loadout: 'none',
};

describe('balance runner challenges (P4-24)', () => {
  it('--challenge replaces --difficulty and tags each spec', () => {
    const o = parseArgs(['--challenge', 'all', '--bots', 'naive', '--seeds', '1']);
    expect(o.challenges).toEqual(content.challenges.map((c) => c.id));
    const specs = buildSpecs(o);
    expect(specs).toHaveLength(content.maps.length * content.challenges.length);
    for (const s of specs) expect(s.challenge).toBe(s.difficulty);
    expect(() => parseArgs(['--challenge', 'nope'])).toThrow(/unknown challenge/);
  });

  it('every challenge plays on a real difficulty', () => {
    const diffs = new Set(content.difficulties.map((d) => d.id));
    for (const c of content.challenges) expect(diffs.has(c.difficulty), c.id).toBe(true);
  });

  it('Austerity: the bot never places an economy tower', () => {
    const r = runMatch(base);
    expect(r.placed['ore-extractor']).toBeUndefined();
    expect(Object.keys(r.placed).length).toBeGreaterThan(0);
    expect(r.rounds.length).toBe(8);
  });

  it('Restricted Arsenal: only the allowed towers are placed, even by a bot that wants others', () => {
    const r = runMatch({
      ...base,
      difficulty: 'restricted-arsenal',
      challenge: 'restricted-arsenal',
    });
    const towers = Object.keys(r.placed).filter((k) => !k.startsWith('hero:'));
    expect(towers.length).toBeGreaterThan(0);
    expect(towers.length).toBeLessThanOrEqual(3);
  });

  it('Nonstop: the match chains rounds and records one stat per round', () => {
    const r = runMatch({ ...base, difficulty: 'nonstop', challenge: 'nonstop', rounds: [1, 6] });
    expect(r.reached).toBeGreaterThanOrEqual(1);
    r.rounds.forEach((x, i) => expect(x.round).toBe(i + 1));
    expect(r.rounds.length).toBe(r.reached);
  });

  it('is deterministic', () => {
    const a = runMatch({ ...base, rounds: [1, 5] });
    const b = runMatch({ ...base, rounds: [1, 5] });
    expect(a.hash).toBe(b.hash);
  });
});
