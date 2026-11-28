import type Phaser from 'phaser';
import { describe, expect, it } from 'vitest';
import { standardContent } from '@data/standard';
import { createWorld, type World } from '@sim/world';
import { buildMatchContent } from '@game/matchContent';
import { FEEL } from '@game/config';
import { Effects } from '@game/views/Effects';
import { JUICE } from '@game/views/effectsConfig';
import { DOT_KEY } from '@game/views/fxTextures';

const content = buildMatchContent(standardContent, { finalRound: 'authored' });
const newWorld = (): World =>
  createWorld({ content, mapId: 'dustfall-mine', difficultyId: 'medium' }, 1);

interface FakeText {
  text: string;
  x: number;
  y: number;
  visible: boolean;
  alpha: number;
}

interface FakeImage {
  key: string;
  x: number;
  y: number;
  visible: boolean;
  tint: number;
}

/** Phaser stand-in: records muzzle circles / dot images, floating texts and camera scroll. */
function fakeScene() {
  const circles: [number, number][] = [];
  const images: FakeImage[] = [];
  const texts: FakeText[] = [];
  const cam = { scrollX: 0, scrollY: 0 };
  const chain = (_x?: unknown, _y?: unknown, key?: unknown): unknown => {
    const im: FakeImage = { key: String(key), x: 0, y: 0, visible: true, tint: 0xffffff };
    images.push(im);
    const o: Record<string, unknown> = {};
    for (const k of [
      'setDepth',
      'setTexture',
      'setRotation',
      'setDisplaySize',
      'setAlpha',
      'destroy',
    ])
      o[k] = () => o;
    o.setVisible = (v: boolean) => ((im.visible = v), o);
    o.setPosition = (x: number, y: number) => ((im.x = x), (im.y = y), o);
    o.setTint = (t: number) => ((im.tint = t), o);
    Object.defineProperty(o, 'visible', { get: () => im.visible });
    return o;
  };
  const makeGfx = (): Record<string, (...a: unknown[]) => unknown> => {
    const gfx: Record<string, (...a: unknown[]) => unknown> = {
      setDepth: () => gfx,
      destroy: () => gfx,
      clear: () => {
        circles.length = 0;
        return gfx;
      },
      fillStyle: () => gfx,
      fillCircle: (x: unknown, y: unknown) => {
        circles.push([x as number, y as number]);
        return gfx;
      },
    };
    return gfx;
  };
  const makeText = (): unknown => {
    const t: FakeText = { text: '', x: 0, y: 0, visible: false, alpha: 1 };
    texts.push(t);
    const api = {
      get visible() {
        return t.visible;
      },
      setOrigin: () => api,
      setDepth: () => api,
      setVisible: (v: boolean) => {
        t.visible = v;
        return api;
      },
      setText: (s: string) => {
        t.text = s;
        return api;
      },
      setPosition: (x: number, y: number) => {
        t.x = x;
        t.y = y;
        return api;
      },
      setY: (y: number) => {
        t.y = y;
        return api;
      },
      setAlpha: (a: number) => {
        t.alpha = a;
        return api;
      },
      destroy: () => api,
    };
    return api;
  };
  const scene = {
    add: { image: chain, graphics: makeGfx, text: makeText },
    textures: {
      exists: () => false,
      createCanvas: () => ({
        getContext: () => ({ beginPath() {}, arc() {}, fill() {}, fillStyle: '' }),
        refresh() {},
      }),
    },
    cameras: { main: cam },
  };
  return { scene: scene as unknown as Phaser.Scene, circles, images, texts, cam };
}

function place(w: World): number {
  w.enqueue({ type: 'placeTower', towerType: 'pulse-turret', x: 300, y: 265 });
  w.tick();
  return w.towerList().at(-1)!.state.id;
}

describe('muzzle flash', () => {
  it('draws a flash in front of the muzzle on projectileFired, then clears it', () => {
    const w = newWorld();
    const { scene, images } = fakeScene();
    // P4-02: pooled dot images (glow + core) instead of Graphics circles.
    const dots = (): FakeImage[] => images.filter((im) => im.key === DOT_KEY && im.visible);
    const fx = new Effects(scene, false);
    fx.setWorld(w);
    fx.update(1000);
    const e = w.events.push('projectileFired');
    e.towerId = 0;
    e.x = 100;
    e.y = 200;
    e.dirX = 1;
    e.dirY = 0;
    w.events.flush();
    fx.update(1000 + JUICE.muzzleMs / 2);
    expect(dots().map((d) => d.tint)).toEqual([JUICE.muzzleColor, JUICE.muzzleCoreColor]);
    expect([dots()[0]!.x, dots()[0]!.y]).toEqual([100 + JUICE.muzzleForwardPx, 200]);
    fx.update(1000 + JUICE.muzzleMs * 3);
    expect(dots()).toEqual([]);
    fx.destroy();
  });
});

