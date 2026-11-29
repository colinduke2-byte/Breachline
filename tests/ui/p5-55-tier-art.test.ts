import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { manifest } from '../../src/game/assets/entries';

const TOWERS = ['arc', 'drone', 'ore', 'laser'] as const;
const MODS = ['a1', 'a2', 'b1', 'b2'] as const;

describe('P5-55 upgrade art', () => {
  for (const t of TOWERS) {
    it(`${t}: 4 mod overlays + base-t2 exist, are 96x96 and registered`, () => {
      for (const m of MODS) {
        const path = `assets/svg/towers/${t}-mod-${m}.svg`;
        expect(existsSync(path)).toBe(true);
        expect(readFileSync(path, 'utf8')).toContain('viewBox="0 0 96 96"');
        expect(manifest.some((e) => e.key === `tower-${t}-mod-${m}` && e.path === path)).toBe(true);
      }
      expect(manifest.some((e) => e.key === `tower-${t}-base-t2`)).toBe(true);
    });
  }
  it('drone craft variants exist and are registered', () => {
    for (const m of MODS) {
      expect(existsSync(`assets/svg/towers/drone-craft-${m}.svg`)).toBe(true);
      expect(manifest.some((e) => e.key === `tower-drone-craft-${m}`)).toBe(true);
    }
  });
});
