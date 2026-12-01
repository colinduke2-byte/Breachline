/**
 * P5-30 Performance II: Graphics Auto (governor), Graphics Low single-sprite units and the
 * projectile cap, presized / chunked sprite pools, and the top-bar throttle.
 */
import type Phaser from 'phaser';
import { describe, expect, it } from 'vitest';
import { standardContent } from '@data/standard';
import { SettingsSchema } from '@data/schemas';
import { loadContent } from '@data/validate';
import { MOD_CAMO, MOD_FLYING, MOD_FORTIFIED, MOD_REGEN } from '@sim/masks';
import { internals } from '@sim/testing';
import { createWorld } from '@sim/world';
import { AUTO_GRAPHICS, DEPTHS, GRAPHICS_LOW, POOLS } from '@game/config';
import {
  AutoGraphics,
  effectiveGraphicsLow,
  histogramPercentile,
  type AutoGraphicsOptions,
} from '@game/loop/autoGraphics';
import { SectionTracker, TOP_MIN_INTERVAL_MS } from '@game/ui/hud/diff';
import { createMockUiPort } from '@game/ui/mockPort';
import type { UiViewModel } from '@game/ui/port';
import { GRAPHICS_OPTIONS } from '@game/ui/settings/settingsConfig';
import { ProjectileViews } from '@game/views/ProjectileViews';
import { LITE_MASK, fullTint, kindDepth, liteTint, overlayMask } from '@game/views/UnitOverlays';
import { UnitViews } from '@game/views/UnitViews';
import { STATUS_BIT, VIEWS } from '@game/views/viewsConfig';

const OPTS: AutoGraphicsOptions = {
  windowMs: 3000,
  warmupMs: 1000,
  dropAboveMs: 34,
  raiseBelowMs: 20,
  raiseWindows: 2,
  maxDrops: 2,
  clampAboveMs: 250,
};

/** Feeds `ms` of frames of `frameMs`; returns the switches in order. */
function feed(a: AutoGraphics, frameMs: number, ms: number): string[] {
  const out: string[] = [];
  for (let t = 0; t < ms; t += frameMs) {
    const s = a.feed(frameMs);
    if (s) out.push(s);
  }
  return out;
}

describe('histogramPercentile', () => {
  it('nearest rank over 1 ms bins', () => {
    const bins = new Uint32Array(100);
    bins[16] = 95;
    bins[60] = 5;
    expect(histogramPercentile(bins, 100, 50)).toBe(16);
    expect(histogramPercentile(bins, 100, 95)).toBe(16);
    expect(histogramPercentile(bins, 100, 96)).toBe(60);
    expect(histogramPercentile(bins, 0, 95)).toBe(0);
  });
});

