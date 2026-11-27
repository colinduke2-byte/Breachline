import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { manifest } from '../../src/game/assets/manifest';

const root = resolve(__dirname, '../..');
const byKey = new Map(manifest.map((m) => [m.key, m]));
const TOWERS = ['scatter', 'sniper', 'missile', 'cryo', 'arc', 'drone', 'ore', 'laser'] as const;
const SUFFIXES = ['', '-head', '-a3', '-a4', '-b3', '-b4'] as const;
// PLAN 1.4 abilities (Storm Gatling lives in the P1 set)
const ABILITIES = [
  'maelstrom',
  'supply-drop',
  'overwatch',
  'bunker-buster',
  'shockwave',
  'absolute-zero',
  'tempest',
  'strafing-run',
  'orbital-strike',
  'central-reserve',
  'solar-lance',
];
const EFFECTS = [
  'proj-scatter',
  'proj-sniper',
  'proj-missile',
  'proj-cryo',
  'proj-arc',
  'proj-drone-dart',
  'proj-laser-beam',
  'proj-ore-pickup',
  'tower-drone-craft',
];
const svgOf = (key: string): string => readFileSync(resolve(root, byKey.get(key)!.path), 'utf8');

describe('P2-13 tower art', () => {
  it.each(TOWERS.flatMap((t) => SUFFIXES.map((s) => `tower-${t}${s}`)))(
    '%s is a 96x96 sprite',
    (key) => {
      const m = byKey.get(key);
      expect(m, `missing manifest key ${key}`).toBeDefined();
      expect([m!.width, m!.height]).toEqual([96, 96]);
      expect(existsSync(resolve(root, m!.path))).toBe(true);
    },
  );

  it.each(TOWERS)('%s has visually distinct heads for every tier', (t) => {
    const heads = ['-head', '-a3', '-a4', '-b3', '-b4'].map((s) => svgOf(`tower-${t}${s}`));
    expect(new Set(heads).size).toBe(5);
    expect(svgOf(`tower-${t}`)).not.toBe(heads[0]);
  });

  it('every tower id has a distinct base', () => {
    expect(new Set(TOWERS.map((t) => svgOf(`tower-${t}`))).size).toBe(TOWERS.length);
  });

  it.each(EFFECTS)('%s effect sprite is registered', (key) => {
    expect(byKey.has(key), key).toBe(true);
  });

  it('laser beam texture is tileable (full-width bands, no end caps)', () => {
    const svg = svgOf('proj-laser-beam');
    expect(svg).not.toMatch(/<circle|<path d="M[^"]*[CQA]/);
    expect(svg.match(/<rect x="0"[^>]*width="64"/g)?.length).toBeGreaterThanOrEqual(3);
  });

  it.each(ABILITIES)('ability-%s is a 48x48 icon', (name) => {
    const m = byKey.get(`ability-${name}`);
    expect(m, `missing ability-${name}`).toBeDefined();
    expect([m!.width, m!.height]).toEqual([48, 48]);
  });

  it('uses only palette colours for tower art', () => {
    const palette = JSON.parse(
      readFileSync(resolve(root, 'assets/palette.json'), 'utf8'),
    ) as unknown;
    const allowed = new Set(
      (JSON.stringify(palette).match(/#[0-9a-f]{6}/gi) ?? []).map((c) => c.toLowerCase()),
    );
    // extra neutrals already used by the Pulse set
    for (const c of ['#ffffff', '#d7e6f5']) allowed.add(c);
    const keys = manifest
      .filter((m) => /^(tower|proj)-(scatter|sniper|missile|cryo|arc|drone|ore|laser)/.test(m.key))
      .map((m) => m.key);
    for (const k of keys) {
      for (const c of svgOf(k).match(/#[0-9a-fA-F]{6}/g) ?? [])
        expect(allowed.has(c.toLowerCase()), `${k}: ${c}`).toBe(true);
    }
  });
});
