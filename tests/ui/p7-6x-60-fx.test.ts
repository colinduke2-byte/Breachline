/**
 * P7-60: pulse-turret, laser-lance, cryo-emitter and rail-sniper each have 9 distinct resolved
 * T3–T5 looks (3 paths x tiers 3-5), and every T5 carries the gold trim and a bright light.
 */
import { describe, expect, it } from 'vitest';
import { resolveTowerFx } from '@game/render/fx/resolveFx';

const TOWERS = ['pulse-turret', 'laser-lance', 'cryo-emitter', 'rail-sniper'];
const GOLD = 0xffd54a;

function tiersFor(path: number, tier: number): number[] {
  const t = [0, 0, 0];
  t[path] = tier;
  return t;
}

describe('P7-60 tower FX rows', () => {
  for (const type of TOWERS) {
    it(`${type}: 9 distinct T3-T5 looks`, () => {
      const seen = new Map<string, string>();
      for (let path = 0; path < 3; path++) {
        for (let tier = 3; tier <= 5; tier++) {
          const key = JSON.stringify(resolveTowerFx(type, tiersFor(path, tier)));
          const label = `${'abc'[path]}${tier}`;
          expect(seen.get(key), `${type} ${label} equals ${seen.get(key)}`).toBeUndefined();
          seen.set(key, label);
        }
      }
      expect(seen.size).toBe(9);
    });

    it(`${type}: every T5 has gold trim and lights >= 1.4`, () => {
      for (let path = 0; path < 3; path++) {
        const fx = resolveTowerFx(type, tiersFor(path, 5));
        const golds = [
          fx.muzzle.color,
          fx.projectile.trail?.color,
          fx.impact.color,
          fx.beam.edge,
        ].filter((c) => c === GOLD);
        expect(golds.length, `${type} ${'abc'[path]}5 gold`).toBeGreaterThan(0);
        expect(fx.lights.intensity).toBeGreaterThanOrEqual(1.4);
      }
    });

    it(`${type}: T5 looks differ from every T0 look`, () => {
      const base = JSON.stringify(resolveTowerFx(type, [0, 0, 0]));
      for (let path = 0; path < 3; path++) {
        expect(JSON.stringify(resolveTowerFx(type, tiersFor(path, 5)))).not.toBe(base);
      }
    });
  }
});
