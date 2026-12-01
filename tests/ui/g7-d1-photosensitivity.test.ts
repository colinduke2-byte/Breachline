/**
 * G7-D1 photosensitivity: no unit may flash 3 times a second or more, big units flash faintly,
 * bosses never get a white silhouette (a rim only), regrow / heal is not a hit, and full-screen
 * flashes (ability flashes, the T5 moment, the boss finale) share one ≥ 1 s minimum gap.
 * Real World + stub scenes (no Phaser runtime).
 */
import type Phaser from 'phaser';
import { afterEach, describe, expect, it } from 'vitest';
import { standardContent } from '@data/standard';
import { createWorld, type World } from '@sim/world';
import { internals } from '@sim/testing';
import { buildMatchContent } from '@game/matchContent';
import { setMotionPrefs } from '@game/ui/transitions';
import { FEEL } from '@game/config';
import { CombatFx } from '@game/render/fx/CombatFx';
import { JUICE7, PHOTO_SAFETY } from '@game/render/fx/fxTuning';
import { hitFlashAlpha, isHit } from '@game/render/fx/UnitHitFlash';
import { ScreenFlashGate, screenFlashGate } from '@game/render/fx/screenFlash';
import { TowerFx } from '@game/views/TowerFx';
import { BossExplosions } from '@game/views/BossExplosions';
import { TOWER_FX } from '@game/views/fxConfig';

const content = buildMatchContent(standardContent, { finalRound: 'authored' });
const newWorld = (): World => {
  const w = createWorld({ content, mapId: 'dustfall-mine', difficultyId: 'medium' }, 1);
  internals(w).state.cash = 1e7;
  return w;
};

interface Obj {
  key: string;
  w: number;
  alpha: number;
  visible: boolean;
}

/** A Phaser stand-in that records images / rectangles; every other method chains. */
function stubScene() {
  const objs: Obj[] = [];
  const mk = (key: string): unknown => {
    const o: Obj = { key, w: 0, alpha: 1, visible: true };
    objs.push(o);
    const proxy: unknown = new Proxy(
      {},
      {
        get(_t, p) {
          if (p === 'visible') return o.visible;
          if (p === 'alpha') return o.alpha;
          if (p === 'width') return 100;
          if (p === 'depth') return 0;
          if (p === 'texture') return { key: o.key };
          if (p === 'setVisible') return (v: boolean) => ((o.visible = v), proxy);
          if (p === 'setDisplaySize') return (w: number) => ((o.w = w), proxy);
          if (p === 'setAlpha') return (a: number) => ((o.alpha = a), proxy);
          if (p === 'setTexture') return (k: string) => ((o.key = k), proxy);
          return () => proxy;
        },
      },
    );
    return proxy;
  };
  const ctx = new Proxy(
    {},
    { get: () => () => new Proxy({}, { get: () => () => undefined }), set: () => true },
  );
  const scene = {
    add: {
      image: (_x: number, _y: number, key: string) => mk(key),
      rectangle: () => mk('__rect'),
      text: () => mk('__text'),
      graphics: () => mk('__gfx'),
      container: () => mk('__container'),
    },
    textures: {
      exists: (k: string) =>
        k.startsWith('unit-') || k.startsWith('tower-') || k.startsWith('proj-'),
      createCanvas: () => ({ getContext: () => ctx, add() {}, refresh() {} }),
      get: () => ({ getSourceImage: () => ({ width: 1, height: 1 }), has: () => true }),
    },
    time: { now: 0 },
    cameras: { main: { scrollX: 0, scrollY: 0 } },
  };
  return { scene: scene as unknown as Phaser.Scene, objs };
}

const KILL: Parameters<ReturnType<typeof internals>['hit']>[1] = {
  amount: 1,
  type: 'kinetic',
  bypassImmunity: [],
  vsBoss: 1,
  vsFlying: 1,
  ignoreFortified: true,
};

const typeOf = (w: World, id: string): number => w.content.units.findIndex((u) => u.def.id === id);
const slotOf = (w: World, uid: number): number => {
  for (let k = 0; k < w.units.count; k++) if (w.units.id[k] === uid) return k;
  return -1;
};

