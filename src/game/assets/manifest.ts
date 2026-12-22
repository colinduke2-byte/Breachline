/**
 * Asset loading (P1-06; atlas P4-02). The entry list lives in `entries.ts` (re-exported here).
 *
 * `preloadAll` loads the packed 2x texture atlas (`assets/atlas/`, built by `npm run atlas`) and
 * then registers every atlas frame as its OWN texture key (`registerAtlasAliases`), so all code
 * keeps using plain keys (`add.image(x, y, 'unit-spark')`, `setTexture(key)`,
 * `textures.exists(key)`) while every sprite shares a few GPU textures and batches. New art
 * missing from a stale atlas loads as a single SVG.
 *
 * G7 F8: map backgrounds are NOT loaded at boot (seven 200-450 KB SVGs cost ~4.8 s of a 6.1 s
 * boot). Boot loads their small pre-rasterised thumbnails (`thumbKey`, for Map Select) and the
 * Game scene loads the one background its map needs with `loadBackground`.
 */
import type Phaser from 'phaser';
import atlasJson from '../../../assets/atlas/atlas.json';
import {
  BG_RASTER_SCALE,
  BG_THUMB,
  bgRasterPath,
  inAtlas,
  isBackground,
  manifest,
  SVG_RASTER_SCALE,
  thumbKey,
  thumbPath,
  type AssetEntry,
} from './entries';

export {
  BG_RASTER_SCALE,
  BG_THUMB,
  bgRasterPath,
  inAtlas,
  isBackground,
  manifest,
  SVG_RASTER_SCALE,
  thumbKey,
  thumbPath,
  type AssetEntry,
};

export const manifestKeys: readonly string[] = manifest.map((m) => m.key);

/**
 * Single-SVG URLs, dev only: dev and tests can reach every SVG, so new art (and an edited map)
 * shows up before `npm run atlas`. Production bundles no SVG at all (sprites are in the atlas,
 * map backgrounds are pre-rasterised PNGs, G7 F8). The DEV branch is dropped from production builds.
 */
const devUrls: Record<string, string> = import.meta.env.DEV ? await loadDevUrls() : {};

/**
 * The dev SVG URLs. A lazy glob behind the DEV check: an eager glob's hoisted `?url` imports made
 * the production build emit (and precache) every SVG even though the branch was dead (G7 F8).
 */
async function loadDevUrls(): Promise<Record<string, string>> {
  const lazy = import.meta.glob<string>('../../../assets/svg/**/*.svg', {
    query: '?url',
    import: 'default',
  });
  const out: Record<string, string> = {};
  await Promise.all(Object.entries(lazy).map(async ([k, f]) => (out[k] = await f())));
  return out;
}

/** G7 F8: the pre-rasterised map backgrounds (`npm run atlas`), keyed by repo-relative path. */
const rasterUrls = import.meta.glob('../../../assets/thumbs/full/*.png', {
  query: '?url',
  import: 'default',
  eager: true,
}) as Record<string, string>;

/** Maps a repo-relative asset path to a URL the bundler serves, or null when not bundled. */
export function assetUrlOrNull(path: string): string | null {
  const url = devUrls[`../../../${path}`];
  return url === undefined ? null : toLoadableUrl(url);
}

export function assetUrl(path: string): string {
  const url = assetUrlOrNull(path);
  if (url === null) throw new Error(`asset not bundled: ${path}`);
  return url;
}

/**
 * Production builds inline small SVGs as URL-encoded data URIs (`data:image/svg+xml,%3csvg…`).
 * Phaser's loader assumes every `data:` URI is base64 and calls `atob` on it, which throws.
 * Re-encode such URIs as base64 (UTF-8 safe). Other URLs pass through unchanged.
 */
export function toLoadableUrl(url: string): string {
  if (!url.startsWith('data:')) return url;
  const comma = url.indexOf(',');
  const meta = url.slice(5, comma);
  if (meta.endsWith(';base64')) return url;
  const text = decodeURIComponent(url.slice(comma + 1));
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i] as number);
  return `data:${meta || 'text/plain'};base64,${btoa(bin)}`;
}

/** G7 F8: the single-SVG loads Boot makes: `singleSvgEntries` minus the map backgrounds. Pure. */
export function bootSvgEntries(
  entries: readonly AssetEntry[] = manifest,
  keys: ReadonlySet<string> = atlasKeys(),
): AssetEntry[] {
  return singleSvgEntries(entries, keys).filter((m) => !isBackground(m));
}

/** One atlas page as written by tools/build-atlas.ts (Phaser JSON-hash frames). */
export interface AtlasPage {
  image: string;
  width: number;
  height: number;
  frames: Record<string, { frame: { x: number; y: number; w: number; h: number } }>;
}

export interface AtlasFile {
  version: number;
  scale: number;
  hash: string;
  pages: AtlasPage[];
}

