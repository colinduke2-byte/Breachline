import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { manifest } from '../../src/game/assets/manifest';

const root = resolve(__dirname, '../..');
const keys = new Map(manifest.map((m) => [m.key, m]));

const small = [
  'spark',
  'drone',
  'striker',
  'racer',
  'swarmer',
  'void',
  'cryo',
  'hybrid',
  'plated',
  'prism',
  'bulwark',
];
const bosses: [string, number][] = [
  ['carrier', 128],
  ['dreadnought', 192],
  ['titan', 256],
];

describe('P2-12 unit art', () => {
  it.each(small)('%s has body and 2 pop frames at 64px', (id) => {
    for (const k of [`unit-${id}`, `unit-${id}-pop-0`, `unit-${id}-pop-1`]) {
      expect(keys.get(k), k).toBeDefined();
      expect([keys.get(k)!.width, keys.get(k)!.height]).toEqual([64, 64]);
    }
  });

  it.each(bosses)(
    'boss %s has body, 3 damage stages and a 4-frame explosion at %ipx',
    (id, size) => {
      const need = [
        `unit-${id}`,
        ...[0, 1, 2].map((i) => `unit-${id}-dmg-${i}`),
        ...[0, 1, 2, 3].map((i) => `unit-${id}-pop-${i}`),
      ];
      for (const k of need) {
        expect(keys.get(k), k).toBeDefined();
        expect([keys.get(k)!.width, keys.get(k)!.height]).toEqual([size, size]);
      }
    },
  );

  it.each(['camo', 'regen', 'flying', 'frozen', 'burn', 'stun'])('fx-%s exists', (n) => {
    expect(keys.has(`fx-${n}`)).toBe(true);
  });

  it('every unit/fx svg on disk is in the manifest (no orphans)', () => {
    const paths = new Set(manifest.map((m) => m.path));
    for (const dir of ['assets/svg/units', 'assets/svg/fx']) {
      for (const f of readdirSync(resolve(root, dir)).filter((n) => n.endsWith('.svg'))) {
        expect(paths.has(`${dir}/${f}`), `${dir}/${f}`).toBe(true);
      }
    }
  });

  it('unit bodies are visually distinct (unique file contents)', () => {
    const bodies = [...small, ...bosses.map(([b]) => b)].map((id) => keys.get(`unit-${id}`)!.path);
    for (const p of bodies) expect(existsSync(resolve(root, p))).toBe(true);
    expect(new Set(bodies).size).toBe(bodies.length);
  });
});
