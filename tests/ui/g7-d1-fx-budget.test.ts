/**
 * G7-D1 (D5 + D6): the boss entrance stays small and short, and the tower FX table honours
 * FX-SPEC rule 3 for every legal tier combination (fire rate derived from tower data).
 */
import { describe, expect, it } from 'vitest';
import { standardContent } from '@data/standard';
import { loadContent } from '@data/validate';
import { isLegalTiers, pathShape, resolveLoadout, tierCombos } from '@data/patch';
import { TOWER_FX } from '@game/render/fx/towerFx';
import { resolveTowerFx } from '@game/render/fx/resolveFx';
import { BOSS_FX } from '@game/views/boss/bossFxConfig';

/** Shots per second a loadout can sustain (fastest firing behavior). */
function shotsPerSecond(loadout: { behaviors: readonly unknown[] }): number {
  let rate = 0;
  for (const raw of loadout.behaviors) {
    const b = raw as {
      kind: string;
      interval?: number;
      count?: number;
      volley?: { shots: number };
    };
    if (b.interval === undefined) continue;
    if (['aura', 'drone', 'reveal', 'pull'].includes(b.kind)) continue;
    const perShot = b.kind === 'projectile' ? (b.count ?? 1) : 1;
    rate = Math.max(rate, ((b.volley?.shots ?? 1) * perShot) / b.interval);
  }
  return rate;
}

/** Ribbon px budgets (FX-SPEC rule 3 and the G7 D6 pool-fairness rule). */
const FAST_RATE = 4;
const FAST_MAX_LEN = 90;
const VERY_FAST_RATE = 10;
const VERY_FAST_MAX_LEN = 40;
const ANY_MAX_LEN = 90;
/** length x shots per second: live ribbon px per second per tower, so the 64-slot pool is shared. */
const PX_PER_SEC_BUDGET = 650;

describe('G7 D6: tower FX ribbon budget', () => {
  const content = loadContent(JSON.parse(JSON.stringify(standardContent)), { partial: true });
  const defs = content.towers.filter((t) => TOWER_FX[t.id]);

  it('covers the fx table', () => {
    expect(defs.length).toBeGreaterThanOrEqual(10);
  });

  for (const def of defs) {
    it(`${def.id}: ribbon length x fire rate stays in budget at every legal tier combo`, () => {
      const shape = pathShape(def);
      for (const tiers of tierCombos(shape)) {
        if (!isLegalTiers(tiers, shape)) continue;
        const rate = shotsPerSecond(resolveLoadout(def, tiers));
        const trail = resolveTowerFx(def.id, tiers).projectile.trail;
        if (!trail || trail.kind !== 'ribbon') continue;
        const at = `${def.id} ${tiers.join('-')} (${rate.toFixed(2)}/s, ribbon ${trail.length})`;
        expect(trail.length, at).toBeLessThanOrEqual(ANY_MAX_LEN);
        if (rate > FAST_RATE) expect(trail.length, at).toBeLessThanOrEqual(FAST_MAX_LEN);
        if (rate >= VERY_FAST_RATE) expect(trail.length, at).toBeLessThanOrEqual(VERY_FAST_MAX_LEN);
        expect(trail.length * rate, at).toBeLessThanOrEqual(PX_PER_SEC_BUDGET);
      }
    });
  }
});

describe('G7 D5: boss entrance stays small', () => {
  const E = BOSS_FX.entrance;
  it('banner is at most 520x64, under the boss bars and above the map centre', () => {
    expect(E.bannerW).toBeLessThanOrEqual(520);
    expect(E.bannerH).toBeLessThanOrEqual(64);
    const B = BOSS_FX.bars;
    const barsBottom = B.y + B.h + (B.max - 1) * (B.smallH + B.gap);
    expect(E.bannerY).toBeGreaterThanOrEqual(barsBottom);
    expect(E.bannerY + E.bannerH).toBeLessThan(450);
  });
  it('darkens at most 25% and the whole banner lasts at most 2 s', () => {
    expect(E.darkenAlpha).toBeLessThanOrEqual(0.25);
    expect(E.slideInMs + E.holdMs + E.slideOutMs).toBeLessThanOrEqual(2000);
  });
  it('cards are compact, at most 3, translucent, and gone within 2 s of the last add', () => {
    expect(E.card.max).toBeLessThanOrEqual(3);
    expect(E.card.h).toBeLessThanOrEqual(44);
    expect(E.card.fillAlpha).toBeLessThan(0.9);
    expect(E.card.holdMs + E.card.fadeMs).toBeLessThanOrEqual(2000);
  });
  it('the splash delay is a config value of 0.6 s', () => {
    expect(E.afterSplashDelayMs).toBe(600);
  });
});
