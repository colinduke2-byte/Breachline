/** P7-61: scatter-node, missile-battery, arc-coil and inferno have 9 distinct T3-T5 looks. */
import { describe, expect, it } from 'vitest';
import { FxEntrySchema } from '@game/render/fx/fxSpec';
import { resolveTowerFx } from '@game/render/fx/resolveFx';
import { TOWER_FX } from '@game/render/fx/towerFx';

const TOWERS = ['scatter-node', 'missile-battery', 'arc-coil', 'inferno'] as const;
const GOLD = 0xffd54a;

function tiersFor(path: number, tier: number): number[] {
  const t = [0, 0, 0];
  t[path] = tier;
  return t;
}

describe('P7-61 per-tower FX', () => {
  for (const id of TOWERS) {
    it(`${id}: 9 distinct, valid T3-T5 looks, none equal to base`, () => {
      const seen = new Set<string>();
      for (let p = 0; p < 3; p++)
        for (let tier = 3; tier <= 5; tier++) {
          const fx = resolveTowerFx(id, tiersFor(p, tier));
          expect(FxEntrySchema.safeParse(fx).success).toBe(true);
          expect(fx, `${id} ${'abc'[p]}${tier} vs base`).not.toBe(TOWER_FX[id]!.base);
          seen.add(JSON.stringify(fx));
        }
      expect(seen.size).toBe(9);
    });

    it(`${id}: every T5 has gold trim and lights >= 1.4`, () => {
      for (let p = 0; p < 3; p++) {
        const fx = resolveTowerFx(id, tiersFor(p, 5));
        const gold = [
          fx.muzzle.color,
          fx.impact.color,
          fx.beam.edge,
          fx.projectile.trail?.color,
        ].includes(GOLD);
        expect(gold, `${id} c${p}`).toBe(true);
        expect(fx.lights.intensity).toBeGreaterThanOrEqual(1.4);
      }
    });

    it(`${id}: patches stay within the readability caps`, () => {
      for (let p = 0; p < 3; p++)
        for (let tier = 3; tier <= 5; tier++) {
          const fx = resolveTowerFx(id, tiersFor(p, tier));
          if (fx.projectile.trail?.kind === 'ribbon')
            expect(fx.projectile.trail.length).toBeLessThanOrEqual(40);
          if (id === 'scatter-node') {
            expect(fx.projectile.trail?.kind).not.toBe('ribbon'); // a dozens-of-pellets spray
            expect(fx.muzzle.scale).toBeLessThanOrEqual(1);
          }
        }
    });
  }
});
