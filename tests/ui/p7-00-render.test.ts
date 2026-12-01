/**
 * P7-00 render primitives: the light pool (pure slots + the Phaser binding over a stub scene),
 * the soft-shadow pool, the per-map grade table and the tower style table.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { standardContent } from '@data/standard';
import { AUTO_GRAPHICS, FEEL } from '@game/config';
import { LightPool } from '../../src/game/render/LightPool';
import { LightSlots, lightEnvelope } from '../../src/game/render/lightSlots';
import {
  MAP_STYLE,
  NEUTRAL_GRADE,
  applyMatrix,
  gradeFor,
  gradeMatrix,
  vignetteFor,
} from '../../src/game/render/mapStyle';
import { RENDER } from '../../src/game/render/renderConfig';
import {
  DEFAULT_IDLE,
  FALLBACK_ACCENT,
  TOWER_ACCENT,
  idleBlend,
  idleMotion,
  idleStyleFor,
  towerAccent,
} from '../../src/game/render/towerStyle';
import { LEGACY_SHADOW, SoftShadows } from '../../src/game/views/SoftShadows';

/** A chainable Image stub that records what the views set. */
interface StubImage {
  x: number;
  y: number;
  alpha: number;
  visible: boolean;
  displayWidth: number;
  displayHeight: number;
  tint: number;
  depth: number;
  blend: number;
  destroyed: boolean;
}

function stubScene(): { scene: never; images: StubImage[] } {
  const images: StubImage[] = [];
  const make = (): unknown => {
    const im: StubImage = {
      x: 0,
      y: 0,
      alpha: 1,
      visible: true,
      displayWidth: 0,
      displayHeight: 0,
      tint: -1,
      depth: 0,
      blend: 0,
      destroyed: false,
    };
    images.push(im);
    const api = {
      get visible() {
        return im.visible;
      },
      get displayWidth() {
        return im.displayWidth;
      },
      setPosition(x: number, y: number) {
        im.x = x;
        im.y = y;
        return api;
      },
      setAlpha(a: number) {
        im.alpha = a;
        return api;
      },
      setVisible(v: boolean) {
        im.visible = v;
        return api;
      },
      setDisplaySize(w: number, h: number) {
        im.displayWidth = w;
        im.displayHeight = h;
        return api;
      },
      setTint(c: number) {
        im.tint = c;
        return api;
      },
      setDepth(d: number) {
        im.depth = d;
        return api;
      },
      setBlendMode(b: number) {
        im.blend = b;
        return api;
      },
      destroy() {
        im.destroyed = true;
      },
    };
    return api;
  };
  const scene = {
    textures: { exists: () => true }, // pretend the baked textures exist
    add: { image: () => make() },
  };
  return { scene: scene as never, images };
}

