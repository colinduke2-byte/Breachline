/**
 * P7-52 boss events: the pure math (entrance timeline, cards, stacked bar layout and order,
 * in-place ghost, damage stages, death stages, shake, slow-mo).
 */
import { describe, expect, it } from 'vitest';
import { BOSS_BAR_RECT } from '../../src/game/ui/hud/cornerLayout';
import { ghostStep } from '../../src/game/views/bossBar';
import { bossDamageStage } from '../../src/game/views/UnitOverlays';
import { VIEWS } from '../../src/game/views/viewsConfig';
import { BOSS_FX } from '../../src/game/views/boss/bossFxConfig';
import {
  ENTRANCE_MS,
  bannerText,
  barRect,
  bossStackBottom,
  cardFrame,
  damageStage,
  darkenAlpha,
  deathStages,
  entranceFrame,
  formatHp,
  ghostStepInPlace,
  newDeathStages,
  newEntranceFrame,
  nudgeAmount,
  shade,
  shakeFor,
  shardAt,
  slowMoFactor,
  sortByProgressDesc,
} from '../../src/game/views/boss/bossFxMath';
import { bossSlowMo } from '../../src/game/views/boss/slowMo';

const E = BOSS_FX.entrance;
const D = BOSS_FX.death;

describe('P7-52 entrance timeline', () => {
  it('slides the banner in, holds it, slides it out, then is done', () => {
    const f = newEntranceFrame();
    expect(entranceFrame(0, false, false, f).bannerDx).toBeLessThan(-1000);
    expect(entranceFrame(E.slideInMs + 10, false, false, f).bannerDx).toBe(0);
    expect(f.bannerAlpha).toBe(1);
    expect(entranceFrame(ENTRANCE_MS - 10, false, false, f).bannerDx).toBeGreaterThan(1000);
    expect(entranceFrame(ENTRANCE_MS, false, false, f).done).toBe(true);
    expect(f.bannerAlpha).toBe(0);
  });

  it('darkens for 0.4 s only, peaking at darkenAlpha; Low and Reduce motion skip it', () => {
    expect(darkenAlpha(E.darkenMs * 0.4)).toBeCloseTo(E.darkenAlpha);
    expect(darkenAlpha(E.darkenMs)).toBe(0);
    expect(darkenAlpha(-1)).toBe(0);
    const f = newEntranceFrame();
    expect(entranceFrame(150, false, false, f).darkenAlpha).toBeGreaterThan(E.darkenAlpha * 0.7);
    expect(entranceFrame(150, false, true, f).darkenAlpha).toBe(0);
    expect(entranceFrame(150, true, false, f).darkenAlpha).toBe(0);
  });

  it('nudges the camera out and back; Reduce motion: no nudge, no siren flashing, no slide', () => {
    expect(nudgeAmount(0)).toBe(0);
    expect(nudgeAmount(E.nudgeMs * 0.4)).toBeCloseTo(1);
    expect(nudgeAmount(E.nudgeMs)).toBe(0);
    const f = newEntranceFrame();
    entranceFrame(E.nudgeMs * 0.4, true, false, f);
    expect(f.nudge).toBe(0);
    expect(f.bannerDx).toBe(0);
    for (let ms = 0; ms < ENTRANCE_MS; ms += 50)
      expect(entranceFrame(ms, true, false, f).siren).toBe(0);
    const phases = new Set<number>();
    for (let ms = 0; ms < ENTRANCE_MS; ms += 50)
      phases.add(entranceFrame(ms, false, false, f).siren);
    expect(phases.size).toBe(2);
  });

  it('cards slide in, hold after the newest card, then fade together', () => {
    const o = { alpha: 0, dy: 0, done: true };
    expect(cardFrame(0, 0, false, o).alpha).toBe(0);
    expect(cardFrame(E.card.slideMs, 0, false, o).alpha).toBe(1);
    expect(cardFrame(5000, E.card.holdMs - 1, false, o).alpha).toBe(1);
    expect(cardFrame(5000, E.card.holdMs + E.card.fadeMs / 2, false, o).alpha).toBeCloseTo(0.5);
    expect(cardFrame(5000, E.card.holdMs + E.card.fadeMs, false, o).done).toBe(true);
    expect(cardFrame(10, 10, true, o).dy).toBe(0);
  });

  it('banner text and HP formatting', () => {
    expect(bannerText('Titan', 1)).toBe('TITAN INBOUND');
    expect(bannerText('', 3)).toBe('3 BOSSES INBOUND');
    expect(formatHp(4000)).toBe('4,000');
    expect(formatHp(1234567.4)).toBe('1,234,567');
    expect(formatHp(700)).toBe('700');
  });
});

describe('P7-52 stacked bars', () => {
  it('row 0 is exactly the HUD boss bar rect; later rows stack below it', () => {
    const r = { x: 0, y: 0, w: 0, h: 0 };
    expect(barRect(0, r)).toEqual({ ...BOSS_BAR_RECT });
    const y1 = barRect(1, r).y;
    expect(y1).toBe(BOSS_BAR_RECT.y + BOSS_BAR_RECT.h + BOSS_FX.bars.gap);
    expect(barRect(2, r).y).toBe(y1 + BOSS_FX.bars.smallH + BOSS_FX.bars.gap);
    expect(bossStackBottom(0)).toBe(0);
    expect(bossStackBottom(1)).toBe(BOSS_BAR_RECT.y + BOSS_BAR_RECT.h);
    expect(bossStackBottom(9)).toBe(bossStackBottom(BOSS_FX.bars.max));
    expect(bossStackBottom(4)).toBe(barRect(3, r).y + barRect(3, r).h);
  });

  it('orders by lane progress, furthest first, stable on ties', () => {
    const idx = Int32Array.from([0, 1, 2, 3]);
    const key = Float64Array.from([0.2, 0.9, 0.5, 0.9]);
    sortByProgressDesc(idx, key, 4);
    expect([...idx]).toEqual([1, 3, 2, 0]);
  });

  it('the in-place ghost matches bossBar.ghostStep', () => {
    let ref = { ghost: 1, sinceHitMs: 0 };
    const s = Float64Array.from([1, 0]);
    let prev = 1;
    const fracs = [1, 0.8, 0.8, 0.8, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6];
    for (const f of fracs) {
      ref = ghostStep(ref, f, prev, 100, BOSS_FX.bars.ghostHoldMs, BOSS_FX.bars.ghostPerSec, false);
      ghostStepInPlace(s, 0, f, prev, 100, false);
      expect(s[0]).toBeCloseTo(ref.ghost, 9);
      prev = f;
    }
    ghostStepInPlace(s, 0, 0.1, 0.6, 16, true);
    expect(s[0]).toBe(0.1);
  });
});

