/**
 * Static Graphics baking (P4-02 perf).
 *
 * Phaser's WebGL renderer re-tessellates every Graphics path on EVERY frame (rounded rects are
 * arcs → earcut). The HUD is built from ~25 Graphics with ~4,000 commands that only change when a
 * section is rebuilt, which made Graphics the biggest JS cost of a frame. `bakeTree(scene, root)`
 * replaces each eligible Graphics under `root` with an Image of a canvas texture drawn once by
 * Phaser's own canvas Graphics renderer (antialiased paths).
 *
 * Rules (builders: follow these when adding HUD art):
 * - Only bake Graphics nobody redraws later. A Graphics you keep a reference to and `clear()` /
 *   redraw (cooldown sweeps, range circles, bars updated per frame) must NOT be under a baked root,
 *   or must be marked `g.setData(NO_BAKE, true)`.
 * - Not baked (left as Graphics): gradients, transforms inside the path (translate/scale/rotate),
 *   a scaled or rotated Graphics, an interactive Graphics, an empty one.
 * - Textures are cached by content (command buffer + offset), so rebuilding a section with the
 *   same look reuses the texture; unused textures are evicted LRU beyond `IDLE_CACHE`.
 */
import Phaser from 'phaser';
import { bakeKey, graphicsBounds, pixelRect } from './bakeMath';

export { bakeKey, graphicsBounds, pixelRect, type Bounds } from './bakeMath';

/** Set this data key on a Graphics to keep it live (it is redrawn after the section build). */
export const NO_BAKE = 'noBake';

/** Unreferenced baked textures kept for reuse before eviction. */
const IDLE_CACHE = 96;

interface CacheEntry {
  refs: number;
  /** Order stamp for LRU eviction (when refs reach 0). */
  idleAt: number;
}

const caches = new WeakMap<Phaser.Textures.TextureManager, Map<string, CacheEntry>>();
let stamp = 0;

function cacheFor(textures: Phaser.Textures.TextureManager): Map<string, CacheEntry> {
  let c = caches.get(textures);
  if (!c) {
    c = new Map();
    caches.set(textures, c);
  }
  return c;
}

function release(textures: Phaser.Textures.TextureManager, key: string): void {
  const cache = cacheFor(textures);
  const e = cache.get(key);
  if (!e) return;
  e.refs--;
  if (e.refs > 0) return;
  e.idleAt = ++stamp;
  let idle = 0;
  for (const v of cache.values()) if (v.refs <= 0) idle++;
  while (idle > IDLE_CACHE) {
    let oldKey: string | null = null;
    let oldAt = Infinity;
    for (const [k, v] of cache) {
      if (v.refs <= 0 && v.idleAt < oldAt) {
        oldAt = v.idleAt;
        oldKey = k;
      }
    }
    if (oldKey === null) break;
    cache.delete(oldKey);
    if (textures.exists(oldKey)) textures.remove(oldKey);
    idle--;
  }
}

function canBake(g: Phaser.GameObjects.Graphics): boolean {
  return (
    g.active &&
    !g.input &&
    g.getData(NO_BAKE) !== true &&
    g.scaleX === 1 &&
    g.scaleY === 1 &&
    g.rotation === 0 &&
    g.commandBuffer.length > 0
  );
}

/**
 * Replaces one Graphics with a baked Image at the same place in its parent (container or scene
 * display list): same position, depth, alpha, visibility, scroll factor and blend mode. The
 * Graphics is destroyed. Returns the Image, or null when the Graphics is not eligible.
 */
export function bakeGraphics(
  scene: Phaser.Scene,
  g: Phaser.GameObjects.Graphics,
): Phaser.GameObjects.Image | null {
  if (!canBake(g)) return null;
  const cmds = g.commandBuffer as unknown[];
  const b = graphicsBounds(cmds);
  if (!b) return null;
  const r = pixelRect(b);
  const textures = scene.textures;
  const key = bakeKey(cmds, r.x, r.y);
  const cache = cacheFor(textures);
  let entry = cache.get(key);
  if (!entry || !textures.exists(key)) {
    const tex = textures.createCanvas(key, r.w, r.h);
    if (!tex) return null;
    const ctx = tex.getContext();
    const cam = Phaser.GameObjects.Graphics.TargetCamera;
    cam.setScene(scene);
    cam.setViewport(0, 0, r.w, r.h);
    // Phaser 4's TargetCamera keeps identity matrices (its scroll is ignored), so the Graphics
    // itself is moved for the draw: local (r.x, r.y) lands on canvas (0, 0).
    const keep = { x: g.x, y: g.y, a: g.alpha, sx: g.scrollFactorX, sy: g.scrollFactorY };
    g.setPosition(-r.x, -r.y).setAlpha(1).setScrollFactor(1);
    cam.scrollX = 0;
    cam.scrollY = 0;
    (
      g as unknown as {
        renderCanvas: (...a: unknown[]) => void;
      }
    ).renderCanvas(scene.sys.game.renderer, g, cam, null, ctx, false);
    g.setPosition(keep.x, keep.y).setAlpha(keep.a).setScrollFactor(keep.sx, keep.sy);
    tex.refresh();
    entry = { refs: 0, idleAt: 0 };
    cache.set(key, entry);
  }
  entry.refs++;
  const img = new Phaser.GameObjects.Image(scene, g.x + r.x, g.y + r.y, key);
  img
    .setOrigin(0, 0)
    .setAlpha(g.alpha)
    .setVisible(g.visible)
    .setDepth(g.depth)
    .setScrollFactor(g.scrollFactorX, g.scrollFactorY)
    .setBlendMode(g.blendMode);
  img.once(Phaser.GameObjects.Events.DESTROY, () => release(textures, key));
  const parent = g.parentContainer;
  if (parent) {
    const at = parent.getIndex(g);
    parent.addAt(img, at);
  } else {
    const list = scene.children;
    list.addAt(img, list.getIndex(g));
  }
  g.destroy();
  return img;
}

/** Bakes every eligible Graphics in `root` (a container, recursively, or a lone Graphics). */
export function bakeTree(
  scene: Phaser.Scene,
  root: Phaser.GameObjects.Container | Phaser.GameObjects.Graphics,
): number {
  if (root instanceof Phaser.GameObjects.Graphics) return bakeGraphics(scene, root) ? 1 : 0;
  let n = 0;
  // Copy: baking swaps children in place.
  for (const child of [...root.list]) {
    if (child instanceof Phaser.GameObjects.Container) n += bakeTree(scene, child);
    else if (child instanceof Phaser.GameObjects.Graphics && bakeGraphics(scene, child)) n++;
  }
  return n;
}
