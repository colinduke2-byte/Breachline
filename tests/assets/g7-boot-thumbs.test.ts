/**
 * G7 F8: Boot loads map thumbnails instead of the full backgrounds; the Game scene loads its one
 * background on entry. If the thumbnail hash test fails after changing a map SVG, run
 * `npm run atlas` and commit assets/thumbs/.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BG_RASTER_SCALE,
  BG_THUMB,
  bgRasterPath,
  isBackground,
  manifest,
  thumbKey,
  thumbPath,
} from '@game/assets/entries';
import {
  backgroundSource,
  bootSvgEntries,
  evictBackgrounds,
  loadBackground,
  thumbUrlOrNull,
} from '@game/assets/manifest';
import { thumbInputHash } from '../../tools/build-atlas';

const root = resolve(__dirname, '../..');
const bgs = manifest.filter(isBackground);

function pngSize(path: string): { w: number; h: number } {
  const b = readFileSync(path);
  expect(b.subarray(1, 4).toString('ascii')).toBe('PNG');
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

describe('committed map thumbnails (run `npm run atlas` if this fails)', () => {
  const json = JSON.parse(readFileSync(resolve(root, 'assets/thumbs/thumbs.json'), 'utf8')) as {
    width: number;
    height: number;
    hash: string;
  };

  it('hash matches the current background SVGs and thumb size', () => {
    const svgs = bgs.map((m) => readFileSync(resolve(root, m.path)));
    expect(json.hash).toBe(thumbInputHash(bgs, svgs));
    expect({ width: json.width, height: json.height }).toEqual(BG_THUMB);
  });

  it('one PNG per background, at the thumb size, keeping the 1280:900 aspect, bundled', () => {
    expect(bgs.length).toBeGreaterThanOrEqual(7);
    for (const m of bgs) {
      expect(pngSize(resolve(root, thumbPath(m.key)))).toEqual({
        w: BG_THUMB.width,
        h: BG_THUMB.height,
      });
      expect(thumbUrlOrNull(m.key)).not.toBeNull();
      expect(pngSize(resolve(root, bgRasterPath(m.key)))).toEqual({
        w: m.width * BG_RASTER_SCALE,
        h: m.height * BG_RASTER_SCALE,
      });
      expect(Math.abs(BG_THUMB.width / BG_THUMB.height - m.width / m.height)).toBeLessThan(0.01);
    }
  });
});

describe('boot loading', () => {
  it('Boot rasterises no map background', () => {
    expect(bootSvgEntries(manifest).some(isBackground)).toBe(false);
    expect(bootSvgEntries(manifest, new Set()).some(isBackground)).toBe(false);
  });

  it('backgrounds rasterise at the play area size (1x), not 2x', () => {
    expect(BG_RASTER_SCALE).toBe(1);
    expect(thumbKey('bg-x')).toBe('thumb-bg-x');
  });
});

/** A texture manager / scene stand-in with just what the helpers touch. */
function fakeScene(keys: string[]) {
  const set = new Set(keys);
  const svgLoads: { key: string; w: number; h: number }[] = [];
  let started = 0;
  const handlers: ((k: string) => void)[] = [];
  const textures = {
    getTextureKeys: () => [...set],
    remove: (k: string) => set.delete(k),
    exists: (k: string) => set.has(k),
    on: (_e: string, f: (k: string) => void) => handlers.push(f),
    off: (_e: string, f: (k: string) => void) => {
      const i = handlers.indexOf(f);
      if (i >= 0) handlers.splice(i, 1);
    },
    add: (k: string) => {
      set.add(k);
      for (const h of [...handlers]) h(k);
    },
  };
  const shutdown: (() => void)[] = [];
  const failed: ((f: { key: string }) => void)[] = [];
  const completed: ((f: { key: string }) => void)[] = [];
  const complete = (): void => [...completed].forEach((fn) => fn({ key: '' }));
  const scene = {
    textures,
    events: { once: (_e: string, fn: () => void) => void shutdown.push(fn) },
    load: {
      on: (e: string, fn: (f: { key: string }) => void) =>
        void (e === 'complete' ? completed : failed).push(fn),
      off: (e: string, fn: (f: { key: string }) => void) => {
        const l = e === 'complete' ? completed : failed;
        l.splice(l.indexOf(fn), 1);
      },
      svg: (key: string, _url: string, o: { width: number; height: number }) =>
        svgLoads.push({ key, w: o.width, h: o.height }),
      start: () => started++,
    },
  };
  const fail = (key: string): void => [...failed].forEach((fn) => fn({ key }));
  const stop = (): void => shutdown.splice(0).forEach((fn) => fn());
  return { scene, set, svgLoads, started: () => started, handlers, fail, stop, failed, complete };
}