describe('AutoGraphics (P5-30)', () => {
  it('stays High at 60 fps', () => {
    const a = new AutoGraphics(OPTS);
    expect(feed(a, 16.7, 20_000)).toEqual([]);
    expect(a.low).toBe(false);
    expect(a.lastP95).toBe(16);
  });

  it('drops to Low once the p95 of a 3 s window is over budget, after the warm-up', () => {
    const a = new AutoGraphics(OPTS);
    let t = 0;
    let at = -1;
    while (t < 10_000) {
      t += 40;
      if (a.feed(40) === 'low') {
        at = t;
        break;
      }
    }
    expect(at).toBeGreaterThanOrEqual(OPTS.warmupMs + OPTS.windowMs);
    expect(at).toBeLessThan(OPTS.warmupMs + OPTS.windowMs + 100);
    expect(a.low).toBe(true);
    expect(a.drops).toBe(1);
  });

  it('a few long frames (under 5%) do not drop it; a slow tail (over 5%) does', () => {
    const a = new AutoGraphics(OPTS);
    const mixed = (slowEvery: number): string[] => {
      const out: string[] = [];
      for (let i = 0; i < 2000; i++) {
        const s = a.feed(i % slowEvery === 0 ? 60 : 16);
        if (s) out.push(s);
      }
      return out;
    };
    expect(mixed(40)).toEqual([]); // 2.5% slow frames
    expect(mixed(10)).toEqual(['low']); // 10% slow frames
  });

  it('lone hitches do not drop it; a device slow on every frame (even 1 fps) does', () => {
    const a = new AutoGraphics(OPTS);
    const out: string[] = [];
    for (let i = 0; i < 2000; i++) {
      const s = a.feed(i % 50 === 0 ? 400 : 16); // 2% hitches
      if (s) out.push(s);
    }
    expect(out).toEqual([]);
    const slow = new AutoGraphics(OPTS);
    expect(feed(slow, 900, 6000)).toEqual(['low']);
    expect(slow.lastP95).toBe(OPTS.clampAboveMs);
  });

  it('hysteresis: needs raiseWindows good windows to go back, and a middling p95 holds Low', () => {
    // G7 F1: never raised in the match it dropped in, so the raise happens in the next match.
    const session = { low: false, drops: 0 };
    expect(feed(new AutoGraphics(OPTS, session), 40, 5000)).toEqual(['low']);
    const a = new AutoGraphics(OPTS, session);
    // 25 ms is under the drop line but over the raise line: stays Low.
    expect(feed(a, 25, 20_000)).toEqual([]);
    expect(a.low).toBe(true);
    // 2 good windows (after the open, mixed window closes)
    a.resetWindow();
    const back = feed(a, 16, 2 * OPTS.windowMs + 500);
    expect(back).toEqual(['high']);
    expect(a.low).toBe(false);
  });

  it('stays Low for good after maxDrops drops (no flapping)', () => {
    // G7 F1: each drop happens in its own match (no raise in the match that dropped).
    const session = { low: false, drops: 0 };
    expect(feed(new AutoGraphics(OPTS, session), 40, 5000)).toEqual(['low']);
    const b = new AutoGraphics(OPTS, session);
    expect(feed(b, 16, 10_000)).toEqual(['high']);
    expect(feed(b, 40, 5000)).toEqual(['low']);
    const a = new AutoGraphics(OPTS, session);
    expect(feed(a, 16, 60_000)).toEqual([]);
    expect(a.low).toBe(true);
    expect(a.drops).toBe(2);
  });

  it('the session carries the decision into the next match', () => {
    const session = { low: false, drops: 0 };
    const a = new AutoGraphics(OPTS, session);
    feed(a, 40, 5000);
    const b = new AutoGraphics(OPTS, session);
    expect(b.low).toBe(true);
    expect(b.drops).toBe(1);
  });

  it('the shipped options have hysteresis and a flap cap', () => {
    expect(AUTO_GRAPHICS.raiseBelowMs).toBeLessThan(AUTO_GRAPHICS.dropAboveMs);
    expect(AUTO_GRAPHICS.windowMs).toBe(3000);
    expect(AUTO_GRAPHICS.maxDrops).toBeGreaterThanOrEqual(1);
  });

  it('effective level: Low when chosen or when Auto dropped; High never drops', () => {
    expect(effectiveGraphicsLow('low', false)).toBe(true);
    expect(effectiveGraphicsLow('high', true)).toBe(false);
    expect(effectiveGraphicsLow('auto', false)).toBe(false);
    expect(effectiveGraphicsLow('auto', true)).toBe(true);
  });

  it('Auto is the default setting and old values still parse', () => {
    expect(SettingsSchema.parse({}).graphics).toBe('auto');
    // G5 F8: a 1.0.x object (no settingsVersion) stored High as its default -> Auto, once
    expect(SettingsSchema.parse({ graphics: 'high' }).graphics).toBe('auto');
    expect(SettingsSchema.parse({ graphics: 'high', settingsVersion: 2 }).graphics).toBe('high');
    expect(SettingsSchema.parse({ graphics: 'low' }).graphics).toBe('low');
    expect(SettingsSchema.parse({ graphics: 'ultra' }).graphics).toBe('auto');
    expect(GRAPHICS_OPTIONS).toEqual(['auto', 'low', 'high']);
  });
});

