import type Phaser from 'phaser';
import { describe, expect, it } from 'vitest';
import { standardContent } from '@data/standard';
import { createWorld, type World } from '@sim/world';
import { MOD_CAMO, MOD_FORTIFIED } from '@sim/masks';
import { buildMatchContent } from '@game/matchContent';
import { Effects } from '@game/views/Effects';
import { COMBAT_FX } from '@game/views/effectsConfig';
import {
  damageTypeOf,
  driftFactor,
  emitCount,
  hexToInt,
  particleAlpha,
  popScale,
  recoilOffset,
} from '@game/views/effectsMath';
import { FX_SHEET_KEY } from '@game/views/fxTextures';

const content = buildMatchContent(standardContent, { finalRound: 'authored' });
const newWorld = (): World =>
  createWorld({ content, mapId: 'dustfall-mine', difficultyId: 'medium' }, 1);

interface Img {
  key: string;
  frame: string;
  x: number;
  y: number;
  w: number;
  h: number;
  tint: number;
  alpha: number;
  visible: boolean;
}

/** Phaser stand-in with a canvas sheet that accepts frames, recording every Image. */
function fakeScene() {
  const imgs: Img[] = [];
  const cam = { scrollX: 0, scrollY: 0 };
  const made = new Set<string>();
  const image = (x: number, y: number, key: string, frame = ''): unknown => {
    const im: Img = { key, frame, x, y, w: 0, h: 0, tint: 0xffffff, alpha: 1, visible: true };
    imgs.push(im);
    const o: Record<string, unknown> = {};
    for (const k of ['setDepth', 'setTexture', 'setRotation', 'destroy']) o[k] = () => o;
    o.setVisible = (v: boolean) => ((im.visible = v), o);
    o.setPosition = (px: number, py: number) => ((im.x = px), (im.y = py), o);
    o.setTint = (t: number) => ((im.tint = t), o);
    o.setAlpha = (a: number) => ((im.alpha = a), o);
    o.setFrame = (f: string) => ((im.frame = f), o);
    o.setDisplaySize = (w: number, h: number) => ((im.w = w), (im.h = h), o);
    Object.defineProperty(o, 'visible', { get: () => im.visible });
    return o;
  };
  const noopCtx = new Proxy(
    {},
    { get: () => () => new Proxy({}, { get: () => () => undefined }), set: () => true },
  );
  const gfx: Record<string, unknown> = {};
  for (const k of ['setDepth', 'destroy', 'clear', 'fillStyle', 'fillCircle']) gfx[k] = () => gfx;
  const scene = {
    add: { image, graphics: () => gfx, text: () => ({ destroy() {} }) },
    textures: {
      exists: (k: string) => made.has(k),
      createCanvas: (k: string) => {
        made.add(k);
        return { getContext: () => noopCtx, add() {}, refresh() {} };
      },
    },
    cameras: { main: cam },
  };
  const sheet = (): Img[] => imgs.filter((i) => i.key === FX_SHEET_KEY);
  const live = (): Img[] => sheet().filter((i) => i.visible);
  return { scene: scene as unknown as Phaser.Scene, imgs, sheet, live };
}

const refWorld = newWorld();
const firstUnit = refWorld.content.units[0]!.def;

function place(w: World, type = 'pulse-turret'): number {
  w.enqueue({ type: 'placeTower', towerType: type, x: 300, y: 265 });
  w.tick();
  return w.towerList().at(-1)!.state.id;
}

function setup(reduced = false) {
  const w = newWorld();
  const f = fakeScene();
  const fx = new Effects(f.scene, reduced);
  fx.setWorld(w);
  fx.update(1000);
  return { w, fx, ...f };
}

const pop = (w: World, o: { unitId?: number; unitType?: string; towerId: number }): void => {
  const e = w.events.push('layerPopped');
  e.unitId = o.unitId ?? 5;
  e.unitType = o.unitType ?? firstUnit.id;
  e.towerId = o.towerId;
  e.x = 500;
  e.y = 400;
  e.cash = 1;
  e.childType = '';
  w.events.flush();
};

/** First tower type in the content whose first damaging behavior has the given damage type. */
function towerWith(type: string): string {
  for (const t of refWorld.content.towers.values()) {
    if (damageTypeOf(t.def.base.behaviors) === type) return t.def.id;
  }
  throw new Error(`no tower deals ${type}`);
}