describe('P7-52 damage stages', () => {
  it('match UnitOverlays (sparks fire exactly when the dmg frame swaps)', () => {
    const th = VIEWS.boss.damageThresholds;
    expect(th).toEqual([0.75, 0.5, 0.25]);
    for (let f = 0; f <= 1.0001; f += 0.01) expect(damageStage(f, th)).toBe(bossDamageStage(f, th));
  });
});

describe('P7-52 death', () => {
  it('runs flash -> fireball -> debris -> ring -> smoke in order', () => {
    const s = newDeathStages();
    deathStages(10, false, s);
    expect(s.flash).toBeGreaterThan(0.9);
    expect(s.debris).toBe(-1);
    deathStages(D.debrisStartMs + 10, false, s);
    expect(s.fireball).toBeGreaterThan(0);
    expect(s.debris).toBeGreaterThanOrEqual(0);
    deathStages(D.smokeStartMs + 10, false, s);
    expect(s.ring).toBeGreaterThanOrEqual(0);
    expect(s.smoke).toBeGreaterThanOrEqual(0);
    expect(s.flash).toBe(-1);
    expect(deathStages(D.totalMs, false, s).done).toBe(true);
  });

  it('Low is simpler: no debris or smoke, and ends with the ring', () => {
    const s = newDeathStages();
    for (let ms = 0; ms < D.totalMs; ms += 20) {
      deathStages(ms, true, s);
      expect(s.debris).toBe(-1);
      expect(s.smoke).toBe(-1);
    }
    expect(deathStages(D.ringStartMs + D.ringMs, true, s).done).toBe(true);
  });

  it('shards fly out and fall, fading at the end', () => {
    const o = { dx: 0, dy: 0, rot: 0, alpha: 0, scale: 0 };
    shardAt(0, 16, 5, 0, 64, o);
    expect(Math.hypot(o.dx, o.dy)).toBe(0);
    shardAt(0, 16, 5, 0.5, 64, o);
    expect(Math.hypot(o.dx, o.dy)).toBeGreaterThan(50);
    const mid = o.dy;
    shardAt(0, 16, 5, 1, 64, o);
    expect(o.dy).toBeGreaterThan(mid); // gravity
    expect(o.alpha).toBeCloseTo(0, 9);
  });

  it('shake scales with boss size, is capped, and the final kill shakes longer', () => {
    const carrier = shakeFor(30, false);
    const titan = shakeFor(64, false);
    expect(titan.intensity).toBeGreaterThan(carrier.intensity);
    expect(shakeFor(1000, true).intensity).toBe(D.shakeMax);
    expect(shakeFor(30, true).ms).toBeGreaterThan(carrier.ms);
  });

  it('slow-mo: slowMoScale for 150 ms easing back to 1', () => {
    expect(slowMoFactor(0)).toBe(D.slowMoScale);
    expect(slowMoFactor(D.slowMoMs * 0.5)).toBe(D.slowMoScale);
    expect(slowMoFactor(D.slowMoMs * 0.9)).toBeGreaterThan(D.slowMoScale);
    expect(slowMoFactor(D.slowMoMs)).toBe(1);
    expect(slowMoFactor(-5)).toBe(1);
    bossSlowMo.reset();
    expect(bossSlowMo.scale(1000)).toBe(1);
    bossSlowMo.trigger(1000);
    expect(bossSlowMo.scale(1050)).toBe(D.slowMoScale);
    expect(bossSlowMo.scale(1000 + D.slowMoMs)).toBe(1);
    bossSlowMo.reset();
  });

  it('shade lightens and darkens', () => {
    expect(shade(0x808080, 1)).toBe(0xffffff);
    expect(shade(0x808080, -1)).toBe(0);
    expect(shade(0x3d2a5c, 0)).toBe(0x3d2a5c);
  });
});

describe('P7-52 CameraOffset', () => {
  it('writes the scroll, yields once someone else moved it, and releases to 0', async () => {
    const { CameraOffset } = await import('../../src/game/views/boss/cameraOffset');
    const cam = { scrollX: 0, scrollY: 0 };
    const off = new CameraOffset();
    expect(off.apply(cam, 5, -3)).toBe(true);
    expect(cam).toEqual({ scrollX: 5, scrollY: -3 });
    expect(off.apply(cam, 6, 2)).toBe(true);
    cam.scrollX = 11; // another shake took over
    expect(off.apply(cam, 1, 1)).toBe(false);
    expect(cam.scrollX).toBe(11);
    off.release(cam);
    expect(cam.scrollX).toBe(11); // not ours: untouched
    cam.scrollX = 0;
    cam.scrollY = 0;
    expect(off.apply(cam, 2, 2)).toBe(true);
    off.release(cam);
    expect(cam).toEqual({ scrollX: 0, scrollY: 0 });
  });
});