describe('Graphics Low tints (P5-30)', () => {
  it('every overlay tell maps to a tint; first match wins', () => {
    expect(liteTint(0, 0)).toBe(-1);
    expect(liteTint(0, STATUS_BIT.frozen | STATUS_BIT.burn)).toBe(GRAPHICS_LOW.tint.frozen);
    expect(liteTint(0, STATUS_BIT.stun)).toBe(GRAPHICS_LOW.tint.stun);
    expect(liteTint(0, STATUS_BIT.burn)).toBe(GRAPHICS_LOW.tint.burn);
    expect(liteTint(0, STATUS_BIT.vulnerable)).toBe(GRAPHICS_LOW.tint.vulnerable);
    expect(liteTint(MOD_REGEN, 0)).toBe(GRAPHICS_LOW.tint.regen);
    expect(liteTint(MOD_FORTIFIED | MOD_REGEN, 0)).toBe(VIEWS.overlay.fortifiedTint);
    expect(liteTint(0, STATUS_BIT.slow)).toBe(VIEWS.overlay.slowTint);
    // camo and flying are alpha / size, no tint
    expect(liteTint(MOD_CAMO | MOD_FLYING, 0)).toBe(-1);
    const tints = Object.values(GRAPHICS_LOW.tint);
    expect(new Set(tints).size).toBe(tints.length);
  });

  it('High keeps the old fortified / slow tints only', () => {
    expect(fullTint(0, 0)).toBe(-1);
    expect(fullTint(0, STATUS_BIT.frozen)).toBe(-1);
    expect(fullTint(MOD_FORTIFIED, 0)).toBe(VIEWS.overlay.fortifiedTint);
    expect(fullTint(MOD_FORTIFIED, STATUS_BIT.slow)).toBe(VIEWS.overlay.slowFortifiedTint);
    expect(fullTint(0, STATUS_BIT.slow)).toBe(VIEWS.overlay.slowTint);
  });

  it('Low keeps only the boss damage overlay', () => {
    const all = overlayMask(
      MOD_CAMO | MOD_REGEN | MOD_FLYING,
      STATUS_BIT.frozen | STATUS_BIT.burn | STATUS_BIT.stun | STATUS_BIT.vulnerable,
      1,
    );
    expect(all & LITE_MASK).toBe(overlayMask(0, 0, 1));
    expect(overlayMask(MOD_CAMO | MOD_FLYING, STATUS_BIT.frozen, -1) & LITE_MASK).toBe(0);
  });

  it('overlay depths keep flying overlays above every ground overlay', () => {
    // 3 = shadow (fixed layer under everything); 8 = vulnerable (behind its own unit, by design).
    for (let k = 0; k < 8; k++) {
      if (k === 3) continue;
      for (let j = 0; j < 9; j++) {
        if (j === 3) continue;
        expect(kindDepth(k, DEPTHS.units + 1)).toBeGreaterThan(kindDepth(j, DEPTHS.units));
      }
    }
  });
});

// ── fake scene: images that record their state ─────────────────────────────────────────────

interface FakeImage {
  visible: boolean;
  depth: number;
  tint: number;
  displayWidth: number;
  [k: string]: unknown;
}

function fakeScene(): { scene: Phaser.Scene; images: FakeImage[] } {
  const images: FakeImage[] = [];
  const image = (): FakeImage => {
    const o: FakeImage = { visible: true, depth: 0, tint: -1, displayWidth: 0 };
    const self = (): FakeImage => o;
    Object.assign(o, {
      setVisible: (v: boolean) => ((o.visible = v), o),
      setDepth: (d: number) => ((o.depth = d), o),
      setTint: (t: number) => ((o.tint = t), o),
      clearTint: () => ((o.tint = -1), o),
      setDisplaySize: (w: number) => ((o.displayWidth = w), o),
      setTexture: self,
      setPosition: self,
      setRotation: self,
      setFlipY: self,
      setAlpha: self,
      setOrigin: self,
      setScale: self,
      setBlendMode: self,
      destroy: self,
    });
    images.push(o);
    return o;
  };
  const scene = {
    add: { image },
    textures: { exists: () => true },
    time: { now: 0 },
  };
  return { scene: scene as unknown as Phaser.Scene, images };
}

const content = loadContent(standardContent, { partial: true });
const newWorld = () => createWorld({ content, mapId: 'dustfall-mine', difficultyId: 'medium' }, 3);