describe('pure helpers', () => {
  it('finds a damage type through projectile or direct damage', () => {
    expect(damageTypeOf([{ kind: 'aura' }])).toBeNull();
    expect(
      damageTypeOf([
        { kind: 'aura' },
        { kind: 'projectile', projectile: { damage: { type: 'cryo' } } },
      ]),
    ).toBe('cryo');
    expect(damageTypeOf([{ kind: 'chain', damage: { type: 'energy' } }])).toBe('energy');
  });
  it('parses hex colours', () => {
    expect(hexToInt('#ff8800')).toBe(0xff8800);
    expect(hexToInt('nope')).toBe(0xffffff);
  });
  it('drift integrates decaying velocity and is linear without drag', () => {
    expect(driftFactor(2, 0)).toBe(2);
    expect(driftFactor(1, 4)).toBeLessThan(1);
    expect(driftFactor(1, 4)).toBeCloseTo((1 - Math.exp(-4)) / 4, 9);
  });
  it('pop scale overshoots then settles; alpha fades to 0', () => {
    expect(popScale(0)).toBe(0);
    expect(popScale(1)).toBe(1);
    let max = 0;
    for (let t = 0; t <= 1; t += 0.01) max = Math.max(max, popScale(t));
    expect(max).toBeGreaterThan(1.05);
    expect(particleAlpha(0.1, 0.8)).toBe(0.8);
    expect(particleAlpha(1, 0.8)).toBeCloseTo(0, 9);
  });
  it('recoil kicks back along the aim and is exactly 0 outside its window', () => {
    const out = { x: 0, y: 0 };
    recoilOffset(0, 100, 5, 1, 0, out);
    expect(out.x).toBeCloseTo(-5, 9);
    expect(out.y).toBeCloseTo(0, 9);
    recoilOffset(50, 100, 5, 1, 0, out);
    expect(Math.abs(out.x)).toBeLessThan(5);
    recoilOffset(100, 100, 5, 1, 0, out);
    expect(out).toEqual({ x: 0, y: 0 });
    recoilOffset(-1, 100, 5, 1, 0, out);
    expect(out).toEqual({ x: 0, y: 0 });
  });
  it('Low emits min(count, low), never negative', () => {
    expect(emitCount(5, 2, true)).toBe(2);
    expect(emitCount(5, 2, false)).toBe(5);
    expect(emitCount(1, 3, true)).toBe(1);
    expect(emitCount(4, 0, true)).toBe(0);
  });
});

describe('hit sparks by damage type', () => {
  for (const type of ['kinetic', 'blast', 'cryo', 'energy'] as const) {
    it(`${type}: spawns its configured frames and colours at the pop`, () => {
      const { w, fx, live } = setup();
      const id = place(w, towerWith(type));
      fx.setWorld(w); // pick up the tower
      fx.update(1000);
      pop(w, { towerId: id, unitType: '__unknown__' }); // unknown unit: no puff, sparks only
      const specs = COMBAT_FX.hit[type];
      const want = specs.reduce((n, s) => n + s.count, 0);
      const got = live();
      expect(got.length).toBe(want);
      expect(new Set(got.map((g) => g.frame))).toEqual(new Set(specs.map((s) => s.frame)));
      expect(new Set(got.map((g) => g.tint))).toEqual(new Set(specs.map((s) => s.color)));
      fx.destroy();
    });
  }

  it('Low keeps essentials only (one spark, nothing else)', () => {
    const { w, fx, live } = setup(true);
    const id = place(w, towerWith('blast'));
    fx.setWorld(w);
    fx.update(1000);
    pop(w, { towerId: id, unitType: '__unknown__' });
    const specs = COMBAT_FX.hit.blast;
    const want = specs.reduce((n, s) => n + Math.min(s.count, s.low), 0);
    expect(live().length).toBe(want);
    expect(want).toBeLessThan(specs.reduce((n, s) => n + s.count, 0));
    fx.destroy();
  });

  it('sparks fly out and are gone after their life', () => {
    const { w, fx, live } = setup();
    const id = place(w, towerWith('kinetic'));
    fx.setWorld(w);
    fx.update(1000);
    pop(w, { towerId: id, unitType: '__unknown__' });
    fx.update(1060);
    const moved = live().some((g) => g.x !== 500 || g.y !== 400);
    expect(moved).toBe(true);
    fx.update(1000 + 2000);
    expect(live()).toEqual([]);
    fx.destroy();
  });
});

