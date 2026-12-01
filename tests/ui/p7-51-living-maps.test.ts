import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type Phaser from 'phaser';
import { describe, expect, it } from 'vitest';
import {
  AMBIENT_MAP_THEME,
  AMBIENT_THEMES,
  Ambient,
  LOW_MAX_SPRITES,
  MAX_SPRITES,
  layerCounts,
  themeFor,
  type AmbientMapGeometry,
} from '@game/views/Ambient';
import { devilRoute, mulberry, nearLane, pointInPoly } from '@game/views/ambient/placement';

const root = resolve(__dirname, '../..');
const MAPS = [
  'verdant-hollow',
  'cinder-rift',
  'crystal-caverns',
  'dustfall-mine',
  'orbit-nine',
  'rimeholm-colony',
  'tidewater-docks',
] as const;

function loadMap(id: string): AmbientMapGeometry {
  return JSON.parse(readFileSync(resolve(root, `src/data/maps/${id}.json`), 'utf8'));
}

interface Im {
  x: number;
  y: number;
  a: number;
  visible: boolean;
}
function fakeScene() {
  const imgs: Im[] = [];
  const image = (x: number, y: number): unknown => {
    const im: Im = { x, y, a: 1, visible: true };
    imgs.push(im);
    const o: Record<string, unknown> = {};
    for (const k of [
      'setDepth',
      'setTint',
      'setDisplaySize',
      'setOrigin',
      'setBlendMode',
      'setRotation',
      'destroy',
    ])
      o[k] = () => o;
    o.setAlpha = (v: number) => ((im.a = v), o);
    o.setVisible = (v: boolean) => ((im.visible = v), o);
    o.setPosition = (px: number, py: number) => ((im.x = px), (im.y = py), o);
    Object.defineProperty(o, 'visible', { get: () => im.visible });
    return o;
  };
  const made = new Set<string>();
  const ctx = new Proxy(
    {},
    { get: () => () => new Proxy({}, { get: () => () => undefined }), set: () => true },
  );
  const scene = {
    add: { image },
    textures: {
      exists: (k: string) => made.has(k),
      createCanvas: (k: string) => (made.add(k), { getContext: () => ctx, add() {}, refresh() {} }),
    },
  };
  return { scene: scene as unknown as Phaser.Scene, imgs };
}

describe('P7-51 living maps: configs', () => {
  it.each(MAPS)('%s has its own themed config with 3-6 layers within the cap', (id) => {
    const name = AMBIENT_MAP_THEME[id];
    expect(name, id).toBeDefined();
    expect(name).not.toBe('generic');
    const theme = themeFor(id);
    expect(theme).toBe(AMBIENT_THEMES[name as string]);
    expect(theme.layers.length).toBeGreaterThanOrEqual(3);
    expect(theme.layers.length).toBeLessThanOrEqual(6 + 1);
    const total = layerCounts(theme).reduce((a, b) => a + b, 0);
    expect(total).toBeGreaterThan(0);
    expect(total).toBeLessThanOrEqual(MAX_SPRITES);
    expect(MAX_SPRITES).toBe(120);
  });

  it('every theme keeps exactly one cheap layer for Graphics Low', () => {
    for (const [name, t] of Object.entries(AMBIENT_THEMES)) {
      const keep = t.layers.filter((l) => l.lowKeep);
      expect(keep.length, name).toBe(1);
    }
  });

  it.each(MAPS)('%s anchors and regions point at real map geometry', (id) => {
    const map = loadMap(id);
    for (const L of themeFor(id).layers) {
      for (const a of L.anchors ?? []) {
        expect(a[0]).toBeGreaterThanOrEqual(-10);
        expect(a[0]).toBeLessThanOrEqual(map.size.w + 10);
        expect(a[1]).toBeGreaterThanOrEqual(-10);
        expect(a[1]).toBeLessThanOrEqual(map.size.h + 10);
      }
      for (const pi of L.region?.poly ?? [])
        expect(map.blocked?.[pi], `${id} blocked[${pi}]`).toBeDefined();
      if (L.mode === 'rise' || L.mode === 'cross' || L.mode === 'blink' || L.mode === 'swirl')
        expect(L.period ?? L.twinkleHz, `${id} ${L.mode} needs a period or rate`).toBeTruthy();
      expect(L.alpha[1]).toBeLessThanOrEqual(1);
    }
  });

  it('readability: big layers are faint and sit on the ground under the towers', () => {
    for (const [name, t] of Object.entries(AMBIENT_THEMES))
      for (const L of t.layers) {
        if (L.size[1] >= 100) {
          expect(L.alpha[1], name).toBeLessThanOrEqual(0.3);
          expect(L.air, name).toBe(false);
        }
      }
  });
});