afterEach(() => {
  setMotionPrefs({ reduce: false, low: false });
  screenFlashGate.reset();
});

describe('G7-D1 unit hit flash limits (pure)', () => {
  it('the per-unit throttle keeps any unit under 3 flashes a second', () => {
    expect(JUICE7.hit.throttleMs).toBeGreaterThanOrEqual(350);
    expect(1000 / JUICE7.hit.throttleMs).toBeLessThan(PHOTO_SAFETY.maxUnitFlashHz);
  });

  it('alpha shrinks with size and never rises above the base or below the floor', () => {
    let prev = Infinity;
    for (let s = 8; s <= 400; s += 4) {
      const a = hitFlashAlpha(s);
      expect(a).toBeLessThanOrEqual(prev);
      expect(a).toBeLessThanOrEqual(JUICE7.hit.alpha);
      expect(a).toBeGreaterThanOrEqual(JUICE7.hit.alphaMin);
      prev = a;
    }
    expect(hitFlashAlpha(200)).toBeLessThan(JUICE7.hit.alpha * 0.3); // boss-sized art is faint
    const w = newWorld();
    const px = (id: string): number =>
      w.content.units[typeOf(w, id)]!.def.size * FEEL.unitDisplayPerSize;
    expect(hitFlashAlpha(px('bulwark'))).toBeLessThan(hitFlashAlpha(px('spark')));
  });

  it('a hit is an HP drop or a pop into a child; regrow and heal up a layer are not', () => {
    const w = newWorld();
    const rbe = w.content.units.map((u) => u.childRbe + u.def.hp + u.shieldRbe);
    const parent = w.content.units.find((u) => u.children.length > 0 && !u.def.boss)!;
    const child = parent.children[0]!.type;
    const p = parent.index;
    expect(isHit(1, child, 1, p, rbe)).toBe(true); // popped into its child
    expect(isHit(1, p, 1, child, rbe)).toBe(false); // regrow / heal up a layer
    expect(isHit(3, p, 4, p, rbe)).toBe(true); // HP loss
    expect(isHit(4, p, 3, p, rbe)).toBe(false); // healed HP
    expect(isHit(4, p, 4, p, rbe)).toBe(false);
  });
});