/** `Phaser.Loader.Events.POST_PROCESS` (a literal so this module stays importable in Node tests). */
const LOADER_POST_PROCESS = 'postprocess';

export const atlas = atlasJson as unknown as AtlasFile;

/** Texture key of atlas page `i` (the page itself; game code uses the per-frame alias keys). */
export const atlasPageKey = (i: number): string => `__atlas-${i}`;

const pageUrls = import.meta.glob('../../../assets/atlas/*.png', {
  query: '?url',
  import: 'default',
  eager: true,
}) as Record<string, string>;

function atlasPageUrl(image: string): string {
  const url = pageUrls[`../../../assets/atlas/${image}`];
  if (url === undefined) throw new Error(`atlas page not bundled: ${image}`);
  return toLoadableUrl(url);
}

/** Keys found in the atlas JSON (frames that will be aliased after load). */
export function atlasKeys(file: AtlasFile = atlas): Set<string> {
  const out = new Set<string>();
  for (const p of file.pages) for (const k of Object.keys(p.frames)) out.add(k);
  return out;
}

/**
 * Manifest entries that still load as single SVGs: everything outside the atlas (backgrounds)
 * plus atlas entries missing from a stale atlas JSON. Pure (tested).
 */
export function singleSvgEntries(
  entries: readonly AssetEntry[] = manifest,
  keys: ReadonlySet<string> = atlasKeys(),
): AssetEntry[] {
  return entries.filter((m) => !inAtlas(m) || !keys.has(m.key));
}

/** G7 F8: the committed map thumbnails (`npm run atlas`), keyed by repo-relative path. */
const thumbUrls = import.meta.glob('../../../assets/thumbs/*.png', {
  query: '?url',
  import: 'default',
  eager: true,
}) as Record<string, string>;

/** URL of a background's thumbnail, or null when `npm run atlas` has not made one yet. */
export function thumbUrlOrNull(bgKey: string): string | null {
  const url = thumbUrls[`../../../${thumbPath(bgKey)}`];
  return url === undefined ? null : toLoadableUrl(url);
}

/**
 * Queue every boot asset on the scene's loader (call from `preload`): the atlas pages, single SVGs
 * for whatever the atlas lacks, and the map thumbnails. Map backgrounds are skipped (G7 F8, see
 * `loadBackground`). Frame aliases are registered on the loader's POST_PROCESS, i.e. before the
 * scene's `create` runs.
 */
export function preloadAll(scene: Phaser.Scene): void {
  atlas.pages.forEach((p, i) => {
    if (scene.textures.exists(atlasPageKey(i))) return;
    scene.load.atlas(atlasPageKey(i), atlasPageUrl(p.image), { frames: p.frames });
  });
  for (const m of manifest) {
    if (!isBackground(m)) continue;
    const key = thumbKey(m.key);
    const url = thumbUrlOrNull(m.key);
    if (url !== null && !scene.textures.exists(key)) scene.load.image(key, url);
  }
  for (const m of bootSvgEntries()) {
    if (scene.textures.exists(m.key)) continue;
    const url = assetUrlOrNull(m.path);
    if (url === null) {
      console.warn(`asset ${m.key} is not in the atlas: run \`npm run atlas\``);
      continue;
    }
    scene.load.svg(m.key, url, {
      width: m.width * SVG_RASTER_SCALE,
      height: m.height * SVG_RASTER_SCALE,
    });
  }
  scene.load.once(LOADER_POST_PROCESS, () => registerAtlasAliases(scene.textures));
}

/**
 * Registers each frame of each loaded atlas page as a texture of its own (key = frame name) that
 * SHARES the page's TextureSource (same GPU texture, so sprites still batch). The alias has one
 * frame, `__BASE`, covering the frame's rect, so `add.image(x, y, key)` draws exactly that frame
 * at the same 2x size the single-SVG load produced. Keys that already exist (a single-SVG load)
 * are left alone. Idempotent. Do not `textures.remove()` an alias: it would destroy the shared
 * page source.
 */
export function registerAtlasAliases(textures: Phaser.Textures.TextureManager): number {
  let n = 0;
  atlas.pages.forEach((p, i) => {
    const page = textures.exists(atlasPageKey(i)) ? textures.get(atlasPageKey(i)) : null;
    const source = page?.source[0];
    if (!page || !source) return;
    for (const [key, f] of Object.entries(p.frames)) {
      if (textures.exists(key)) continue;
      const tex = textures.create(key, [], f.frame.w, f.frame.h);
      if (!tex) continue;
      tex.source.push(source);
      tex.add('__BASE', 0, f.frame.x, f.frame.y, f.frame.w, f.frame.h);
      n++;
    }
  });
  return n;
}