describe('P7-00 light slots (pure)', () => {
  it('envelope ramps up over the attack, then fades quadratically to 0', () => {
    expect(lightEnvelope(0, 0.2)).toBe(0);
    expect(lightEnvelope(0.1, 0.2)).toBeCloseTo(0.5);
    expect(lightEnvelope(0.2, 0.2)).toBeCloseTo(1);
    expect(lightEnvelope(0.6, 0.2)).toBeCloseTo(0.25);
    expect(lightEnvelope(1, 0.2)).toBe(0);
    expect(lightEnvelope(-0.1, 0.2)).toBe(0);
  });

  it('recycles the oldest light when the ring is full', () => {
    const s = new LightSlots(4);
    s.beginFrame(Infinity);
    for (let i = 0; i < 4; i++) s.spawn(i, i * 10, 0, 10, 0xffffff, 1000, 1);
    expect(s.countLive()).toBe(4);
    const slot = s.spawn(5, 99, 0, 10, 0xff0000, 1000, 1);
    expect(slot).toBe(0); // slot 0 held the oldest light (started at t=0)
    expect(s.x[0]).toBe(99);
    expect(s.countLive()).toBe(4);
  });

  it('caps new lights per frame; force bypasses the budget', () => {
    const s = new LightSlots(16);
    s.beginFrame(2);
    expect(s.spawn(0, 0, 0, 1, 0, 100, 1)).toBeGreaterThanOrEqual(0);
    expect(s.spawn(0, 0, 0, 1, 0, 100, 1)).toBeGreaterThanOrEqual(0);
    expect(s.spawn(0, 0, 0, 1, 0, 100, 1)).toBe(-1);
    expect(s.spawn(0, 0, 0, 1, 0, 100, 1, true)).toBeGreaterThanOrEqual(0);
    s.beginFrame(2);
    expect(s.spawn(0, 0, 0, 1, 0, 100, 1)).toBeGreaterThanOrEqual(0);
  });

  it('samples alpha / radius over the life and frees expired slots', () => {
    const s = new LightSlots(4, 0.25, 0.5);
    s.beginFrame(10);
    const i = s.spawn(100, 0, 0, 20, 0, 100, 0.8);
    const out = { alpha: 0, radius: 0 };
    expect(s.sample(i, 125, out)).toBe(true);
    expect(out.alpha).toBeCloseTo(0.8);
    expect(out.radius).toBeCloseTo(20 * 1.125);
    expect(s.sample(i, 125, out, false)).toBe(true);
    expect(out.radius).toBe(20); // Reduce motion: no growth
    expect(s.sample(i, 200, out)).toBe(false);
    expect(s.live[i]).toBe(0);
  });

  it('a lower limit drops lights above it and keeps the ring inside it', () => {
    const s = new LightSlots(8);
    s.beginFrame(Infinity);
    for (let i = 0; i < 8; i++) s.spawn(0, 0, 0, 1, 0, 100, 1);
    s.setLimit(3);
    expect(s.countLive()).toBe(3);
    for (let k = 0; k < 10; k++) expect(s.spawn(0, 0, 0, 1, 0, 100, 1)).toBeLessThan(3);
    s.setLimit(0);
    expect(s.spawn(0, 0, 0, 1, 0, 100, 1, true)).toBe(-1);
  });
});

describe('P7-00 light pool (stub scene)', () => {
  it('creates every slot up front and never adds images while running', () => {
    const { scene, images } = stubScene();
    const pool = new LightPool(scene);
    expect(images.length).toBe(RENDER.lights.capHigh);
    expect(images.every((im) => im.blend === 1 && !im.visible)).toBe(true);
    for (let f = 0; f < 20; f++) {
      pool.update(f * 16);
      for (let k = 0; k < 50; k++) pool.flash(k, k, 0x4fd8ff, 'impact');
    }
    expect(images.length).toBe(RENDER.lights.capHigh);
  });

  it('draws a flash tinted, sized and fading, then hides it', () => {
    const { scene, images } = stubScene();
    const pool = new LightPool(scene);
    pool.update(1000);
    expect(pool.flash(50, 60, 0xff4f8b, 'muzzle')).toBe(true);
    const k = RENDER.lights.kinds.muzzle;
    pool.update(1000 + k.lifeMs * RENDER.lights.attack);
    expect(pool.drawn).toBe(1);
    const im = images.find((q) => q.visible)!;
    expect(im.x).toBe(50);
    expect(im.y).toBe(60);
    expect(im.tint).toBe(0xff4f8b);
    expect(im.alpha).toBeCloseTo(k.peak);
    expect(im.displayWidth).toBeGreaterThan(k.radius * 2);
    pool.update(1000 + k.lifeMs + 1);
    expect(pool.drawn).toBe(0);
    expect(im.visible).toBe(false);
  });

  it('caps the per-frame spawns (budget) and the live count (ring)', () => {
    const { scene } = stubScene();
    const pool = new LightPool(scene);
    pool.update(0);
    let ok = 0;
    for (let k = 0; k < 500; k++) if (pool.flash(0, 0, 0xffffff, 'pop')) ok++;
    expect(ok).toBe(RENDER.lights.budgetHigh);
    // forced lights skip the budget but the ring still caps the live count
    for (let k = 0; k < 500; k++) pool.flash(0, 0, 0xffffff, 'explosion', 1, true);
    pool.update(1);
    expect(pool.drawn).toBeLessThanOrEqual(RENDER.lights.capHigh);
  });

  it('Graphics Low keeps only `low` kinds, in a smaller ring', () => {
    const { scene } = stubScene();
    const pool = new LightPool(scene);
    pool.setLow(true);
    pool.update(0);
    expect(pool.flash(0, 0, 0xffffff, 'muzzle')).toBe(false);
    expect(pool.flash(0, 0, 0xffffff, 'pop')).toBe(false);
    expect(pool.flash(0, 0, 0xffffff, 'explosion', 1, true)).toBe(true);
    for (let k = 0; k < 100; k++) pool.flash(0, 0, 0xffffff, 'explosion', 1, true);
    pool.update(1);
    expect(pool.drawn).toBeLessThanOrEqual(RENDER.lights.capLow);
  });

  it('Reduce motion halves the peak', () => {
    const { scene, images } = stubScene();
    const pool = new LightPool(scene);
    pool.setReduceMotion(true);
    pool.update(0);
    pool.flash(0, 0, 0xffffff, 'impact');
    const k = RENDER.lights.kinds.impact;
    pool.update(k.lifeMs * RENDER.lights.attack);
    const im = images.find((q) => q.visible)!;
    expect(im.alpha).toBeCloseTo(k.peak * RENDER.lights.reduceAlpha);
    expect(im.displayWidth).toBeCloseTo(k.radius * 2); // no growth
  });
});

