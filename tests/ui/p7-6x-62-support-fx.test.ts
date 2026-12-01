/**
 * P7-62: the support towers' FX rows (gravity-well, radar, drone-bay, ore-extractor): 9 distinct
 * resolved T3-T5 looks each, T5s carry gold trim and a bright light, and the fast drone keeps
 * to the readability caps.
 */
import { describe, expect, it } from 'vitest';
import { FxEntrySchema } from '@game/render/fx/fxSpec';
import { resolveTowerFx } from '@game/render/fx/resolveFx';

const TOWERS = ['gravity-well', 'radar', 'drone-bay', 'ore-extractor'];
const GOLD = 0xffd54a;

function look(type: string, path: number, tier: number) {
  const tiers = [0, 0, 0];
  tiers[path] = tier;
  return resolveTowerFx(type, tiers);
}

describe('P7-62 support tower FX', () => {
  for (const type of TOWERS) {
    it(`${type}: 9 distinct valid T3-T5 looks`, () => {
      const seen = new Set<string>();
      for (let p = 0; p < 3; p++)
        for (let t = 3; t <= 5; t++) {
          const fx = look(type, p, t);
          expect(FxEntrySchema.safeParse(fx).success).toBe(true);
          seen.add(JSON.stringify(fx));
        }
      expect(seen.size).toBe(9);
    });

    it(`${type}: every T5 has gold trim and lights >= 1.4`, () => {
      for (let p = 0; p < 3; p++) {
        const fx = look(type, p, 5);
        const gold =
          fx.muzzle.color === GOLD ||
          fx.impact.color === GOLD ||
          fx.projectile.trail?.color === GOLD;
        expect(gold, `${type} path ${p}`).toBe(true);
        expect(fx.lights.intensity).toBeGreaterThanOrEqual(1.4);
      }
    });
  }

  it('drone-bay (many fast darts) respects the readability caps', () => {
    for (let p = 0; p < 3; p++)
      for (let t = 0; t <= 5; t++) {
        const fx = look('drone-bay', p, t);
        expect(fx.muzzle.scale).toBeLessThanOrEqual(1);
        expect(fx.impact.size).toBeLessThanOrEqual(1.3);
        const tr = fx.projectile.trail;
        if (tr?.kind === 'ribbon') expect(tr.length).toBeLessThanOrEqual(40);
      }
  });
});
