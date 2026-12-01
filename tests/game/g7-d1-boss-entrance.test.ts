/**
 * G7-D5 code part (G7-D1-opus): the boss entrance waits for the HUD round splash, cards are
 * translucent, and boss types beyond `card.max` show as a "+N" chip instead of vanishing.
 */
import type Phaser from 'phaser';
import { describe, expect, it } from 'vitest';
import { standardContent } from '@data/standard';
import { loadContent } from '@data/validate';
import { internals } from '@sim/testing';
import { createWorld, type World } from '@sim/world';
import { BossEntrance } from '@game/views/boss/BossEntrance';
import { BOSS_FX } from '@game/views/boss/bossFxConfig';

const content = loadContent(standardContent, { partial: true });
const E = BOSS_FX.entrance;

function stubScene() {
  const clock = { now: 1000 };
  const fills: number[] = [];
  const texts: Record<string, unknown>[] = [];
  const make = (kind: string) => (): unknown => {
    const o: Record<string, unknown> = { visible: true, width: 100, text: '' };
    if (kind === 'text') texts.push(o);
    const p: unknown = new Proxy(o, {
      get(t, k: string) {
        if (k in t && k !== 'text') return t[k];
        if (k === 'setVisible') return (v: boolean) => ((t.visible = v), p);
        if (k === 'setText') return (s: string) => ((t.text = s), p);
        if (k === 'fillStyle') return (_c: number, a: number) => (fills.push(a), p);
        return () => p;
      },
    });
    return p;
  };
  const scene = {
    add: { graphics: make('g'), image: make('i'), text: make('text'), rectangle: make('r') },
    textures: { exists: () => true },
    time: clock,
    cameras: { main: { scrollX: 0, scrollY: 0 } },
  };
  return { scene: scene as unknown as Phaser.Scene, clock, fills, texts };
}

const newWorld = (): World =>
  createWorld({ content, mapId: 'dustfall-mine', difficultyId: 'medium' }, 3);

describe('G7-D5 boss entrance wiring', () => {
  it('a boss at the round start waits afterSplashDelayMs, then the banner shows', () => {
    const { scene, clock } = stubScene();
    const e = new BossEntrance(scene);
    const w = newWorld();
    e.setWorld(w);
    w.enqueue({ type: 'startRound' });
    w.tick();
    internals(w).spawn('titan', 10, [], 0);
    w.tick();
    const banner = (e as unknown as { banner: { visible: boolean } }).banner;
    expect(e.entrances).toBe(1);
    expect(e.waiting(clock.now)).toBe(true);
    e.update(clock.now + E.afterSplashDelayMs - 50, false, false);
    expect(banner.visible).toBe(false); // the splash owns the top of the screen
    e.update(clock.now + E.afterSplashDelayMs + 50, false, false);
    expect(e.waiting(clock.now + E.afterSplashDelayMs + 50)).toBe(false);
    expect(banner.visible).toBe(true);
    e.destroy();
  });

  it('a boss arriving well after the round start shows at once', () => {
    const { scene, clock } = stubScene();
    const e = new BossEntrance(scene);
    const w = newWorld();
    e.setWorld(w);
    w.enqueue({ type: 'startRound' });
    w.tick();
    clock.now += E.splashWindowMs + 500;
    internals(w).spawn('titan', 10, [], 0);
    w.tick();
    expect(e.waiting(clock.now)).toBe(false);
    e.update(clock.now + 100, false, false);
    expect((e as unknown as { banner: { visible: boolean } }).banner.visible).toBe(true);
    e.destroy();
  });

  it('more boss types than cards: "+N", translucent cards', () => {
    const { scene, clock, fills, texts } = stubScene();
    const e = new BossEntrance(scene);
    const w = newWorld();
    e.setWorld(w);
    clock.now = 50_000; // not a round start: no hold
    const types = ['carrier', 'dreadnought', 'titan', 'hive-queen'];
    for (const t of types) internals(w).spawn(t, 10, [], 0);
    w.tick();
    expect(e.cardsShown).toBe(E.card.max);
    expect(e.moreTypes).toBe(types.length - E.card.max);
    e.update(clock.now + E.card.slideMs + 10, false, false);
    expect(texts.some((t) => t.text === `+${types.length - E.card.max}` && t.visible)).toBe(true);
    expect(fills).toContain(E.card.fillAlpha);
    expect(fills).not.toContain(0.96);
    e.destroy();
  });
});
