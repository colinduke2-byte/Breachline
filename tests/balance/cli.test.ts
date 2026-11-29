/** P4-01: argument parsing, the match list, and the research presets' legality. */
import { describe, expect, it } from 'vitest';
import { standardContent } from '@data/standard';
import { loadContent } from '@data/validate';
import { BOTS } from '../../tools/balance/bots';
import { buildSpecs, parseArgs } from '../../tools/balance/cli';
import { RESEARCH_POINTS, RESEARCH_PRESETS } from '../../tools/balance/loadouts';

const content = loadContent(JSON.parse(JSON.stringify(standardContent)), { partial: true });

describe('balance CLI (P4-01)', () => {
  it('defaults to everything: every map x 3 difficulties x all bots x 3 seeds, no loadout', () => {
    const o = parseArgs([]);
    const nMaps = standardContent.maps?.length ?? 0; // P5: grows with each new map
    expect(o.maps).toHaveLength(nMaps);
    // P5-58: Boss Rush is a challenge override now; P5-64's Breach follows the Standard three
    expect(o.difficulties.slice(0, 3)).toEqual(['easy', 'medium', 'hard']);
    expect(o.difficulties).not.toContain('boss-rush');
    expect(o.bots).toHaveLength(BOTS.length);
    const specs = buildSpecs({ ...o, workers: 0 });
    expect(specs).toHaveLength(nMaps * o.difficulties.length * BOTS.length * 3);
    expect(specs.every((s) => s.hero === null && s.research.length === 0)).toBe(true);
  });

  it('parses the card example and lists', () => {
    const o = parseArgs([
      '--map',
      'rimeholm-colony',
      '--difficulty',
      'hard',
      '--bots',
      'naive,generalist',
      '--seeds',
      '2',
      '--rounds',
      '1-15',
    ]);
    expect(o).toMatchObject({
      maps: ['rimeholm-colony'],
      difficulties: ['hard'],
      bots: ['naive', 'generalist'],
      seeds: 2,
      rounds: [1, 15],
    });
  });

  it("loadout default uses each bot's hero and research preset; overrides win", () => {
    const o = parseArgs([
      '--bots',
      'generalist',
      '--map',
      'dustfall-mine',
      '--difficulty',
      'easy',
      '--seeds',
      '1',
      '--loadout',
      'none,default',
    ]);
    const [none, def] = buildSpecs(o);
    expect(none).toMatchObject({ hero: null, research: [], loadout: 'none' });
    expect(def).toMatchObject({ hero: 'commander-rook', loadout: 'default' });
    expect(def!.research).toEqual(RESEARCH_PRESETS.logistics);
    const [over] = buildSpecs(
      parseArgs([
        '--bots',
        'generalist',
        '--map',
        'dustfall-mine',
        '--difficulty',
        'easy',
        '--seeds',
        '1',
        '--hero',
        'vega',
        '--research',
        'tech',
      ]),
    );
    expect(over).toMatchObject({ hero: 'vega', loadout: 'none,hero=vega,research=tech' });
  });

  it('rejects unknown ids and bad values', () => {
    expect(() => parseArgs(['--map', 'nowhere'])).toThrow(/unknown map/);
    expect(() => parseArgs(['--bots', 'nobody'])).toThrow(/unknown bot/);
    expect(() => parseArgs(['--rounds', '9-3'])).toThrow();
    expect(() => parseArgs(['--seeds', '0'])).toThrow();
    expect(() => parseArgs(['--frobnicate'])).toThrow(/unknown option/);
  });

  it('--merge takes a comma list of earlier result files (P5-60)', () => {
    expect(parseArgs(['--merge', 'a.json, b.json']).merge).toEqual(['a.json', 'b.json']);
    expect(parseArgs([]).merge).toBeUndefined();
  });

  it('every research preset is a legal build within the point budget', () => {
    const nodes = new Map(content.research.map((n) => [n.id, n]));
    for (const [name, ids] of Object.entries(RESEARCH_PRESETS)) {
      let cost = 0;
      const owned = new Set<string>();
      for (const id of ids) {
        const n = nodes.get(id);
        expect(n, `${name}: ${id}`).toBeDefined();
        for (const req of n!.requires)
          expect(owned.has(req), `${name}: ${id} needs ${req}`).toBe(true);
        owned.add(id);
        cost += n!.cost;
      }
      expect(cost, name).toBeLessThanOrEqual(RESEARCH_POINTS);
    }
  });

  it('every bot names real towers, heroes and presets', () => {
    const towers = new Set(content.towers.map((t) => t.id));
    for (const b of BOTS) {
      for (const g of [...b.goals, ...b.repeat])
        if (g.kind === 'have') expect(towers.has(g.tower), `${b.id}: ${g.tower}`).toBe(true);
      if (b.hero) expect(content.heroes.some((h) => h.id === b.hero)).toBe(true);
      expect(RESEARCH_PRESETS[b.research], b.id).toBeDefined();
    }
  });
});