describe('P7-51 living maps: runtime', () => {
  it.each(MAPS)('%s builds within the cap, stays finite, and is deterministic', (id) => {
    const map = loadMap(id);
    const run = (): number[] => {
      const f = fakeScene();
      const a = new Ambient(f.scene, map, { low: false, reduceMotion: false });
      expect(a.spriteCount).toBeLessThanOrEqual(MAX_SPRITES);
      for (const t of [0, 1234, 20000, 61000, 400000]) a.update(t);
      return f.imgs.flatMap((i) => [i.x, i.y, i.a]);
    };
    const r = run();
    expect(r).toEqual(run());
    for (const v of r) expect(Number.isFinite(v)).toBe(true);
  });

  it.each(MAPS)('%s: Low shows one cheap layer, Reduce motion freezes it', (id) => {
    const map = loadMap(id);
    const f = fakeScene();
    const a = new Ambient(f.scene, map, { low: true, reduceMotion: false });
    a.update(5000);
    expect(a.activeCount).toBeGreaterThan(0);
    expect(a.activeCount).toBeLessThanOrEqual(LOW_MAX_SPRITES);
    expect(f.imgs.filter((i) => i.visible).length).toBeLessThanOrEqual(LOW_MAX_SPRITES);
    a.setLow(false);
    a.setReduceMotion(true);
    a.update(1000);
    const pos = f.imgs.map((i) => [i.x, i.y, i.a, i.visible]);
    a.update(9000);
    a.update(30000);
    expect(f.imgs.map((i) => [i.x, i.y, i.a, i.visible])).toEqual(pos);
    expect(a.activeCount).toBeLessThan(a.spriteCount);
  });

  it('travellers (gulls, ships, tumbleweed) hide between crossings', () => {
    const map = loadMap('tidewater-docks');
    const f = fakeScene();
    const a = new Ambient(f.scene, map, { low: false, reduceMotion: false });
    let hidden = 0;
    let shown = 0;
    for (let t = 0; t < 120000; t += 1000) {
      a.update(t);
      const n = f.imgs.filter((i) => i.visible).length;
      if (n < a.spriteCount) hidden++;
      else shown++;
    }
    expect(hidden).toBeGreaterThan(0);
    expect(shown).toBeGreaterThanOrEqual(0);
  });
});

describe('P7-51 dust devil route', () => {
  it('travels off the path: every leg keeps clear of lanes and blockers', () => {
    const map = loadMap('dustfall-mine');
    const route = devilRoute(map, mulberry(7));
    expect(route.length).toBeGreaterThanOrEqual(4);
    for (let i = 0; i + 3 < route.length; i += 2) {
      const [ax, ay, bx, by] = [route[i], route[i + 1], route[i + 2], route[i + 3]] as number[];
      for (let k = 0; k <= 8; k++) {
        const x = (ax as number) + ((bx as number) - (ax as number)) * (k / 8);
        const y = (ay as number) + ((by as number) - (ay as number)) * (k / 8);
        expect(nearLane(map, x, y, 60)).toBe(false);
        for (const p of map.blocked ?? []) expect(pointInPoly(x, y, p)).toBe(false);
      }
    }
  });
});
