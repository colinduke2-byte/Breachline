import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { manifest } from '../../src/game/assets/manifest';

const root = resolve(__dirname, '../..');
const byKey = new Map(manifest.map((m) => [m.key, m]));
const svgOf = (key: string): string => readFileSync(resolve(root, byKey.get(key)!.path), 'utf8');
const HEROES = ['rook', 'vega'] as const;
const size = (keys: string[], w: number, h: number): void => {
  for (const k of keys) {
    const m = byKey.get(k);
    expect(m, `missing ${k}`).toBeDefined();
    expect([m!.width, m!.height], k).toEqual([w, h]);
    expect(existsSync(resolve(root, m!.path)), k).toBe(true);
  }
};
const P3 = [
  ...HEROES.flatMap((h) => [
    `hero-${h}`,
    `hero-${h}-head`,
    `hero-${h}-l4`,
    `hero-${h}-l7`,
    `hero-${h}-l10`,
    `hero-${h}-portrait`,
  ]),
  ...['rally', 'airstrike', 'overload-beam', 'orbital-lance'].map((a) => `ability-${a}`),
  ...['spike-strip', 'orbital-strike', 'shield-patch', 'cash-crate'].flatMap((d) => [
    `drop-${d}`,
    `world-${d}`,
  ]),
  ...['kinetic', 'ordnance', 'tech', 'logistics'].map((b) => `research-${b}`),
  'research-node-locked',
  'research-node-available',
  'research-node-owned',
  'medal-bronze',
  'medal-silver',
  'medal-gold',
  'medal-challenge',
  'medal-empty',
  'icon-shard',
  'icon-xp',
  'badge-level',
];

describe('P3-10 art', () => {
  it.each(HEROES)('%s: 96x96 base, head, level variants and portrait', (h) => {
    size(
      [
        `hero-${h}`,
        `hero-${h}-head`,
        `hero-${h}-l4`,
        `hero-${h}-l7`,
        `hero-${h}-l10`,
        `hero-${h}-portrait`,
      ],
      96,
      96,
    );
  });

  it.each(HEROES)('%s level variants are visually distinct', (h) => {
    const heads = ['-head', '-l4', '-l7', '-l10'].map((s) => svgOf(`hero-${h}${s}`));
    expect(new Set(heads).size).toBe(4);
    expect(svgOf(`hero-${h}`)).not.toBe(heads[0]);
  });

  it('heroes are distinct from each other', () => {
    for (const s of ['', '-head', '-l4', '-l7', '-l10', '-portrait'])
      expect(svgOf(`hero-rook${s}`)).not.toBe(svgOf(`hero-vega${s}`));
  });

  it('ability icons are 48x48', () =>
    size(
      ['rally', 'airstrike', 'overload-beam', 'orbital-lance'].map((a) => `ability-${a}`),
      48,
      48,
    ));

  it('Support Drop icons are 48x48 and have world sprites', () => {
    size(
      ['spike-strip', 'orbital-strike', 'shield-patch', 'cash-crate'].map((d) => `drop-${d}`),
      48,
      48,
    );
    size(['world-spike-strip'], 64, 32);
    size(['world-orbital-strike'], 96, 96);
    size(['world-shield-patch'], 64, 64);
    size(['world-cash-crate'], 48, 48);
  });

  it('research: 4 branch icons and 3 node frame states', () => {
    size(
      ['kinetic', 'ordnance', 'tech', 'logistics'].map((b) => `research-${b}`),
      48,
      48,
    );
    const f = ['locked', 'available', 'owned'].map((s) => {
      size([`research-node-${s}`], 64, 64);
      return svgOf(`research-node-${s}`);
    });
    expect(new Set(f).size).toBe(3);
  });

  it('medals: bronze/silver/gold/challenge/empty are distinct 48x48', () => {
    const keys = ['bronze', 'silver', 'gold', 'challenge', 'empty'].map((m) => `medal-${m}`);
    size(keys, 48, 48);
    expect(new Set(keys.map(svgOf)).size).toBe(5);
  });

  it('currency, xp and level badge exist', () => {
    size(['icon-shard', 'icon-xp'], 48, 48);
    size(['badge-level'], 64, 64);
  });

  it('uses only palette colours', () => {
    const palette = readFileSync(resolve(root, 'assets/palette.json'), 'utf8');
    const allowed = new Set((palette.match(/#[0-9a-f]{6}/gi) ?? []).map((c) => c.toLowerCase()));
    for (const c of ['#ffffff', '#d7e6f5']) allowed.add(c);
    for (const k of P3)
      for (const c of svgOf(k).match(/#[0-9a-fA-F]{6}/g) ?? [])
        expect(allowed.has(c.toLowerCase()), `${k}: ${c}`).toBe(true);
  });
});
