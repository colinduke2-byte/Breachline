/**
 * P7-50 unit hit feedback: a white silhouette of the unit for ~2 frames whenever it takes a hit,
 * throttled per unit. G7-D1: a hit is an HP drop on the same layer, or a move to a layer with
 * less RBE (a pop into a child). A regrow or a heal up a layer is NOT a hit. The sim has no
 * per-hit event (only pops), so this diffs `world.units` frame to frame: a merge walk over the
 * id-ordered slots (units are stored in ascending id order and compacted stably), O(units),
 * allocation-free. Visual only; nothing is written to the sim.
 *
 * The flash copies UnitViews' geometry (texture of the layer, size, travel angle, flip) and is
 * drawn just above the units with a FILL tint, so it reads as the unit blinking white. Camo
 * units flash faintly; phased units do not flash. Graphics Low: on (it is the cheapest feedback)
 * but with fewer flashes per frame. Reduce motion: off (no flashes).
 *
 * G7-D1 photosensitivity (JUICE7.hit, PHOTO_SAFETY): at most one flash per unit per
 * `throttleMs` (400 ms, so < 3 Hz); the silhouette's alpha shrinks with the unit's size; bosses
 * never get a silhouette, only a soft rim tint just under their sprite (a thin lit edge).
 *
 *   const hits = new UnitHitFlash(scene, low);
 *   hits.setWorld(world);
 *   hits.draw(world, alpha, nowMs);   // after UnitViews.draw, once per frame
 */
import type Phaser from 'phaser';
import { TINT_FILL } from './phaserConsts';
import type { World } from '@sim/world';
import { MOD_CAMO, MOD_FLYING } from '@sim/masks';
import { DEPTHS, FEEL } from '../../config';
import { motionPrefs } from '../../ui/transitions';
import { VIEWS } from '../../views/viewsConfig';
import { JUICE7 } from './fxTuning';

const HALF_PI = Math.PI / 2;