describe('P7-00 shadow pool (stub scene)', () => {
  it('places pooled blobs offset down-right by the style, hides the rest at end()', () => {
    const { scene, images } = stubScene();
    const st = RENDER.shadow.tower;
    const sh = new SoftShadows(scene, 9, st);
    sh.begin();
    sh.place(100, 200, 80);
    sh.place(300, 400, 80);
    sh.end();
    expect(sh.count).toBe(2);
    const shown = images.filter((im) => im.visible);
    expect(shown.length).toBe(2);
    expect(shown[0]!.x).toBe(100 + st.dx);
    expect(shown[0]!.y).toBe(200 + st.dy);
    expect(shown[0]!.displayWidth).toBe(80 * st.widthScale);
    expect(shown[0]!.displayHeight).toBeCloseTo(80 * st.widthScale * st.squash);
    expect(shown[0]!.alpha).toBe(st.alpha);
    const pooled = images.length;
    sh.begin();
    sh.place(1, 1, 80);
    sh.end();
    expect(sh.count).toBe(1);
    expect(images.filter((im) => im.visible).length).toBe(1);
    expect(images.length).toBe(pooled); // no new images in steady state
  });

  it('Graphics Low hides every shadow and ignores place()', () => {
    const { scene, images } = stubScene();
    const sh = new SoftShadows(scene, 19, RENDER.shadow.unit);
    sh.begin();
    sh.place(0, 0, 30);
    sh.end();
    sh.setEnabled(false);
    sh.begin();
    sh.place(0, 0, 30);
    sh.end();
    expect(images.every((im) => !im.visible)).toBe(true);
    expect(sh.count).toBe(0);
  });

  it('the legacy style stays the default (pre-P7 callers keep their look)', () => {
    const { scene, images } = stubScene();
    const sh = new SoftShadows(scene, 9);
    sh.begin();
    sh.place(10, 10, 50);
    sh.end();
    const im = images.find((q) => q.visible)!;
    expect(im.x).toBe(10 + LEGACY_SHADOW.dx);
    expect(im.y).toBe(10 + LEGACY_SHADOW.dy);
  });
});