describe('layer-pop puff', () => {
  it('is tinted by the popped unit colour, and skipped in Low', () => {
    const def = firstUnit;
    const a = setup();
    pop(a.w, { towerId: -1, unitType: def.id });
    const puff = a.live().find((g) => g.frame === 'puff')!;
    expect(puff.tint).toBe(hexToInt(def.layerColor));
    a.fx.destroy();
    const b = setup(true);
    pop(b.w, { towerId: -1, unitType: def.id });
    expect(b.live()).toEqual([]);
    b.fx.destroy();
  });
});

describe('muzzle streak and recoil', () => {
  const fire = (w: World, towerId: number): void => {
    const e = w.events.push('projectileFired');
    e.towerId = towerId;
    e.x = 100;
    e.y = 200;
    e.dirX = 1;
    e.dirY = 0;
    w.events.flush();
  };

  it('streaks ahead of the muzzle in the damage-type tint and kicks the tower back', () => {
    const { w, fx, live } = setup();
    const id = place(w, towerWith('energy'));
    fx.setWorld(w);
    fx.update(1000);
    fire(w, id);
    const streak = live().find((g) => g.frame === 'streak')!;
    expect(streak.tint).toBe(COMBAT_FX.muzzleTint.energy);
    expect(streak.x).toBeGreaterThan(100);
    fx.update(1020);
    expect(fx.recoilFor(id, 1020).x).toBeLessThan(0);
    expect(fx.recoilFor(id, 1000 + COMBAT_FX.recoil.ms + 1)).toEqual({ x: 0, y: 0 });
    expect(fx.recoilFor(9999, 1020)).toEqual({ x: 0, y: 0 });
    fx.destroy();
  });

  it('Low: no streak and no recoil', () => {
    const { w, fx, live } = setup(true);
    const id = place(w);
    fx.setWorld(w);
    fx.update(1000);
    fire(w, id);
    expect(live()).toEqual([]);
    expect(fx.recoilFor(id, 1010)).toEqual({ x: 0, y: 0 });
    fx.destroy();
  });
});

describe('upgrade flash, tier pips, sell poof, placement dust', () => {
  const upgrade = (w: World, id: number, path: 0 | 1, tier: number): void => {
    const e = w.events.push('towerUpgraded');
    e.towerId = id;
    e.towerType = 'pulse-turret';
    e.path = path;
    e.tier = tier;
    e.cost = 100;
    w.events.flush();
  };

  it('flashes and rings at the tower, then pops one pip per tier in the path colour', () => {
    const { w, fx, live } = setup();
    const id = place(w);
    fx.setWorld(w);
    fx.update(1000);
    upgrade(w, id, 1, 3);
    const tint = COMBAT_FX.upgrade.pipColors[1];
    expect(live().filter((g) => g.frame === 'ring').length).toBe(1);
    expect(
      live().filter((g) => g.frame === 'dot' && g.tint === tint).length,
    ).toBeGreaterThanOrEqual(1);
    // pips start staggered: all three visible once the last has begun
    fx.update(1000 + COMBAT_FX.upgrade.pipStaggerMs * 2 + 100);
    const pips = live().filter((g) => g.frame === 'dot' && g.y < 265);
    expect(pips.length).toBe(3);
    // pips pop with an overshoot: bigger than the end size at some point
    let max = 0;
    for (let t = 0; t < 700; t += 20) {
      fx.update(1000 + t);
      for (const g of live()) if (g.y < 265) max = Math.max(max, g.w);
    }
    expect(max).toBeGreaterThan(COMBAT_FX.upgrade.pip.size1);
    fx.destroy();
  });

  it('Low keeps the flash and ring but drops the pips', () => {
    const { w, fx, live } = setup(true);
    const id = place(w);
    fx.setWorld(w);
    fx.update(1000);
    upgrade(w, id, 0, 2);
    expect(live().length).toBe(2);
    fx.update(1000 + 400);
    expect(live().filter((g) => g.y < 265)).toEqual([]);
    fx.destroy();
  });

  it('sell poof plays where the tower stood, even though it is already gone', () => {
    const { w, fx, live } = setup();
    const id = place(w);
    const { x, y } = w.getTower(id)!.state;
    fx.setWorld(w);
    fx.update(1000);
    w.enqueue({ type: 'sellTower', towerId: id });
    w.tick();
    expect(w.getTower(id)).toBeUndefined();
    const puffs = live().filter((g) => g.frame === 'puff');
    expect(puffs.length).toBe(COMBAT_FX.sellPoof.count);
    expect(puffs.every((p) => p.x === x && p.y === y)).toBe(true);
    fx.destroy();
  });

  it('placement dust appears at the tower feet on towerPlaced (not in Low)', () => {
    const a = setup();
    const id = place(a.w);
    const { x, y } = a.w.getTower(id)!.state;
    const dust = a.live();
    expect(dust.length).toBeGreaterThan(0);
    expect(dust.every((d) => d.x === x && d.y > y)).toBe(true);
    a.fx.destroy();
    const b = setup(true);
    place(b.w);
    expect(b.live()).toEqual([]);
    b.fx.destroy();
  });
});