describe('G7-D1 UnitHitFlash under sustained fire', () => {
  /**
   * Damage one unit EVERY frame for `seconds` at `fps` and record when a flash (silhouette or
   * boss rim) starts. Returns the flash start times (ms).
   */
  function hammer(unit: string, fps: number, seconds: number) {
    const w = newWorld();
    const s = stubScene();
    const fx = new CombatFx(s.scene, false);
    fx.setWorld(w);
    const uid = internals(w).spawn(unit, 200, [], 0);
    const t0 = 10_000;
    fx.update(t0);
    fx.lateUpdate(w, 1, t0);
    const starts: number[] = [];
    const frames = Math.round(fps * seconds);
    let maxSilhouetteAlpha = 0;
    for (let f = 1; f <= frames; f++) {
      const i = slotOf(w, uid);
      internals(w).units.hp[i] = w.units.hp[i]! - 1e-3; // a hit every frame (no pop)
      const before = fx.hits.flashes + fx.hits.rimFlashes;
      const t = t0 + (f * 1000) / fps;
      fx.update(t);
      fx.lateUpdate(w, 1, t);
      if (fx.hits.flashes + fx.hits.rimFlashes > before) starts.push(t);
      for (const o of s.objs)
        if (o.visible && o.key === w.content.units[typeOf(w, unit)]!.def.visualKey)
          maxSilhouetteAlpha = Math.max(maxSilhouetteAlpha, o.alpha);
    }
    const out = { starts, fx, w, objs: s.objs, maxSilhouetteAlpha };
    fx.destroy();
    return out;
  }

  /** Most flash starts inside any 1 s window. */
  const peakPerSecond = (starts: number[]): number => {
    let best = 0;
    for (let a = 0; a < starts.length; a++) {
      let n = 0;
      for (let b = a; b < starts.length && starts[b]! - starts[a]! < 1000; b++) n++;
      best = Math.max(best, n);
    }
    return best;
  };

  for (const unit of ['spark', 'bulwark', 'titan'])
    for (const fps of [60, 144])
      it(`${unit} hit every frame at ${fps} fps flashes < 3 Hz`, () => {
        const { starts } = hammer(unit, fps, 10);
        expect(starts.length).toBeGreaterThan(5); // it does flash
        const hz = starts.length / 10;
        expect(hz).toBeLessThan(PHOTO_SAFETY.maxUnitFlashHz);
        // WCAG 2.3.1: no more than three flashes in any one-second period
        expect(peakPerSecond(starts)).toBeLessThanOrEqual(3);
        for (let k = 1; k < starts.length; k++)
          expect(starts[k]! - starts[k - 1]!).toBeGreaterThanOrEqual(JUICE7.hit.throttleMs);
      });

  it('a boss never gets a white silhouette, only a soft rim under its sprite', () => {
    const { fx, maxSilhouetteAlpha, objs, w } = hammer('titan', 60, 3);
    expect(fx.hits.flashes).toBe(0);
    expect(fx.hits.rimFlashes).toBeGreaterThan(0);
    expect(maxSilhouetteAlpha).toBeLessThanOrEqual(JUICE7.hit.rim.alpha);
    const px = w.content.units[typeOf(w, 'titan')]!.def.size * FEEL.unitDisplayPerSize;
    const rims = objs.filter((o) => o.key === 'unit-titan' || o.w > px);
    expect(rims.every((o) => o.w === 0 || o.w >= px)).toBe(true); // rims are larger than the art
  });

  it('a big non-boss unit flashes at the size-scaled alpha', () => {
    const { maxSilhouetteAlpha, w } = hammer('bulwark', 60, 2);
    const px = w.content.units[typeOf(w, 'bulwark')]!.def.size * FEEL.unitDisplayPerSize;
    expect(maxSilhouetteAlpha).toBeCloseTo(hitFlashAlpha(px));
    expect(maxSilhouetteAlpha).toBeLessThan(JUICE7.hit.alpha);
  });

  it('regrow (type moves up) does not flash; a pop into a child does', () => {
    const w = newWorld();
    const s = stubScene();
    const fx = new CombatFx(s.scene, false);
    fx.setWorld(w);
    const parent = w.content.units.find((u) => u.children.length > 0 && !u.def.boss)!;
    const childType = parent.children[0]!.type;
    const childId = w.content.units[childType]!.def.id;
    const uid = internals(w).spawn(childId, 200, [], 0);
    fx.update(5000);
    fx.lateUpdate(w, 1, 5000);
    let i = slotOf(w, uid);
    internals(w).units.type[i] = parent.index; // regrow up a layer
    internals(w).units.hp[i] = w.units.maxHp[i]! + 5;
    fx.lateUpdate(w, 1, 5016);
    expect(fx.hits.hitsLastFrame).toBe(0);
    expect(fx.hits.flashes).toBe(0);
    i = slotOf(w, uid);
    internals(w).units.type[i] = childType; // popped back into the child
    fx.lateUpdate(w, 1, 5032);
    expect(fx.hits.hitsLastFrame).toBe(1);
    expect(fx.hits.flashes).toBe(1);
    fx.destroy();
  });
});