describe('UnitViews pools and Graphics Low (P5-30)', () => {
  it('presizes the unit pool and grows in chunks', () => {
    const { scene, images } = fakeScene();
    const v = new UnitViews(scene);
    const presized = images.length;
    expect(presized).toBeGreaterThanOrEqual(POOLS.units);
    const w = newWorld();
    v.setWorld(w);
    w.enqueue({ type: 'startRound' });
    w.tick();
    for (let i = 0; i < POOLS.units + 1; i++) internals(w).spawn('spark', 1 + i * 0.01, [], 0);
    v.draw(w, 1);
    const grown = images.length - presized;
    expect(grown).toBeGreaterThanOrEqual(POOLS.growChunk); // one chunk, not one sprite
    const before = images.length;
    internals(w).spawn('spark', 2, [], 0);
    v.draw(w, 1);
    expect(images.length).toBe(before); // still inside the chunk
    v.destroy();
  });

  it('Low draws frozen / modifier units as single tinted sprites; High uses overlays', () => {
    const { scene, images } = fakeScene();
    const v = new UnitViews(scene);
    const w = newWorld();
    v.setWorld(w);
    w.enqueue({ type: 'startRound' });
    w.tick();
    for (let i = 0; i < 8; i++) internals(w).spawn('spark', 1 + i, ['regen', 'camo', 'flying']);
    (w.statusMask as Uint8Array)[0] = STATUS_BIT.frozen;
    v.draw(w, 1);
    expect(v.overlaysDrawn).toBeGreaterThan(8); // regen + camo + thrust + shadow + frozen
    v.setReducedEffects(true);
    v.draw(w, 1);
    expect(v.overlaysDrawn).toBe(0);
    const unitSprites = images.slice(0, POOLS.units).filter((s) => s.visible);
    expect(unitSprites).toHaveLength(w.units.count);
    expect(unitSprites[0]!.tint).toBe(GRAPHICS_LOW.tint.frozen);
    expect(unitSprites[1]!.tint).toBe(GRAPHICS_LOW.tint.regen);
    v.setReducedEffects(false);
    v.draw(w, 1);
    expect(v.overlaysDrawn).toBeGreaterThan(8);
    expect(unitSprites[1]!.tint).toBe(-1);
    v.destroy();
  });
});

describe('ProjectileViews (P5-30)', () => {
  it('Low caps the drawn sprites; High draws them all', () => {
    const { scene, images } = fakeScene();
    const v = new ProjectileViews(scene);
    expect(images.length).toBeGreaterThanOrEqual(POOLS.projectiles);
    const n = GRAPHICS_LOW.maxProjectiles + 20;
    const p = {
      count: n,
      visual: new Int32Array(n),
      x: new Float64Array(n),
      y: new Float64Array(n),
      prevX: new Float64Array(n),
      prevY: new Float64Array(n),
      dirX: new Float64Array(n).fill(1),
      dirY: new Float64Array(n),
      tower: new Int32Array(n).fill(-1), // P7-50: the spec look is keyed by the firing tower
    };
    const world = {
      projectiles: p,
      projectileVisualKeys: ['proj-pulse'],
      events: { on: () => () => {} }, // P7-50: ProjectileViews listens for upgrades
      getTower: () => undefined,
    } as never;
    v.setWorld(world);
    v.draw(world, 1);
    expect(v.drawn).toBe(n);
    v.setReducedEffects(true);
    v.draw(world, 1);
    expect(v.drawn).toBe(GRAPHICS_LOW.maxProjectiles);
    expect(images.filter((s) => s.visible)).toHaveLength(GRAPHICS_LOW.maxProjectiles);
    v.destroy();
  });
});

describe('top-bar throttle (P5-30)', () => {
  const base = (): UiViewModel => createMockUiPort().getViewModel() as UiViewModel;

  it('reports top at most once per interval and flushes a held change without a new version', () => {
    let now = 0;
    const t = new SectionTracker(() => now);
    const vm = base();
    expect(t.update(vm)).toContain('top');
    let v = vm.version;
    let renders = 0;
    // 60 fps for 1 s, cash changing every frame and a new version every frame.
    for (let f = 0; f < 60; f++) {
      now += 1000 / 60;
      const out = t.update({ ...vm, version: ++v, cash: vm.cash + f + 1 });
      if (out.includes('top')) renders++;
    }
    expect(renders).toBeLessThanOrEqual(1000 / TOP_MIN_INTERVAL_MS);
    expect(renders).toBeGreaterThanOrEqual(1000 / TOP_MIN_INTERVAL_MS - 2);
    // A last change, then no new versions: it is flushed once the interval has passed.
    now += 1;
    const last = { ...vm, version: v + 1, cash: 99_999 };
    const out = t.update(last);
    if (!out.includes('top')) {
      expect(t.pending).toBe(true);
      now += TOP_MIN_INTERVAL_MS;
      expect(t.update(last)).toEqual(['top']);
    }
    expect(t.pending).toBe(false);
    expect(t.update(last)).toEqual([]);
  });

  it('other sections are never held', () => {
    let now = 0;
    const t = new SectionTracker(() => now);
    const vm = base();
    t.update(vm);
    now += 10;
    expect(t.update({ ...vm, version: vm.version + 1, cash: 5, speed: 3 })).toEqual(['bottom']);
    expect(t.pending).toBe(true);
  });
});