describe('fortified clank and camo shimmer', () => {
  const spawn = (w: World, unitId: number, modifiers: number): void => {
    const e = w.events.push('unitSpawned');
    e.unitId = unitId;
    e.unitType = '__unknown__';
    e.lane = 'ground-0';
    e.modifiers = modifiers;
    e.parentId = -1;
    e.x = 0;
    e.y = 0;
    w.events.flush();
  };

  it('clanks once when a fortified layer breaks, not on later pops of that id', () => {
    const { w, fx, live } = setup();
    spawn(w, 5, MOD_FORTIFIED);
    pop(w, { unitId: 5, towerId: -1, unitType: '__unknown__' });
    const first = live().length;
    expect(first).toBe(COMBAT_FX.clank.reduce((n, s) => n + s.count, 0));
    pop(w, { unitId: 5, towerId: -1, unitType: '__unknown__' });
    expect(live().length).toBe(first);
    fx.destroy();
  });

  it('plain units do not clank; Low clanks lightly', () => {
    const a = setup();
    spawn(a.w, 6, 0);
    pop(a.w, { unitId: 6, towerId: -1, unitType: '__unknown__' });
    expect(a.live()).toEqual([]);
    a.fx.destroy();
    const b = setup(true);
    spawn(b.w, 5, MOD_FORTIFIED);
    pop(b.w, { unitId: 5, towerId: -1, unitType: '__unknown__' });
    expect(b.live().length).toBe(COMBAT_FX.clank.reduce((n, s) => n + Math.min(s.count, s.low), 0));
    b.fx.destroy();
  });

  it('camo layers shimmer when popped (revealed and hit); not in Low', () => {
    const a = setup();
    spawn(a.w, 8, MOD_CAMO);
    pop(a.w, { unitId: 8, towerId: -1, unitType: '__unknown__' });
    expect(a.live().length).toBe(COMBAT_FX.camoShimmer.count);
    a.fx.destroy();
    const b = setup(true);
    spawn(b.w, 8, MOD_CAMO);
    pop(b.w, { unitId: 8, towerId: -1, unitType: '__unknown__' });
    expect(b.live()).toEqual([]);
    b.fx.destroy();
  });
});

describe('pooling and caps', () => {
  it('a mass pop is capped per frame and never grows the object pool', () => {
    const { w, fx, imgs, live } = setup();
    const id = place(w, towerWith('kinetic'));
    fx.setWorld(w);
    fx.update(1000);
    for (let i = 0; i < 400; i++) pop(w, { towerId: id });
    const n = imgs.length;
    expect(live().length).toBeLessThanOrEqual(COMBAT_FX.budget.high);
    // a new frame refills the budget, but the pool only ever holds `pool.high` images
    for (let f = 1; f <= 20; f++) {
      fx.update(1000 + f * 16);
      for (let i = 0; i < 400; i++) pop(w, { towerId: id });
    }
    expect(imgs.length).toBe(n);
    expect(live().length).toBeLessThanOrEqual(COMBAT_FX.pool.high);
    fx.destroy();
  });

  it('Low uses the small pool and budget, switching live', () => {
    const { w, fx, live } = setup();
    const id = place(w, towerWith('kinetic'));
    fx.setWorld(w);
    fx.update(1000);
    for (let i = 0; i < 100; i++) pop(w, { towerId: id });
    fx.setReducedEffects(true);
    expect(live().length).toBeLessThanOrEqual(COMBAT_FX.pool.low);
    fx.update(1016);
    for (let i = 0; i < 100; i++) pop(w, { towerId: id });
    expect(fx.activeParticles).toBeLessThanOrEqual(COMBAT_FX.pool.low);
    expect(COMBAT_FX.pool.low).toBeLessThan(COMBAT_FX.pool.high);
    fx.destroy();
  });
});
