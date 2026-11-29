import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { manifest } from '../../src/game/assets/manifest';

const root = resolve(__dirname, '../..');
const byKey = new Map(manifest.map((m) => [m.key, m]));
const svgOf = (key: string): string => readFileSync(resolve(root, byKey.get(key)!.path), 'utf8');
const PALETTE =
  '#ffffff' +
  JSON.stringify(
    JSON.parse(readFileSync(resolve(root, 'assets/palette.json'), 'utf8')),
  ).toLowerCase();

const SPEC: Record<string, [number, number]> = {
  'proj-bomblet': [24, 12],
  'proj-scatter-blade': [24, 24],
  'proj-scatter-nova': [28, 28],
  'proj-cryo-lance': [48, 16],
  'fx-cryo-pulse': [96, 96],
  'tower-drone-gunship': [40, 40],
};

describe('P4-23 art polish', () => {
  it.each(Object.entries(SPEC))(
    '%s is in the manifest at its size and the file exists',
    (key, [w, h]) => {
      const m = byKey.get(key);
      expect(m, key).toBeDefined();
      expect([m!.width, m!.height]).toEqual([w, h]);
      expect(existsSync(resolve(root, m!.path))).toBe(true);
      expect(svgOf(key)).toContain(`viewBox="0 0 ${w} ${h}"`);
    },
  );

  it.each(Object.keys(SPEC))('%s only uses palette colours', (key) => {
    for (const c of svgOf(key).match(/#[0-9a-fA-F]{6}/g) ?? [])
      expect(PALETTE, `${key} ${c}`).toContain(c.toLowerCase());
  });

  it('new sprites are distinct from the ones they replace', () => {
    const pairs: [string, string][] = [
      ['proj-bomblet', 'proj-missile'],
      ['proj-scatter-blade', 'proj-scatter'],
      ['proj-scatter-nova', 'proj-scatter-blade'],
      ['proj-cryo-lance', 'proj-cryo'],
      ['fx-cryo-pulse', 'proj-cryo'],
      ['tower-drone-gunship', 'tower-drone-craft'],
    ];
    for (const [a, b] of pairs) expect(svgOf(a), `${a} vs ${b}`).not.toBe(svgOf(b));
  });

  it('wired data visualKeys (cryo burst, drone gunship) point at the new art; see docs/requests.md for the audio-blocked ones', () => {
    const src = (f: string): string =>
      readFileSync(resolve(root, `src/data/towers/${f}.ts`), 'utf8');
    expect(src('cryo')).toContain("'fx-cryo-pulse'");
    expect(src('drone')).toContain("'tower-drone-gunship'");
    for (const key of Object.keys(SPEC)) expect(byKey.has(key)).toBe(true);
  });
});