describe('floating +$N', () => {
  it('shows at the earning tower for an economy cash event, rises and expires', () => {
    const w = newWorld();
    const id = place(w);
    const tower = w.getTower(id)!.state;
    const { scene, texts } = fakeScene();
    const fx = new Effects(scene, false);
    fx.setWorld(w);
    fx.update(2000);
    const e = w.events.push('towerCash');
    e.towerId = id;
    e.x = tower.x;
    e.y = tower.y;
    e.amount = 120;
    w.events.flush();
    const t = texts.find((x) => x.visible)!;
    expect(t.text).toBe('+$120');
    expect(t.x).toBe(tower.x);
    const startY = t.y;
    fx.update(2000 + JUICE.floatMs / 2);
    expect(t.y).toBeLessThan(startY);
    fx.update(2000 + JUICE.floatMs * 2);
    expect(t.visible).toBe(false);
    fx.destroy();
  });

  it('ignores aggregated pop cash, spending, and unknown towers', () => {
    const w = newWorld();
    const { scene, texts } = fakeScene();
    const fx = new Effects(scene, false);
    fx.setWorld(w);
    const push = (
      delta: number,
      reason: 'pop' | 'economy' | 'towerBought',
      towerId: number,
    ): void => {
      const e = w.events.push('cashChanged');
      e.cash = 0;
      e.delta = delta;
      e.reason = reason;
      e.towerId = towerId;
    };
    push(30, 'pop', -1);
    push(-100, 'towerBought', 0);
    push(50, 'economy', 999);
    w.events.flush();
    expect(texts.filter((x) => x.visible)).toEqual([]);
    fx.destroy();
  });

  it('floats the summed cash where a boss dies, plus a shake', () => {
    const w = newWorld();
    const { scene, texts, cam } = fakeScene();
    const fx = new Effects(scene, false);
    fx.setWorld(w);
    fx.update(5000);
    const dmg = w.events.push('bossDamaged');
    dmg.unitId = 77;
    dmg.hp = 10;
    dmg.maxHp = 100;
    for (const cash of [30, 45]) {
      const p = w.events.push('layerPopped');
      p.unitId = 77;
      p.unitType = 'x';
      p.towerId = 0;
      p.x = 640;
      p.y = 300;
      p.cash = cash;
      p.childType = '';
    }
    const r = w.events.push('unitRemoved');
    r.unitId = 77;
    r.reason = 'destroyed';
    w.events.flush();
    const t = texts.find((x) => x.visible)!;
    expect(t.text).toBe('+$75');
    expect([t.x]).toEqual([640]);
    fx.update(5000 + 20);
    expect(Math.hypot(cam.scrollX, cam.scrollY)).toBeGreaterThan(0);
    fx.destroy();
  });
});

describe('boss shake only moves the play-area camera', () => {
  const hit = (w: World): void => {
    const e = w.events.push('bossDamaged');
    e.unitId = 1;
    e.hp = 5;
    e.maxHp = 10;
    w.events.flush();
  };

  it('scrolls the main camera, then returns it to exactly 0', () => {
    const w = newWorld();
    const { scene, cam } = fakeScene();
    const fx = new Effects(scene, false);
    fx.setWorld(w);
    fx.update(1000);
    hit(w);
    fx.update(1030);
    expect(Math.hypot(cam.scrollX, cam.scrollY)).toBeGreaterThan(0);
    fx.update(1000 + JUICE.shakeMs + 10);
    expect(cam.scrollX).toBe(0);
    expect(cam.scrollY).toBe(0);
    fx.destroy();
  });

  it('is rate limited, and off in Graphics Low (also when switched live)', () => {
    const w = newWorld();
    const { scene, cam } = fakeScene();
    const fx = new Effects(scene, true);
    fx.setWorld(w);
    fx.update(1000);
    hit(w);
    fx.update(1030);
    expect(cam.scrollX).toBe(0);
    fx.setReducedEffects(false);
    fx.update(1200);
    hit(w);
    fx.update(1230);
    expect(Math.hypot(cam.scrollX, cam.scrollY)).toBeGreaterThan(0);
    fx.setReducedEffects(true); // cancels an in-flight shake and resets the camera
    expect(cam.scrollX).toBe(0);
    expect(cam.scrollY).toBe(0);
    fx.destroy();
  });
});

describe('Graphics Low pop pool', () => {
  it('divides the pool by the configured divisor', () => {
    const { scene } = fakeScene();
    const full = new Effects(scene, false);
    const low = new Effects(scene, true);
    const cap = (fx: Effects): number => (fx as unknown as { cap: number }).cap;
    expect(cap(full)).toBe(FEEL.popPool);
    expect(cap(low)).toBe(Math.max(JUICE.reducedPopMin, Math.floor(FEEL.popPool / 4)));
    expect(cap(low)).toBeLessThan(cap(full));
    full.setReducedEffects(true);
    expect(cap(full)).toBe(cap(low));
    full.destroy();
    low.destroy();
  });
});