describe('backgroundSource', () => {
  it('production: every background is the pre-rasterised PNG', () => {
    for (const m of bgs) expect(backgroundSource(m.key, false)?.kind).toBe('image');
  });

  it('dev: the SVG at 1x, so an edited map shows before `npm run atlas`', () => {
    expect(backgroundSource('bg-dustfall-mine', true)).toMatchObject({
      kind: 'svg',
      width: 1280,
      height: 900,
    });
  });

  it('null for unknown or non-background keys', () => {
    expect(backgroundSource('bg-nowhere', false)).toBeNull();
    expect(backgroundSource('unit-spark', true)).toBeNull();
  });
});

describe('loadBackground / evictBackgrounds', () => {
  it('evicts every other background, keeps thumbnails and sprites', () => {
    const { scene, set } = fakeScene(['bg-a', 'bg-b', 'thumb-bg-a', 'unit-spark', '__atlas-0']);
    expect(evictBackgrounds(scene.textures, 'bg-b')).toBe(1);
    expect([...set].sort()).toEqual(['__atlas-0', 'bg-b', 'thumb-bg-a', 'unit-spark']);
  });

  it('ready at once when the texture exists', () => {
    const { scene, svgLoads } = fakeScene(['bg-dustfall-mine']);
    let n = 0;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(loadBackground(scene as any, 'bg-dustfall-mine', () => n++)).toBe('ready');
    expect(n).toBe(1);
    expect(svgLoads).toEqual([]);
  });

  it('loads a bundled background at 1280x900 and calls back when its texture lands', () => {
    const f = fakeScene(['bg-verdant-hollow']);
    let n = 0;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(loadBackground(f.scene as any, 'bg-dustfall-mine', () => n++)).toBe('loading');
    expect(f.set.has('bg-verdant-hollow')).toBe(false); // evicted
    expect(f.svgLoads).toEqual([{ key: 'bg-dustfall-mine', w: 1280, h: 900 }]);
    expect(f.started()).toBe(1);
    f.scene.textures.add('unit-x');
    expect(n).toBe(0);
    f.scene.textures.add('bg-dustfall-mine');
    expect(n).toBe(1);
    expect(f.handlers.length).toBe(0);
  });

  it('1.4.1: two calls in one scene share one download, and both hear about it', () => {
    const f = fakeScene([]);
    let n = 0;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const load = () => loadBackground(f.scene as any, 'bg-dustfall-mine', () => n++);
    expect(load()).toBe('loading');
    expect(load()).toBe('loading');
    expect(f.svgLoads).toHaveLength(1);
    f.scene.textures.add('bg-dustfall-mine');
    expect(n).toBe(2);
  });

  it('1.4.1: a failed download calls onError, and a later call (or scene run) loads again', () => {
    const f = fakeScene([]);
    let bad = 0;
    const load = () =>
      loadBackground(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        f.scene as any,
        'bg-dustfall-mine',
        () => undefined,
        () => bad++,
      );
    load();
    f.fail('unit-x');
    expect(bad).toBe(0);
    f.fail('bg-dustfall-mine');
    expect(bad).toBe(1);
    load();
    expect(f.svgLoads).toHaveLength(2);
    f.stop(); // scene shutdown drops the load
    expect(f.failed).toHaveLength(0);
    load();
    expect(f.svgLoads).toHaveLength(3);
  });

  it('1.4.1: an answer that is not an image tells every caller once (Game: init, then the veil)', () => {
    const f = fakeScene([]);
    let bad = 0;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    loadBackground(f.scene as any, 'bg-dustfall-mine', () => undefined); // init(): no onError
    loadBackground(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      f.scene as any,
      'bg-dustfall-mine',
      () => undefined,
      () => bad++,
    );
    f.complete();
    f.complete();
    expect(bad).toBe(1);
  });

  it('missing for a key with no bundled SVG', () => {
    const f = fakeScene([]);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(loadBackground(f.scene as any, 'bg-nowhere', () => undefined)).toBe('missing');
    expect(f.svgLoads).toEqual([]);
  });
});