export class UnitHitFlash {
  private ids: Float64Array<ArrayBuffer> = new Float64Array(256);
  private hp: Float64Array<ArrayBuffer> = new Float64Array(256);
  private type = new Int32Array(256);
  private last: Float64Array<ArrayBuffer> = new Float64Array(256);
  private n = 0;
  private keys: string[] = [];
  private sizes: number[] = [];
  /** G7-D1: RBE of each unit type (a child always has less than its parent). */
  private rbe: Float64Array = new Float64Array(0);
  private boss: Uint8Array = new Uint8Array(0);
  private readonly imgs: Phaser.GameObjects.Image[] = [];
  private readonly until: Float64Array;
  private next = 0;
  private readonly rims: Phaser.GameObjects.Image[] = [];
  private readonly rimStart: Float64Array;
  private nextRim = 0;
  /** Hits detected last frame (tests / debug). */
  hitsLastFrame = 0;
  /** Silhouette flashes / boss rims started since setWorld (tests / debug). */
  flashes = 0;
  rimFlashes = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private reduced: boolean,
  ) {
    const H = JUICE7.hit;
    this.until = new Float64Array(H.pool);
    this.growPool(); // G7-D2: a Low start creates only the Low-sized pool
    const R = H.rim;
    this.rimStart = new Float64Array(R.pool).fill(-Infinity);
    for (let i = 0; i < R.pool; i++) {
      this.rims.push(
        scene.add
          .image(-200, -200, '__MISSING')
          .setDepth(DEPTHS.units - 0.1)
          .setTint(R.color)
          .setTintMode(TINT_FILL)
          .setVisible(false),
      );
    }
  }

  setReducedEffects(reduced: boolean): void {
    this.reduced = reduced;
    this.growPool();
  }

  /** G7-D2: silhouette Images for the current quality (a third on Low); grows, never shrinks. */
  private growPool(): void {
    const H = JUICE7.hit;
    const want = this.reduced ? Math.ceil(H.pool / 3) : H.pool;
    for (let i = this.imgs.length; i < want; i++) {
      this.imgs.push(
        this.scene.add
          .image(-200, -200, '__MISSING')
          .setDepth(DEPTHS.units + 1.5)
          .setTint(0xffffff)
          .setTintMode(TINT_FILL)
          .setVisible(false),
      );
    }
  }

  /** Images created so far (tests / perf). */
  get created(): number {
    return this.imgs.length + this.rims.length;
  }

  setWorld(world: World): void {
    const tex = this.scene.textures;
    this.keys = world.content.units.map((u) =>
      tex.exists(u.def.visualKey) ? u.def.visualKey : '__MISSING',
    );
    this.sizes = world.content.units.map((u) => u.def.size * FEEL.unitDisplayPerSize);
    this.rbe = Float64Array.from(world.content.units, (u) => u.childRbe + u.def.hp + u.shieldRbe);
    this.boss = Uint8Array.from(world.content.units, (u) => (u.def.boss ? 1 : 0));
    this.n = 0;
    this.until.fill(0);
    this.rimStart.fill(-Infinity);
    this.flashes = this.rimFlashes = 0;
    for (const im of this.imgs) im.setVisible(false);
    for (const im of this.rims) im.setVisible(false);
  }

  draw(world: World, alpha: number, nowMs: number): void {
    const u = world.units;
    const count = u.count;
    if (count > this.ids.length) this.grow(count);
    const H = JUICE7.hit;
    const off = motionPrefs().reduce;
    const budget = this.reduced ? Math.ceil(H.maxPerFrame / 3) : H.maxPerFrame;
    let made = 0;
    let hits = 0;
    let j = 0;
    const oldN = this.n;
    for (let i = 0; i < count; i++) {
      const id = u.id[i]!;
      const hp = u.hp[i]!;
      const ty = u.type[i]!;
      while (j < oldN && this.ids[j]! < id) j++;
      let lastFlash = -Infinity;
      if (j < oldN && this.ids[j] === id) {
        lastFlash = this.last[j]!;
        const hit = u.alive[i] === 1 && isHit(hp, ty, this.hp[j]!, this.type[j]!, this.rbe);
        if (hit) {
          hits++;
          if (!off && made < budget && nowMs - lastFlash >= H.throttleMs && u.phased[i] !== 1) {
            this.flash(u, i, ty, alpha, nowMs);
            lastFlash = nowMs;
            made++;
          }
        }
        j++;
      }
      // in place: slot i <= j, and slots before j are never read again
      this.ids[i] = id;
      this.hp[i] = hp;
      this.type[i] = ty;
      this.last[i] = lastFlash;
    }
    this.n = count;
    this.hitsLastFrame = hits;
    for (let k = 0; k < this.imgs.length; k++) {
      const im = this.imgs[k]!;
      if (im.visible && nowMs >= this.until[k]!) im.setVisible(false);
    }
    const R = H.rim;
    for (let k = 0; k < this.rims.length; k++) {
      const im = this.rims[k]!;
      if (!im.visible) continue;
      const t = (nowMs - this.rimStart[k]!) / R.ms;
      if (t >= 1 || t < 0) im.setVisible(false);
      else im.setAlpha(R.alpha * (1 - t));
    }
  }

  private flash(u: World['units'], i: number, ty: number, alpha: number, nowMs: number): void {
    if (this.boss[ty] === 1) {
      this.rim(u, i, ty, alpha, nowMs);
      return;
    }
    const k = this.next;
    const im = this.imgs[k];
    if (!im) return;
    this.next = (k + 1) % this.imgs.length;
    this.flashes++;
    const mods = u.mods[i]!;
    const size = (this.sizes[ty] ?? 32) * (mods & MOD_FLYING ? VIEWS.overlay.flyingScale : 1);
    const px = u.prevX[i]!;
    const py = u.prevY[i]!;
    const dx = u.x[i]! - px;
    const dy = u.y[i]! - py;
    const a = dx * dx + dy * dy > 1e-6 ? Math.atan2(dy, dx) : 0;
    im.setTexture(this.keys[ty] ?? '__MISSING')
      .setPosition(px + dx * alpha, py + dy * alpha)
      .setDisplaySize(size, size)
      .setRotation(a)
      .setFlipY(a > HALF_PI || a < -HALF_PI)
      .setAlpha(hitFlashAlpha(size) * (mods & MOD_CAMO ? 0.35 : 1))
      .setVisible(true);
    this.until[k] = nowMs + JUICE7.hit.ms;
  }

  /** G7-D1: a boss's hit is a soft rim just under its sprite, never a full silhouette. */
  private rim(u: World['units'], i: number, ty: number, alpha: number, nowMs: number): void {
    const R = JUICE7.hit.rim;
    const k = this.nextRim;
    const im = this.rims[k];
    if (!im) return;
    this.nextRim = (k + 1) % this.rims.length;
    this.rimFlashes++;
    const mods = u.mods[i]!;
    const size = (this.sizes[ty] ?? 32) * (mods & MOD_FLYING ? VIEWS.overlay.flyingScale : 1);
    const px = u.prevX[i]!;
    const py = u.prevY[i]!;
    const dx = u.x[i]! - px;
    const dy = u.y[i]! - py;
    const a = dx * dx + dy * dy > 1e-6 ? Math.atan2(dy, dx) : 0;
    const depth = mods & MOD_FLYING ? DEPTHS.units + 0.9 : DEPTHS.units - 0.1;
    if (im.depth !== depth) im.setDepth(depth);
    im.setTexture(this.keys[ty] ?? '__MISSING')
      .setPosition(px + dx * alpha, py + dy * alpha)
      .setDisplaySize(size * R.scale, size * R.scale)
      .setRotation(a)
      .setFlipY(a > HALF_PI || a < -HALF_PI)
      .setAlpha(R.alpha * (mods & MOD_CAMO ? 0.35 : 1))
      .setVisible(true);
    this.rimStart[k] = nowMs;
  }

  private grow(n: number): void {
    let cap = this.ids.length;
    while (cap < n) cap *= 2;
    const f = (a: Float64Array): Float64Array<ArrayBuffer> => {
      const b = new Float64Array(cap);
      b.set(a);
      return b;
    };
    this.ids = f(this.ids);
    this.hp = f(this.hp);
    this.last = f(this.last);
    const t = new Int32Array(cap);
    t.set(this.type);
    this.type = t;
  }

  destroy(): void {
    for (const im of this.imgs) im.destroy();
    for (const im of this.rims) im.destroy();
    this.imgs.length = 0;
    this.rims.length = 0;
  }
}

/**
 * G7-D1: did a unit slot take a hit since last frame? Same layer: its HP dropped. Other layer:
 * only a move DOWN (less RBE: a pop into a child). A regrow or heal up a layer is not a hit.
 */
export function isHit(
  hp: number,
  type: number,
  prevHp: number,
  prevType: number,
  rbe: ArrayLike<number>,
): boolean {
  if (type === prevType) return hp < prevHp;
  return (rbe[type] ?? 0) < (rbe[prevType] ?? 0);
}

/** G7-D1: silhouette alpha for a unit drawn `sizePx` wide (smaller for big units). */
export function hitFlashAlpha(sizePx: number): number {
  const H = JUICE7.hit;
  if (sizePx <= H.alphaRefPx) return H.alpha;
  return Math.max(H.alphaMin, (H.alpha * H.alphaRefPx) / sizePx);
}
