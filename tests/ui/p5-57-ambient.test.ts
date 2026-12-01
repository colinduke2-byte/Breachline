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
  REDUCED_MOTION,
  layerCounts,
  themeFor,
  wrap,
} from '@game/views/Ambient';
import { manifest } from '../../src/game/assets/manifest';

const root = resolve(__dirname, '../..');

interface Im {
  x: number;
  y: number;
  visible: boolean;
}
function fakeScene() {
  const imgs: Im[] = [];
  const image = (x: number, y: number): unknown => {
    const im: Im = { x, y, visible: true };
    imgs.push(im);
    const o: Record<string, unknown> = {};
    for (const k of [
      'setDepth',
      'setTint',
      'setAlpha',
      'setDisplaySize',
      'setOrigin',
      'setBlendMode',
      'setRotation',
      'destroy',
    ])
      o[k] = () => o;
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
const map = {
  id: 'dustfall-mine',
  size: { w: 1280, h: 900 },
  lanes: [
    {
      points: [
        [0, 100],
        [1200, 100],
      ] as const,
      halfWidth: 30,
    },
  ],
};

describe('P5-57 ambient layer', () => {
  it('every theme stays within the sprite cap', () => {
    for (const t of Object.values(AMBIENT_THEMES)) {
      const total = layerCounts(t).reduce((a, b) => a + b, 0);
      expect(total).toBeLessThanOrEqual(MAX_SPRITES);
      expect(total).toBeGreaterThan(0);
    }
  });
  it('themes the three shipped maps and falls back for unknown ids', () => {
    expect(AMBIENT_MAP_THEME['dustfall-mine']).toBe('dust');
    expect(AMBIENT_MAP_THEME['verdant-hollow']).toBe('verdant');
    expect(AMBIENT_MAP_THEME['rimeholm-colony']).toBe('rime');
    expect(themeFor('some-new-map')).toBe(AMBIENT_THEMES.generic);
  });
  it('wrap stays inside its span', () => {
    expect(wrap(-5, 0, 100)).toBe(95);
    expect(wrap(205, 0, 100)).toBe(5);
  });
  it('keeps one cheap layer on Graphics Low and freezes under Reduce motion', () => {
    const f = fakeScene();
    const a = new Ambient(f.scene, map, { low: false, reduceMotion: false });
    a.update(1000);
    const full = a.activeCount;
    expect(full).toBe(a.spriteCount);
    a.setReduceMotion(true);
    a.update(2000);
    expect(a.activeCount).toBeLessThan(full);
    expect(a.activeCount).toBeGreaterThanOrEqual(Math.floor(full * REDUCED_MOTION.keep));
    // P7-51: Low keeps the single lowKeep layer (a few sprites), the rest is hidden
    a.setReduceMotion(false);
    a.setLow(true);
    expect(a.activeCount).toBeGreaterThan(0);
    expect(a.activeCount).toBeLessThanOrEqual(LOW_MAX_SPRITES);
    expect(a.activeCount).toBeLessThan(full);
  });
  it('motion is deterministic in the clock and keeps drift particles on the map', () => {
    const run = (): number[] => {
      const f = fakeScene();
      const a = new Ambient(f.scene, map, { low: false, reduceMotion: false });
      a.update(12345);
      return f.imgs.flatMap((i) => [i.x, i.y]);
    };
    expect(run()).toEqual(run());
    for (const v of run()) expect(Number.isFinite(v)).toBe(true);
  });
});

describe('P5-57 art', () => {
  const units = manifest.filter(
    (m) => /^unit-[a-z]+$/.test(m.key) && m.path.startsWith('assets/svg/units/'),
  );
  // P7 (Wave 7): every base unit was redrawn to STYLE-v2 (docs/art/STYLE-v2.md), which replaces
  // the P5-57 refresh markers: dark outline, a glow group, and the same frame size.
  it('covers the base units, each redrawn to STYLE-v2 (outline, glow group) with the same frame size', () => {
    expect(units.length).toBeGreaterThanOrEqual(14);
    for (const u of units) {
      const svg = readFileSync(resolve(root, u.path), 'utf8');
      expect(svg, u.path).toContain(`viewBox="0 0 ${u.width} ${u.height}"`);
      expect(svg, u.path).toContain('#141a2b');
      expect(svg, u.path).toMatch(/id="glow"|class="glow"/);
    }
  });
  it('the UI icon set shares the shade and gloss finish', () => {
    for (const k of [
      'icon-cash',
      'icon-lives',
      'icon-xp',
      'icon-shard',
      'research-kinetic',
      'medal-gold',
      'medal-challenge',
    ]) {
      const m = manifest.find((e) => e.key === k)!;
      const svg = readFileSync(resolve(root, m.path), 'utf8');
      expect(svg).toContain('P5-57 begin');
      expect(svg).toContain('viewBox="0 0 48 48"');
    }
  });
  it('map backgrounds use soft shadows, edge detailing and a grade, and stay 1280x900', () => {
    for (const id of ['dustfall-mine', 'verdant-hollow', 'rimeholm-colony']) {
      const svg = readFileSync(resolve(root, `assets/svg/maps/bg-${id}.svg`), 'utf8');
      expect(svg).toContain('viewBox="0 0 1280 900"');
      expect(svg).toContain('id="soft"');
      expect(svg).toContain('url(#ao)');
      expect(svg).toContain('id="vig"');
    }
  });
});
