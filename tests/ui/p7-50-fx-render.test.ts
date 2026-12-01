/**
 * P7-50 FX renderers on a stub scene: pure curves, the pooled particles (no growth, budgets,
 * Low counts), CombatFx wiring (muzzles and impacts from the spec, purchase juice, the T5 moment
 * once per tower, Low / Reduce motion paths), trails and unit hit flashes.
 */
import type Phaser from 'phaser';
import { afterEach, describe, expect, it } from 'vitest';
import { standardContent } from '@data/standard';
import { createWorld, type World } from '@sim/world';
import { internals } from '@sim/testing';
import { buildMatchContent } from '@game/matchContent';
import { setMotionPrefs, motionPrefs } from '@game/ui/transitions';
import { CombatFx } from '@game/render/fx/CombatFx';
import { FxParticles } from '@game/render/fx/FxParticles';
import { FX7_SHEET_KEY, fxTexture } from '@game/render/fx/fxSheet';
import { FX_TUNING, IMPACT_RECIPES, JUICE7 } from '@game/render/fx/fxTuning';
import {
  bannerAlpha,
  bannerScale,
  curveAlpha,
  darken,
  dropScale,
  lighten,
  recipeCount,
  recipeTint,
  ribbonTaper,
  shrinkScale,
  travel,
} from '@game/render/fx/fxCurves';
import { TOWER_FX } from '@game/render/fx/towerFx';
import { resolveTowerFx } from '@game/render/fx/resolveFx';

const content = buildMatchContent(standardContent, { finalRound: 'authored' });
const newWorld = (): World => {
  const w = createWorld({ content, mapId: 'dustfall-mine', difficultyId: 'medium' }, 1);
  internals(w).state.cash = 1e7;
  return w;
};

interface Obj {
  key: string;
  frame: string;
  x: number;
  y: number;
  w: number;
  h: number;
  alpha: number;
  tint: number;
  visible: boolean;
  text?: string;
}

/** A Phaser stand-in: every display object records its state; any other method chains. */
function stubScene() {
  const objs: Obj[] = [];
  const made = new Set<string>(['tower-pulse', 'tower-pulse-head', 'unit-spark']);
  const mk = (key: string, frame = ''): unknown => {
    const o: Obj = { key, frame, x: 0, y: 0, w: 0, h: 0, alpha: 1, tint: 0xffffff, visible: true };
    objs.push(o);
    const api: Record<string | symbol, unknown> = {};
    const proxy: unknown = new Proxy(api, {
      get(_t, p) {
        if (p === 'visible') return o.visible;
        if (p === 'texture') return { key: o.key };
        if (p === 'frame') return { name: o.frame };
        if (p === 'x') return o.x;
        if (p === 'y') return o.y;
        if (p === 'alpha') return o.alpha;
        if (p === 'setVisible') return (v: boolean) => ((o.visible = v), proxy);
        if (p === 'setPosition') return (x: number, y: number) => ((o.x = x), (o.y = y), proxy);
        if (p === 'setDisplaySize') return (w: number, h: number) => ((o.w = w), (o.h = h), proxy);
        if (p === 'setAlpha') return (a: number) => ((o.alpha = a), proxy);
        if (p === 'setTint') return (t: number) => ((o.tint = t), proxy);
        if (p === 'setTexture')
          return (k: string, f?: string) => ((o.key = k), (o.frame = f ?? ''), proxy);
        if (p === 'setFrame') return (f: string) => ((o.frame = f), proxy);
        if (p === 'setText') return (t: string) => ((o.text = t), proxy);
        return () => proxy;
      },
    });
    return proxy;
  };
  const ctx = new Proxy(
    {},
    { get: () => () => new Proxy({}, { get: () => () => undefined }), set: () => true },
  );
  const scene = {
    add: {
      image: (_x: number, _y: number, key: string, frame?: string) => mk(key, frame),
      rectangle: () => mk('__rect'),
      text: () => mk('__text'),
      graphics: () => mk('__gfx'),
    },
    textures: {
      exists: (k: string) => made.has(k) || k.startsWith('unit-') || k.startsWith('tower-'),
      createCanvas: (k: string) => {
        made.add(k);
        return { getContext: () => ctx, add() {}, refresh() {} };
      },
    },
    time: { now: 0 },
    cameras: { main: { scrollX: 0, scrollY: 0 } },
  };
  const sheet = (): Obj[] => objs.filter((o) => o.key === FX7_SHEET_KEY);
  const live = (): Obj[] => sheet().filter((o) => o.visible);
  return { scene: scene as unknown as Phaser.Scene, objs, sheet, live };
}

