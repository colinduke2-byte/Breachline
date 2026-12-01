/**
 * G7-D3 (ore payouts and radar scan pings play their FX rows) and the G7-D2 forced-impact
 * budget (splash detonations are capped per frame). Stub scene, real World.
 */
import type Phaser from 'phaser';
import { afterEach, describe, expect, it } from 'vitest';
import { standardContent } from '@data/standard';
import { createWorld, type World } from '@sim/world';
import { internals } from '@sim/testing';
import { buildMatchContent } from '@game/matchContent';
import { setMotionPrefs } from '@game/ui/transitions';
import { CombatFx } from '@game/render/fx/CombatFx';
import { FX7_SHEET_KEY } from '@game/render/fx/fxSheet';
import { FX_TUNING } from '@game/render/fx/fxTuning';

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

function setup(low = false) {
  const w = newWorld();
  const s = stubScene();
  const fx = new CombatFx(s.scene, low);
  fx.setWorld(w);
  fx.update(1000);
  fx.lateUpdate(w, 1, 1000);
  return { w, fx, ...s };
}
const frame = (fx: CombatFx, w: World, t: number): void => {
  fx.update(t);
  fx.lateUpdate(w, 1, t);
};
const totalImpacts = (fx: CombatFx): number =>
  Object.values(fx.impactCount).reduce((a, b) => a + b, 0);

describe('G7-D3 ore payouts', () => {
  it('a towerCash payout from an extractor plays its muzzle and impact; others do not', () => {
    const { w, fx } = setup();
    const ore = place(w, 'ore-extractor');
    const pulse = place(w, 'pulse-turret', 600, 265);
    frame(fx, w, 2000);
    const m0 = fx.muzzleCount;
    const cash = (id: number, amount: number): void => {
      const t = w.getTower(id)!;
      const e = w.events.push('towerCash');
      Object.assign(e, { towerId: id, x: t.state.x, y: t.state.y, amount });
      w.events.flush();
    };
    cash(ore, 40);
    expect(fx.orePayouts).toBe(1);
    expect(fx.muzzleCount).toBe(m0 + 1);
    expect(totalImpacts(fx)).toBeGreaterThan(0);
    cash(ore, -10); // a withdrawal is not a payout
    cash(pulse, 40); // not an extractor
    expect(fx.orePayouts).toBe(1);
    fx.destroy();
  });

  it('ore rows A/B T3-T5 differ from base, so a payout looks different per tier', () => {
    const { w, fx, live } = setup();
    const ore = place(w, 'ore-extractor');
    for (let k = 0; k < 3; k++) w.enqueue({ type: 'upgradeTower', towerId: ore, path: 0 });
    w.tick();
    frame(fx, w, 20_000); // the upgrade juice is long over
    const m0 = fx.muzzleCount;
    const t = w.getTower(ore)!;
    const e = w.events.push('towerCash');
    Object.assign(e, { towerId: ore, x: t.state.x, y: t.state.y, amount: 50 });
    w.events.flush();
    expect(fx.specFor(ore)!.muzzle.sprite).toBe('fx:glow'); // a3 row
    expect(fx.muzzleCount).toBe(m0 + 1);
    frame(fx, w, 20_016);
    expect(live().some((o) => o.frame === 'glow')).toBe(true);
    fx.destroy();
  });
});

describe('G7-D3 radar scan pings', () => {
  it('each radar pings about every radarPing.ms; selling stops it', () => {
    const { w, fx } = setup();
    const id = place(w, 'radar');
    const R = FX_TUNING.radarPing;
    let t = 2000;
    for (; t < 2000 + R.ms * 3.2; t += 16) frame(fx, w, t);
    expect(fx.radarPings).toBeGreaterThanOrEqual(2);
    expect(fx.radarPings).toBeLessThanOrEqual(4);
    const n = fx.radarPings;
    w.enqueue({ type: 'sellTower', towerId: id });
    w.tick();
    for (let k = 0; k < 400; k++) frame(fx, w, (t += 16));
    expect(fx.radarPings).toBe(n);
    fx.destroy();
  });

  it('path C radars do not ping (their jam burst is the pulse); radars placed before setWorld do', () => {
    const { w, fx } = setup();
    const id = place(w, 'radar');
    w.enqueue({ type: 'upgradeTower', towerId: id, path: 2 });
    w.tick();
    let t = 2000;
    for (; t < 2000 + FX_TUNING.radarPing.ms * 2.5; t += 16) frame(fx, w, t);
    expect(fx.radarPings).toBe(0);
    // a fresh CombatFx on a world that already has a (path A) radar
    const w2 = newWorld();
    place(w2, 'radar');
    const fx2 = new CombatFx(stubScene().scene, false);
    fx2.setWorld(w2);
    for (let k = 0; k < 400; k++) frame(fx2, w2, 1000 + k * 16);
    expect(fx2.radarPings).toBeGreaterThan(0);
    fx.destroy();
    fx2.destroy();
  });
});

describe('G7-D2 forced impact budget', () => {
  it('splash detonations are capped per frame (High and Low)', () => {
    for (const low of [false, true]) {
      const { w, fx } = setup(low);
      const id = place(w, 'missile-battery');
      frame(fx, w, 3000);
      const before = totalImpacts(fx);
      for (let k = 0; k < 200; k++) {
        const e = w.events.push('projectileImpact');
        Object.assign(e, { towerId: id, x: 300 + k, y: 300, expired: false });
      }
      w.events.flush();
      const B = FX_TUNING.forcedImpactBudget;
      expect(totalImpacts(fx) - before).toBe(low ? B.low : B.high);
      frame(fx, w, 3016); // the next frame refills it
      const e = w.events.push('projectileImpact');
      Object.assign(e, { towerId: id, x: 300, y: 300, expired: false });
      w.events.flush();
      expect(totalImpacts(fx) - before).toBe((low ? B.low : B.high) + 1);
      fx.destroy();
    }
  });
});

describe('G7-D2 Low creates only Low-sized pools', () => {
  it('a Low start makes the small rings and no ribbon segments; High grows them once', () => {
    const P = FX_TUNING.particles;
    const T = FX_TUNING.trails;
    const lo = setup(true);
    expect(lo.fx.particles.created).toBe(P.glow.low + P.debris.low);
    expect(lo.fx.trails.created).toBe(0);
    const loHits = lo.fx.hits.created;
    const loImages = lo.objs.length;
    lo.fx.setReducedEffects(false);
    expect(lo.fx.particles.created).toBe(P.glow.high + P.debris.high);
    expect(lo.fx.trails.created).toBe(T.ribbons * (T.points - 1));
    expect(lo.fx.hits.created).toBeGreaterThan(loHits);
    const hiImages = lo.objs.length;
    lo.fx.setReducedEffects(true);
    lo.fx.setReducedEffects(false);
    expect(lo.objs.length).toBe(hiImages); // grown once, never re-created
    const hi = setup(false);
    expect(hi.objs.length).toBe(hiImages);
    expect(loImages).toBeLessThan(hiImages / 5);
    lo.fx.destroy();
    hi.fx.destroy();
  });
});
