/**
 * Asset loading (P1-06; atlas P4-02). The entry list lives in `entries.ts` (re-exported here).
 *
 * `preloadAll` loads the packed 2x texture atlas (`assets/atlas/`, built by `npm run atlas`) and
 * then registers every atlas frame as its OWN texture key (`registerAtlasAliases`), so all code
 * keeps using plain keys (`add.image(x, y, 'unit-spark')`, `setTexture(key)`,
 * `textures.exists(key)`) while every sprite shares a few GPU textures and batches. Entries that
 * are not in the atlas (map backgrounds, or new art before `npm run atlas`) load as single SVGs.
 */
import type Phaser from 'phaser';
import atlasJson from '../../../assets/atlas/atlas.json';
import { inAtlas, manifest, SVG_RASTER_SCALE, type AssetEntry } from './entries';

export { inAtlas, manifest, SVG_RASTER_SCALE, type AssetEntry };

export const manifestKeys: readonly string[] = manifest.map((m) => m.key);

/**
 * Single-SVG URLs. Production bundles only the map backgrounds (everything else is in the atlas,
 * which tests/assets/atlas.test.ts keeps current); dev and tests can reach every SVG, so new art
 * shows up before `npm run atlas`. The DEV branch is dropped from production builds.
 */
const bgUrls = import.meta.glob('../../../assets/svg/maps/*.svg', {
  query: '?url',
  import: 'default',
  eager: true,
}) as Record<string, string>;
const devUrls: Record<string, string> = import.meta.env.DEV
  ? (import.meta.glob('../../../assets/svg/**/*.svg', {
      query: '?url',
      import: 'default',
      eager: true,
    }) as Record<string, string>)
  : {};

/** Maps a repo-relative asset path to a URL the bundler serves, or null when not bundled. */
export function assetUrlOrNull(path: string): string | null {
  const url = bgUrls[`../../../${path}`] ?? devUrls[`../../../${path}`];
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

/**
 * Queue every asset on the scene's loader (call from `preload`): the atlas pages, then single SVGs
 * for whatever the atlas lacks. Frame aliases are registered on the loader's POST_PROCESS, i.e.
 * before the scene's `create` runs.
 */
export function preloadAll(scene: Phaser.Scene): void {
  atlas.pages.forEach((p, i) => {
    if (scene.textures.exists(atlasPageKey(i))) return;
    scene.load.atlas(atlasPageKey(i), atlasPageUrl(p.image), { frames: p.frames });
  });
  for (const m of singleSvgEntries()) {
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
