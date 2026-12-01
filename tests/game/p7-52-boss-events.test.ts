/**
 * P7-52 boss events against a real World and a stub scene: the tracker (order, fractions,
 * stages, Titan -> Dreadnought), the director (one siren per round, stacked cards and bars,
 * "+N"), the damage fx (sparks at stage changes, smoke at 25 %) and the death (every boss layer
 * explodes; the last boss alive is the finale with slow-mo, not on Low).
 */
import type Phaser from 'phaser';
import { afterEach, describe, expect, it } from 'vitest';
import { standardContent } from '@data/standard';
import { loadContent } from '@data/validate';
import { internals } from '@sim/testing';
import { createWorld, type World } from '@sim/world';
import { setMotionPrefs } from '@game/ui/transitions';
import { BossWarning } from '@game/views/BossJuice';
import { BossExplosions } from '@game/views/BossExplosions';
import { BossTracker } from '@game/views/boss/BossTracker';
import { BOSS_FX } from '@game/views/boss/bossFxConfig';
import { bossSlowMo } from '@game/views/boss/slowMo';

const content = loadContent(standardContent, { partial: true });
const newWorld = (): World =>
  createWorld({ content, mapId: 'dustfall-mine', difficultyId: 'medium' }, 3);

function stubScene(): { scene: Phaser.Scene; clock: { now: number }; shakes: number[] } {
  const clock = { now: 1000 };
  const shakes: number[] = [];
  const make = (): unknown => {
    const o: Record<string, unknown> = { visible: true, width: 100 };
    const p: unknown = new Proxy(o, {
      get(t, k: string) {
        if (k in t) return t[k];
        if (k === 'setVisible')
          return (v: boolean) => {
            t.visible = v;
            return p;
          };
        return () => p;
      },
    });
    return p;
  };
  const scene = {
    add: { graphics: make, image: make, text: make, rectangle: make },
    textures: {
      exists: () => true,
      createCanvas: () => ({ getContext: () => null, refresh: () => {} }),
    },
    time: clock,
    cameras: { main: { scrollX: 0, scrollY: 0, shake: (ms: number) => shakes.push(ms) } },
  };
  return { scene: scene as unknown as Phaser.Scene, clock, shakes };
}

const typeOf = (w: World, id: string): number => w.content.units.findIndex((u) => u.def.id === id);

function slotIndex(w: World, unitId: number): number {
  return w.units.indexOf(unitId);
}

afterEach(() => {
  setMotionPrefs({ reduce: false, low: false });
  bossSlowMo.reset();
});

describe('P7-52 BossTracker', () => {
  it('orders bosses furthest along first, with total and own-layer fractions', () => {
    const w = newWorld();
    const t = new BossTracker();
    t.setWorld(w);
    const a = internals(w).spawn('titan', 50, [], 0);
    const b = internals(w).spawn('dreadnought', 400, [], 0);
    internals(w).spawn('spark', 600, [], 0); // not a boss
    w.tick();
    t.update(w, 16, false);
    expect(t.count).toBe(2);
    expect(t.id[t.order[0] as number]).toBe(b);
    expect(t.id[t.order[1] as number]).toBe(a);
    const sa = t.slotOf(a);
    expect(t.frac[sa]).toBeCloseTo(1);
    expect(t.stage[sa]).toBe(-1);
    // Titan total = 4000 + 4×700 + 16×200: the titan layer at half HP leaves 8000 / 10000
    const iu = internals(w).units;
    const i = slotIndex(w, a);
    (iu.hp as Float64Array)[i] = (iu.maxHp[i] as number) * 0.5;
    t.update(w, 16, false);
    expect(t.ownFrac[sa]).toBeCloseTo(0.5);
    expect(t.frac[sa]).toBeCloseTo(0.8);
    expect(t.stage[sa]).toBe(1);
    expect(t.stageChanged[sa]).toBe(1);
    t.update(w, 16, false);
    expect(t.stageChanged[sa]).toBe(0); // only on the frame it changed
    expect(t.ghost[sa * 2]).toBe(1); // the ghost holds after the hit
  });

  it('a Titan popping keeps its id as a fresh Dreadnought; dead bosses leave the tracker', () => {
    const w = newWorld();
    const t = new BossTracker();
    t.setWorld(w);
    const a = internals(w).spawn('titan', 50, [], 0);
    w.tick();
    t.update(w, 16, false);
    const i = slotIndex(w, a);
    internals(w).hit(i, damage(), 4000, -1);
    w.tick();
    t.update(w, 16, false);
    const s = t.slotOf(a);
    expect(t.type[s]).toBe(typeOf(w, 'dreadnought'));
    expect(t.fresh[s]).toBe(1);
    expect(t.total).toBe(4);
  });
});

function damage(): Parameters<ReturnType<typeof internals>['hit']>[1] {
  return {
    amount: 1,
    type: 'kinetic',
    bypassImmunity: [],
    vsBoss: 1,
    vsFlying: 1,
    ignoreFortified: true,
  };
}