/** Place a tower at the first valid spot scanning from (x, y); returns its id. */
function place(w: World, type = 'pulse-turret', x = 300, y = 265): number {
  const n = w.towerList().length;
  for (let k = 0; k < 400; k++) {
    w.enqueue({
      type: 'placeTower',
      towerType: type,
      x: x + (k % 20) * 37,
      y: y + Math.floor(k / 20) * 29,
    });
    w.tick();
    if (w.towerList().length > n) return w.towerList().at(-1)!.state.id;
  }
  throw new Error(`no spot for ${type}`);
}

afterEach(() => setMotionPrefs({ reduce: false }));

describe('P7-50 curves (pure)', () => {
  it('drop-in starts at scale0, settles to exactly 1, never dips below 1', () => {
    expect(dropScale(0, 1.25, 0.06)).toBe(1.25);
    expect(dropScale(1, 1.25, 0.06)).toBe(1);
    let max = 0;
    for (let t = 0; t <= 1; t += 0.01) {
      const s = dropScale(t, 1.25, 0.06);
      expect(s).toBeGreaterThanOrEqual(1 - 1e-9);
      if (t > 0.4) max = Math.max(max, s);
    }
    expect(max).toBeGreaterThan(1.03); // the settle bounce
  });

  it('shrink, banner, taper, colour helpers', () => {
    expect(shrinkScale(0)).toBe(1);
    expect(shrinkScale(1)).toBe(0);
    expect(bannerAlpha(-1, 100, 500, 200)).toBe(0);
    expect(bannerAlpha(50, 100, 500, 200)).toBeCloseTo(0.5);
    expect(bannerAlpha(300, 100, 500, 200)).toBe(1);
    expect(bannerAlpha(900, 100, 500, 200)).toBe(0);
    expect(bannerScale(0, 100)).toBeCloseTo(1.35);
    expect(bannerScale(100, 100)).toBe(1);
    expect(ribbonTaper(0)).toBe(1);
    expect(ribbonTaper(1)).toBeLessThan(0.1);
    expect(ribbonTaper(0.5)).toBeLessThan(ribbonTaper(0.2));
    expect(lighten(0x000000, 1)).toBe(0xffffff);
    expect(lighten(0x204060, 0)).toBe(0x204060);
    expect(darken(0xffffff, 0)).toBe(0);
    expect(recipeTint('spec', 0x123456)).toBe(0x123456);
    expect(recipeTint(0xabcdef, 0x123456)).toBe(0xabcdef);
    expect(recipeTint('light', 0x000000)).toBe(lighten(0, 0.5));
    expect(curveAlpha('flash', 1)).toBe(0);
    expect(travel(100, 1, 0, 0)).toBe(100);
    expect(travel(0, 1, 0, 200)).toBe(100);
    expect(recipeCount(6, 1, true)).toBe(1);
    expect(recipeCount(6, 9, true)).toBe(6);
    expect(recipeCount(6, 0, false)).toBe(6);
  });
});

describe('P7-50 FxParticles', () => {
  it('creates every slot up front and never grows; recycles the oldest when full', () => {
    const { scene, sheet } = stubScene();
    const p = new FxParticles(scene, false);
    const n = sheet().length;
    expect(n).toBe(FX_TUNING.particles.glow.high + FX_TUNING.particles.debris.high);
    for (let k = 0; k < 200; k++) {
      p.begin(k * 16);
      for (const r of IMPACT_RECIPES.splash) p.burst(r, 100, 100, 0, 0xff0000, 1, true);
      p.update(k * 16);
    }
    expect(sheet().length).toBe(n);
    expect(p.live).toBeLessThanOrEqual(
      FX_TUNING.particles.glow.high + FX_TUNING.particles.debris.high,
    );
    p.destroy();
  });

  it('respects the per-frame budget unless forced, and expires particles', () => {
    const { scene, live } = stubScene();
    const p = new FxParticles(scene, false);
    p.begin(0);
    const spark = IMPACT_RECIPES.spark[2]!;
    let made = 0;
    for (let k = 0; k < 100; k++) made += p.burst(spark, 50, 50, 0, 0xffffff, 1, false);
    expect(made).toBe(FX_TUNING.particles.budget.high);
    expect(p.burst(spark, 50, 50, 0, 0xffffff, 1, true)).toBe(spark.count);
    p.update(10);
    expect(live().length).toBeGreaterThan(0);
    p.update(10_000);
    expect(live()).toHaveLength(0);
    expect(p.live).toBe(0);
  });

  it('Low uses `low` counts and the small rings, live', () => {
    const { scene } = stubScene();
    const p = new FxParticles(scene, true);
    p.begin(0);
    expect(p.burst(IMPACT_RECIPES.spark[2]!, 0, 0, 0, 0, 1, true)).toBe(0); // sparks: low 0
    expect(p.burst(IMPACT_RECIPES.spark[0]!, 0, 0, 0, 0, 1, true)).toBe(1); // core: low 1
    p.setReducedEffects(false);
    expect(p.burst(IMPACT_RECIPES.spark[2]!, 0, 0, 0, 0, 1, true)).toBe(5);
  });

  it('fxTexture resolves fx: frames, plain keys, and falls back to the glow frame', () => {
    const { scene } = stubScene();
    expect(fxTexture(scene, 'fx:burst')).toMatchObject({ key: FX7_SHEET_KEY, frame: 'burst' });
    expect(fxTexture(scene, 'tower-pulse')).toMatchObject({ key: 'tower-pulse', frame: undefined });
    expect(fxTexture(scene, 'missing-texture')).toMatchObject({ frame: 'glow' });
    expect(fxTexture(scene, 'fx:spark')!.aspect).toBeGreaterThan(1);
  });
});