describe('G7-D1 full-screen flash gap', () => {
  it('the gate allows a flash only ≥ 1 s after the last one, whatever asks', () => {
    const g = new ScreenFlashGate();
    const starts: number[] = [];
    // worst case: something asks every frame for 20 s (T5 spam + abilities + boss rush)
    for (let t = 0; t < 20_000; t += 16.667) if (g.request(t)) starts.push(t);
    expect(starts.length).toBeGreaterThan(10);
    for (let k = 1; k < starts.length; k++)
      expect(starts[k]! - starts[k - 1]!).toBeGreaterThanOrEqual(PHOTO_SAFETY.screenFlashMinGapMs);
    expect(PHOTO_SAFETY.screenFlashMinGapMs).toBeGreaterThanOrEqual(1000);
    // a renderer whose clock lags a frame behind is denied too; reset() clears it
    expect(g.request(starts.at(-1)! - 16)).toBe(false);
    g.reset();
    expect(g.request(5)).toBe(true);
  });

  it('a T5 moment right after another full-screen flash skips its screen flash', () => {
    const w = newWorld();
    const s = stubScene();
    const fx = new CombatFx(s.scene, false);
    fx.setWorld(w);
    fx.update(3000);
    fx.lateUpdate(w, 1, 3000);
    expect(screenFlashGate.request(2900)).toBe(true); // e.g. an ability flash 100 ms ago
    let id = -1;
    for (let k = 0; k < 400 && id < 0; k++) {
      w.enqueue({
        type: 'placeTower',
        towerType: 'pulse-turret',
        x: 300 + (k % 20) * 37,
        y: 265 + Math.floor(k / 20) * 29,
      });
      w.tick();
      if (w.towerList().length) id = w.towerList()[0]!.state.id;
    }
    for (let k = 0; k < 5; k++) w.enqueue({ type: 'upgradeTower', towerId: id, path: 0 });
    w.tick();
    expect(fx.juice.hasPlayedUltimate(id)).toBe(true); // banner and particles still play
    expect(s.objs.some((o) => o.key === '__rect')).toBe(false); // no screen flash
    expect(screenFlashGate.denied).toBe(1);
    fx.destroy();
  });

  it('ability flashes (Cataclysm, Tempest...) respect the gap', () => {
    const w = newWorld();
    const s = stubScene();
    const tfx = new TowerFx(s.scene, false);
    tfx.setWorld(w);
    const flashy = Object.entries(TOWER_FX.abilities).filter(([, parts]) =>
      parts.some((p) => p.kind === 'flash'),
    );
    expect(flashy.length).toBeGreaterThan(3);
    const fire = (abilityId: string, t: number): void => {
      tfx.update(t);
      const e = w.events.push('abilityUsed');
      Object.assign(e, { towerId: 1, abilityId, hasPoint: false, x: 400, y: 300 });
      w.events.flush();
    };
    // every flashy ability, 100 ms apart: only one flash per second gets through
    flashy.forEach(([id], k) => fire(id, 1000 + k * 100));
    const span = (flashy.length - 1) * 100;
    expect(screenFlashGate.allowed).toBe(Math.floor(span / 1000) + 1);
    expect(screenFlashGate.denied).toBe(flashy.length - screenFlashGate.allowed);
    tfx.destroy();
  });

  it('the boss finale takes the gate, and skips its flash when another just played', () => {
    for (const taken of [false, true]) {
      const w = newWorld();
      const s = stubScene();
      const x = new BossExplosions(s.scene);
      x.setWorld(w);
      const now = 4000;
      x.update(now);
      if (taken) expect(screenFlashGate.request(now - 200)).toBe(true);
      const uid = internals(w).spawn('titan', 100, [], 0);
      w.tick();
      const i = slotOf(w, uid);
      // kill the titan and everything it splits into, until no boss is left
      for (let n = 0; n < 50; n++) {
        let any = false;
        for (let k = 0; k < w.units.count; k++)
          if (w.content.units[w.units.type[k]!]!.def.boss && w.units.alive[k] === 1) {
            internals(w).hit(k, KILL, 1e6, -1);
            any = true;
          }
        w.tick();
        if (!any) break;
      }
      expect(i).toBeGreaterThanOrEqual(0);
      x.update(now + 10);
      expect(x.finales).toBe(1);
      const flashR = (x as unknown as { flashR: { visible: boolean } }).flashR;
      x.update(now + 20);
      expect(flashR.visible).toBe(!taken);
      expect(screenFlashGate.allowed).toBe(1);
      x.destroy();
      screenFlashGate.reset();
    }
  });
});
