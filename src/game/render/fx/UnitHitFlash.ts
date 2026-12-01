/**
 * P7-50 unit hit feedback: a white silhouette of the unit for ~2 frames whenever it takes a hit
 * (its HP dropped or its layer changed since the last frame), throttled per unit. The sim has no
 * per-hit event (only pops), so this diffs `world.units` frame to frame: a merge walk over the
 * id-ordered slots (units are stored in ascending id order and compacted stably), O(units),
 * allocation-free. Visual only; nothing is written to the sim.
 *
 * The flash copies UnitViews' geometry (texture of the layer, size, travel angle, flip) and is
 * drawn just above the units with a FILL tint, so it reads as the unit blinking white. Camo
 * units flash faintly; phased units do not flash. Graphics Low: on (it is the cheapest feedback)
 * but with fewer flashes per frame. Reduce motion: off (no flashes).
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
  private readonly imgs: Phaser.GameObjects.Image[] = [];
  private readonly until: Float64Array;
  private next = 0;
  /** Hits detected last frame (tests / debug). */
  hitsLastFrame = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private reduced: boolean,
  ) {
    const H = JUICE7.hit;
    this.until = new Float64Array(H.pool);
    for (let i = 0; i < H.pool; i++) {
      this.imgs.push(
        scene.add
          .image(-200, -200, '__MISSING')
          .setDepth(DEPTHS.units + 1.5)
          .setTint(0xffffff)
          .setTintMode(TINT_FILL)
          .setVisible(false),
      );
    }
  }

  setReducedEffects(reduced: boolean): void {
    this.reduced = reduced;
  }

  setWorld(world: World): void {
    const tex = this.scene.textures;
    this.keys = world.content.units.map((u) =>
      tex.exists(u.def.visualKey) ? u.def.visualKey : '__MISSING',
    );
    this.sizes = world.content.units.map((u) => u.def.size * FEEL.unitDisplayPerSize);
    this.n = 0;
    this.until.fill(0);
    for (const im of this.imgs) im.setVisible(false);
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
        const hit = u.alive[i] === 1 && (hp < this.hp[j]! || ty !== this.type[j]);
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
  }

  private flash(u: World['units'], i: number, ty: number, alpha: number, nowMs: number): void {
    const k = this.next;
    const im = this.imgs[k];
    if (!im) return;
    this.next = (k + 1) % this.imgs.length;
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
      .setAlpha(JUICE7.hit.alpha * (mods & MOD_CAMO ? 0.35 : 1))
      .setVisible(true);
    this.until[k] = nowMs + JUICE7.hit.ms;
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
    this.imgs.length = 0;
  }
}