describe('P7-00 map grade table', () => {
  const mapIds = readdirSync('src/data/maps')
    .filter((f) => f.endsWith('.json'))
    .map((f) => (JSON.parse(readFileSync(`src/data/maps/${f}`, 'utf8')) as { id: string }).id);

  it('every row names a real map; unknown maps get the neutral grade', () => {
    for (const id of Object.keys(MAP_STYLE)) expect(mapIds).toContain(id);
    expect(gradeFor('no-such-map')).toEqual(NEUTRAL_GRADE);
    expect(vignetteFor('no-such-map', 0.2)).toBe(0.2);
  });

  it('the neutral grade is the identity matrix', () => {
    const m = gradeMatrix(NEUTRAL_GRADE);
    expect(m).toHaveLength(20);
    const id = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0];
    for (let i = 0; i < 20; i++) expect(m[i]).toBeCloseTo(id[i]!);
  });

  it('saturation keeps greys grey and pushes colours apart', () => {
    const m = gradeMatrix({ ...NEUTRAL_GRADE, saturation: 0.3 });
    const g = applyMatrix(m, 0.5, 0.5, 0.5);
    for (const c of g) expect(c).toBeCloseTo(0.5);
    const [r, gg] = applyMatrix(m, 0.8, 0.4, 0.4);
    expect(r! - gg!).toBeGreaterThan(0.4);
  });

  it('contrast pivots on mid-grey; brightness lifts; tint multiplies per channel', () => {
    const c = gradeMatrix({ ...NEUTRAL_GRADE, contrast: 0.2 });
    expect(applyMatrix(c, 0.5, 0.5, 0.5)[0]).toBeCloseTo(0.5);
    expect(applyMatrix(c, 0.8, 0.8, 0.8)[0]).toBeCloseTo(0.86);
    const b = gradeMatrix({ ...NEUTRAL_GRADE, brightness: 0.05 });
    expect(applyMatrix(b, 0.2, 0.2, 0.2)[0]).toBeCloseTo(0.25);
    const t = gradeMatrix({ ...NEUTRAL_GRADE, tint: 0xff8000, tintAmount: 1 });
    const [r, g, bl] = applyMatrix(t, 1, 1, 1);
    expect(r).toBeCloseTo(1);
    expect(g).toBeCloseTo(128 / 255);
    expect(bl).toBeCloseTo(0);
  });

  it('shipped grades are gentle (white stays near white, no channel crushed)', () => {
    for (const id of Object.keys(MAP_STYLE)) {
      const m = gradeMatrix(gradeFor(id));
      for (const c of applyMatrix(m, 1, 1, 1)) expect(c).toBeGreaterThan(0.85);
      for (const c of applyMatrix(m, 0.5, 0.5, 0.5)) expect(Math.abs(c - 0.5)).toBeLessThan(0.08);
    }
  });
});

describe('P7-00 tower style table', () => {
  it('every tower and hero has a STYLE-v2 accent', () => {
    for (const t of standardContent.towers ?? []) expect(TOWER_ACCENT[t.visualKey]).toBeDefined();
    for (const h of standardContent.heroes ?? []) expect(TOWER_ACCENT[h.visualKey]).toBeDefined();
    expect(towerAccent('tower-pulse')).toBe(0x4fd8ff);
    expect(towerAccent(undefined)).toBe(FALLBACK_ACCENT);
  });

  it('idle motion fades in after the idle delay and stays within its amplitude', () => {
    expect(idleBlend(0, 1000, 500)).toBe(0);
    expect(idleBlend(1250, 1000, 500)).toBeCloseTo(0.5);
    expect(idleBlend(5000, 1000, 500)).toBe(1);
    expect(idleMotion(DEFAULT_IDLE, 3, 1, 0)).toBe(0);
    for (let t = 0; t < 30; t += 0.37) {
      expect(Math.abs(idleMotion(DEFAULT_IDLE, t, 7, 1))).toBeLessThanOrEqual(DEFAULT_IDLE.amp);
    }
    expect(idleMotion(idleStyleFor('tower-radar'), 2, 1, 1)).toBe(0);
    expect(idleStyleFor('tower-cryo').kind).toBe('breathe');
    expect(idleStyleFor('unknown')).toBe(DEFAULT_IDLE);
  });

  it('towers draw ~25% bigger than the footprint-era size (render only)', () => {
    expect(RENDER.tower.artSize / FEEL.towerDisplay).toBeCloseTo(1.25, 1);
    // ranges / footprints / picking stay on FEEL.towerDisplay and the sim (unchanged)
    expect(FEEL.towerDisplay).toBe(64);
  });
});

describe('P7-00 Graphics Auto budget', () => {
  it('drops to Low before the p95 frame rate falls under ~45 fps, and can recover at 60 Hz', () => {
    expect(1000 / AUTO_GRAPHICS.dropAboveMs).toBeGreaterThanOrEqual(44);
    expect(AUTO_GRAPHICS.raiseBelowMs).toBeGreaterThan(1000 / 60);
    expect(AUTO_GRAPHICS.raiseBelowMs).toBeLessThan(AUTO_GRAPHICS.dropAboveMs);
  });
});