describe('P7-50 CombatFx', () => {
  function setup(low = false) {
    const w = newWorld();
    const s = stubScene();
    const fx = new CombatFx(s.scene, low);
    fx.setWorld(w);
    fx.update(1000);
    return { w, fx, ...s };
  }
  const late = (fx: CombatFx, w: World, t: number): void => {
    fx.update(t);
    fx.lateUpdate(w, 1, t);
  };
  const fire = (w: World, towerId: number): void => {
    const e = w.events.push('projectileFired');
    Object.assign(e, {
      towerId,
      behaviorId: 'main',
      projectileId: 1,
      x: 100,
      y: 200,
      dirX: 1,
      dirY: 0,
      visualKey: 'proj-pulse',
    });
    w.events.flush();
  };
  const pop = (w: World, towerId: number): void => {
    const e = w.events.push('layerPopped');
    Object.assign(e, {
      unitId: 5,
      unitType: 'spark',
      towerId,
      x: 500,
      y: 400,
      cash: 1,
      childType: '',
    });
    w.events.flush();
  };

  it('a shot draws the spec muzzle in its colour ahead of the barrel', () => {
    const { w, fx, live } = setup();
    const id = place(w);
    late(fx, w, 1000);
    fire(w, id);
    late(fx, w, 1010);
    expect(fx.muzzleCount).toBe(1);
    const m = TOWER_FX['pulse-turret']!.base.muzzle;
    const flash = live().find((o) => o.frame === m.sprite.slice(3));
    expect(flash?.tint).toBe(m.color);
    expect(flash!.x).toBeGreaterThan(100);
    fx.destroy();
  });

  it('a pop credited to a tower draws that tower’s impact kind, per tier', () => {
    const { w, fx } = setup();
    const missile = place(w, 'missile-battery');
    pop(w, missile);
    expect(fx.impactCount.splash).toBe(1);
    const arc = place(w, 'arc-coil', 500, 265);
    pop(w, arc);
    expect(fx.impactCount.shock).toBe(1);
    // Pulse T5 (a5) switches its impact to a splash
    const pulse = place(w, 'pulse-turret', 700, 265);
    for (let k = 0; k < 5; k++) w.enqueue({ type: 'upgradeTower', towerId: pulse, path: 0 });
    w.tick();
    expect(resolveTowerFx('pulse-turret', w.getTower(pulse)!.state.tiers).impact.kind).toBe(
      'splash',
    );
    pop(w, pulse);
    expect(fx.impactCount.splash).toBe(2);
    fx.destroy();
  });

  it('impacts are budgeted per frame; splash detonations are always shown', () => {
    const { w, fx } = setup();
    const id = place(w);
    fx.update(2000);
    for (let k = 0; k < 100; k++) pop(w, id);
    expect(fx.impactCount.spark).toBe(FX_TUNING.impactBudget.high);
    for (let k = 0; k < 40; k++) {
      const e = w.events.push('projectileImpact');
      Object.assign(e, { towerId: id, x: 1, y: 1, visual: 'proj-pulse', expired: false });
      w.events.flush();
    }
    expect(fx.impactCount.spark).toBe(FX_TUNING.impactBudget.high + 40);
    fx.destroy();
  });

  it('Low: impacts are the core flash only (simple impacts), no trails', () => {
    const { w, fx, live } = setup(true);
    const id = place(w);
    late(fx, w, 3000);
    const before = live().length;
    pop(w, id);
    late(fx, w, 3005);
    expect(live().length - before).toBe(1);
    expect(fx.trails.segmentsDrawn).toBe(0);
    fx.destroy();
  });

  it('placement plays dust and the drop-in overlay; reduce motion skips the drop and thump', () => {
    const a = setup();
    place(a.w);
    expect(a.fx.juice.activeOverlays).toBe(1);
    expect(a.fx.particles.live).toBeGreaterThan(5);
    a.fx.destroy();
    setMotionPrefs({ reduce: true });
    expect(motionPrefs().reduce).toBe(true);
    const b = setup();
    place(b.w);
    expect(b.fx.juice.activeOverlays).toBe(0);
    expect(b.fx.particles.live).toBeGreaterThan(0); // the dust ring still marks the spot
    b.fx.destroy();
  });

  it('the T5 moment plays once per tower: banner text, screen flash on High only', () => {
    const { w, fx, objs } = setup();
    const id = place(w);
    for (let k = 0; k < 4; k++) w.enqueue({ type: 'upgradeTower', towerId: id, path: 0 });
    w.tick();
    expect(fx.juice.hasPlayedUltimate(id)).toBe(false);
    w.enqueue({ type: 'upgradeTower', towerId: id, path: 0 });
    w.tick();
    expect(fx.juice.hasPlayedUltimate(id)).toBe(true);
    const name = newWorld().content.towers.get('pulse-turret')!.def.paths[0]!.tiers[4]!.name;
    expect(objs.some((o) => o.text === name.toUpperCase())).toBe(true);
    expect(objs.some((o) => o.key === '__rect')).toBe(true);
    // the banner fades out
    late(fx, w, 1000 + 10_000);
    expect(objs.filter((o) => o.key === '__text' && o.visible)).toHaveLength(0);
    fx.destroy();
    // Low: no screen flash rectangle
    const low = setup(true);
    const id2 = place(low.w);
    for (let k = 0; k < 5; k++) low.w.enqueue({ type: 'upgradeTower', towerId: id2, path: 0 });
    low.w.tick();
    expect(low.fx.juice.hasPlayedUltimate(id2)).toBe(true);
    expect(low.objs.some((o) => o.key === '__rect')).toBe(false);
    low.fx.destroy();
  });

  it('selling shrinks an overlay of the gone tower and pops coins', () => {
    const { w, fx, live } = setup();
    const id = place(w);
    late(fx, w, 5000);
    w.enqueue({ type: 'sellTower', towerId: id });
    w.tick();
    late(fx, w, 5010);
    expect(fx.juice.activeOverlays).toBeGreaterThanOrEqual(1);
    expect(live().some((o) => o.frame === 'coin')).toBe(true);
    late(fx, w, 5000 + JUICE7.sell.ms + 2000);
    expect(fx.juice.activeOverlays).toBe(0);
    fx.destroy();
  });

  it('trails follow live projectiles on High (pooled segments) and fade after', () => {
    const { w, fx } = setup();
    place(w, 'pulse-turret', 300, 265);
    const iw = internals(w);
    w.enqueue({ type: 'startRound' });
    for (let k = 0; k < 30; k++) iw.spawn('spark', 200 + k * 5);
    let drew = 0;
    for (let t = 0; t < 120 && drew === 0; t++) {
      w.tick();
      late(fx, w, 6000 + t * 16);
      drew = fx.trails.segmentsDrawn;
    }
    expect(drew).toBeGreaterThan(0);
    expect(fx.trails.active).toBeLessThanOrEqual(FX_TUNING.trails.ribbons);
    fx.destroy();
  });

  it('a unit hit flashes a white silhouette for ~2 frames, throttled per unit', () => {
    const { w, fx, objs } = setup();
    const iw = internals(w);
    const uid = iw.spawn('bulwark', 100);
    late(fx, w, 7000); // baseline frame
    const i = Array.from({ length: w.units.count }, (_, k) => k).find(
      (k) => w.units.id[k] === uid,
    )!;
    iw.units.hp[i] = w.units.hp[i]! - 1;
    late(fx, w, 7016);
    expect(fx.hits.hitsLastFrame).toBe(1);
    const flashes = (): Obj[] => objs.filter((o) => o.key.startsWith('unit-') && o.visible);
    expect(flashes()).toHaveLength(1);
    late(fx, w, 7016 + JUICE7.hit.ms + 1);
    expect(flashes()).toHaveLength(0);
    // another hit inside the throttle window: counted, not flashed
    iw.units.hp[i] = w.units.hp[i]! - 1;
    late(fx, w, 7016 + JUICE7.hit.ms + 10);
    expect(fx.hits.hitsLastFrame).toBe(1);
    expect(flashes()).toHaveLength(0);
    fx.destroy();
  });
});