/**
 * G7 F8: loads one map background (if needed) on the scene's loader and calls `onReady` once its
 * texture exists. The SVG is rasterised at `BG_RASTER_SCALE` (1280x900, the play area's size in
 * canvas pixels) or decoded from its pre-rasterised PNG (`backgroundSource`). Other `bg-*` textures are removed first, so at most one background (4.6 MB)
 * stays resident. Returns `'ready'` when the texture already exists (`onReady` has run),
 * `'loading'` when a load was started, or `'missing'` when the key has no bundled SVG (test maps;
 * `onReady` never runs). A second call while the scene is already loading the key shares that load
 * (Game asks in init() and again in create()). `onError` runs if the download fails.
 *
 * @example
 *   // Game.create: draw a veil, then swap the art in when it lands.
 *   const state = loadBackground(this, map.backgroundKey, () => this.showBackground(key));
 *   if (state === 'loading') this.showVeil();
 */
export function loadBackground(
  scene: Phaser.Scene,
  key: string,
  onReady: () => void,
  onError?: () => void,
): 'ready' | 'loading' | 'missing' {
  evictBackgrounds(scene.textures, key);
  if (scene.textures.exists(key)) {
    onReady();
    return 'ready';
  }
  const src = backgroundSource(key);
  if (src === null) return 'missing';
  let settled = false; // per call: every caller hears about its load exactly once
  const onAdd = (added: string): void => {
    if (added !== key) return;
    settled = true;
    scene.textures.off(TEXTURE_ADD, onAdd);
    backgroundLoads.get(scene)?.delete(key);
    onReady();
  };
  scene.textures.on(TEXTURE_ADD, onAdd);
  let pending = backgroundLoads.get(scene);
  if (!pending) backgroundLoads.set(scene, (pending = new Set()));
  const loads = pending;
  const onFail = (file: { key: string }): void => {
    if (file.key !== key || settled) return;
    settled = true;
    loads.delete(key);
    onError?.();
  };
  // an answer that is not an image ends the load with no 'loaderror'
  const onComplete = (): void => {
    if (!scene.textures.exists(key)) onFail({ key });
  };
  scene.load.on(LOAD_ERROR, onFail);
  scene.load.on(LOAD_COMPLETE, onComplete);
  scene.events.once(SCENE_SHUTDOWN, () => {
    scene.textures.off(TEXTURE_ADD, onAdd);
    scene.load.off(LOAD_ERROR, onFail);
    scene.load.off(LOAD_COMPLETE, onComplete);
    loads.clear();
  });
  if (loads.has(key)) return 'loading';
  loads.add(key);
  if (src.kind === 'image') scene.load.image(key, src.url);
  else scene.load.svg(key, src.url, { width: src.width, height: src.height });
  scene.load.start();
  return 'loading';
}

/**
 * G7 F8: where a background comes from. Production: the pre-rasterised PNG (a decode, tens of ms).
 * Dev (`preferSvg`): the SVG itself at `BG_RASTER_SCALE`, so an edited map shows before
 * `npm run atlas`; the PNG when the SVG is not reachable. Null for a key with neither (test maps).
 */
export function backgroundSource(
  key: string,
  preferSvg: boolean = import.meta.env.DEV,
):
  | { kind: 'image'; url: string }
  | { kind: 'svg'; url: string; width: number; height: number }
  | null {
  const entry = manifest.find((m) => m.key === key && isBackground(m));
  if (!entry) return null;
  const svg = preferSvg ? assetUrlOrNull(entry.path) : null;
  if (svg !== null) {
    return {
      kind: 'svg',
      url: svg,
      width: entry.width * BG_RASTER_SCALE,
      height: entry.height * BG_RASTER_SCALE,
    };
  }
  const png = rasterUrls[`../../../${bgRasterPath(key)}`];
  return png === undefined ? null : { kind: 'image', url: toLoadableUrl(png) };
}

/** `Phaser.Textures.Events.ADD` / `Phaser.Scenes.Events.SHUTDOWN` as literals (Node-importable). */
const TEXTURE_ADD = 'addtexture';
const SCENE_SHUTDOWN = 'shutdown';
/** `Phaser.Loader.Events.FILE_LOAD_ERROR`. */
const LOAD_ERROR = 'loaderror';
/** `Phaser.Loader.Events.COMPLETE`. */
const LOAD_COMPLETE = 'complete';

/** Backgrounds each scene is loading right now (cleared at its shutdown). */
const backgroundLoads = new WeakMap<Phaser.Scene, Set<string>>();

/** G7 F8: removes every loaded `bg-*` texture except `keep`. Returns how many were removed. */
export function evictBackgrounds(
  textures: { getTextureKeys(): string[]; remove(key: string): unknown },
  keep: string,
): number {
  let n = 0;
  for (const k of textures.getTextureKeys()) {
    if (k === keep || !isBackground({ key: k })) continue;
    textures.remove(k);
    n++;
  }
  return n;
}