describe('P7-52 boss director (BossWarning)', () => {
  it('one siren per round for many bosses; one card per type with a count; stacked bars', () => {
    const { scene, clock } = stubScene();
    const d = new BossWarning(scene);
    const w = newWorld();
    d.setWorld(w);
    w.enqueue({ type: 'startRound' });
    w.tick();
    internals(w).spawn('titan', 10, [], 0);
    internals(w).spawn('dreadnought', 20, [], 0);
    internals(w).spawn('dreadnought', 30, [], 0);
    w.tick();
    d.update(clock.now);
    const probe = d.probe;
    expect(probe.entrances()).toBe(1);
    expect(probe.entranceActive()).toBe(true);
    expect(probe.cards()).toBe(2); // Titan, Dreadnought ×2
    expect(probe.bars()).toBe(3);
    // more than 4 bosses: 4 rows
    internals(w).spawn('carrier', 40, [], 0);
    internals(w).spawn('carrier', 50, [], 0);
    w.tick();
    clock.now += 16;
    d.update(clock.now);
    expect(probe.bars()).toBe(BOSS_FX.bars.max);
    expect(probe.entrances()).toBe(1); // no second siren this round
    expect(probe.cards()).toBe(3);
    d.destroy();
  });

  it('sparks on a stage change and smoke at or below 25 %', () => {
    const { scene, clock } = stubScene();
    const d = new BossWarning(scene);
    const w = newWorld();
    d.setWorld(w);
    const a = internals(w).spawn('dreadnought', 100, [], 0);
    w.tick();
    d.update(clock.now);
    const probe = d.probe;
    expect(probe.sparkBursts()).toBe(0);
    const iu = internals(w).units;
    const i = slotIndex(w, a);
    (iu.hp as Float64Array)[i] = (iu.maxHp[i] as number) * 0.7;
    clock.now += 16;
    d.update(clock.now);
    expect(probe.sparkBursts()).toBe(1);
    expect(probe.smoke()).toBe(0);
    (iu.hp as Float64Array)[i] = (iu.maxHp[i] as number) * 0.2;
    for (let k = 0; k < 10; k++) {
      clock.now += 100;
      d.update(clock.now);
    }
    expect(probe.sparkBursts()).toBe(2); // 0.7 -> 0.2 is one change (stage 0 -> 2)
    expect(probe.smoke()).toBeGreaterThanOrEqual(4); // one puff per smokeEveryMs, 1.2 s life
    d.destroy();
  });
});

describe('P7-52 boss death (BossExplosions)', () => {
  it('every boss layer explodes; only the last boss alive is the finale (slow-mo + long shake)', () => {
    const { scene, clock, shakes } = stubScene();
    const x = new BossExplosions(scene);
    const w = newWorld();
    x.setWorld(w);
    const a = internals(w).spawn('dreadnought', 100, [], 0);
    w.tick();
    internals(w).hit(slotIndex(w, a), damage(), 700, -1); // -> 4 carriers (bosses)
    w.tick();
    expect(x.deaths).toBe(1);
    expect(x.finales).toBe(0);
    expect(bossSlowMo.scale(clock.now + 1)).toBe(1);
    x.update(clock.now + 50);
    expect(x.activeDeaths).toBe(1);
    // kill the four carriers: the last one is the finale
    const u = w.units;
    const carriers: number[] = [];
    for (let i = 0; i < u.count; i++)
      if (u.type[i] === typeOf(w, 'carrier')) carriers.push(u.id[i] as number);
    expect(carriers.length).toBe(4);
    for (const id of carriers) internals(w).hit(slotIndex(w, id), damage(), 200, -1);
    w.tick();
    expect(x.deaths).toBe(5);
    x.update(clock.now + 10);
    expect(x.finales).toBe(1);
    expect(bossSlowMo.scale(clock.now + 10)).toBe(BOSS_FX.death.slowMoScale);
    x.update(clock.now + 20);
    expect(x.shaking).toBe(true);
    const cam = (scene as unknown as { cameras: { main: { scrollX: number; scrollY: number } } })
      .cameras.main;
    expect(cam.scrollX !== 0 || cam.scrollY !== 0).toBe(true); // the scroll moves, not the HUD
    x.update(clock.now + BOSS_FX.death.totalMs + 100);
    expect(x.shaking).toBe(false);
    expect(cam.scrollX).toBe(0);
    expect(cam.scrollY).toBe(0);
    expect(shakes.length).toBe(0); // never Phaser's camera.shake (it would move the HUD)
    expect(x.activeDeaths).toBe(0);
    x.destroy();
  });

  it('Low and Reduce motion: no slow-mo and no shake', () => {
    for (const p of [
      { low: true, reduce: false },
      { low: false, reduce: true },
    ]) {
      setMotionPrefs(p);
      const { scene, clock, shakes } = stubScene();
      const x = new BossExplosions(scene);
      const w = newWorld();
      x.setWorld(w);
      const a = internals(w).spawn('carrier', 100, [], 0);
      w.tick();
      internals(w).hit(slotIndex(w, a), damage(), 200, -1);
      w.tick();
      x.update(clock.now + 10);
      expect(x.finales).toBe(1);
      expect(shakes.length).toBe(0);
      x.update(clock.now + 20);
      expect(x.shaking).toBe(false);
      expect(bossSlowMo.scale(clock.now + 10)).toBe(1);
      x.destroy();
    }
  });
});
