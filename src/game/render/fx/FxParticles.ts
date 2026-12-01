/**
 * P7-50 pooled particles for the FX spec renderers: one fixed ring of Images per layer
 * (`glow` = ADD blend on top, `debris` = normal blend under it), struct-of-arrays state, every
 * Image created up front (adding display objects mid-match re-sorts the display list). When a
 * ring is full the oldest particle is recycled; a per-frame budget caps the spammy sources.
 * G7-D2: only the rings of the current quality are created: a match that starts on Graphics
 * Low makes the Low-sized rings (48 + 16 Images, not 320 + 128); a switch to High grows them
 * once (one display-list re-sort), and a switch back keeps them, unused.
 *
 *   const p = new FxParticles(scene, low);
 *   p.begin(nowMs);                                   // once per frame, before emitting
 *   p.burst(IMPACT_RECIPES.spark[1], x, y, 0, 0xffd54a, 1, false);
 *   p.single(ref, x, y, angle, w, h, color, alpha, ms, grow, false); // one sprite (muzzles)
 *   p.update(nowMs);                                  // after emitting: moves and fades
 *
 * Headless test doubles without a canvas: everything is a no-op (`ready` false).
 */
import type Phaser from 'phaser';
import { BLEND_ADD } from './phaserConsts';
import { DEPTHS } from '../../config';
import { hash01 } from '../../views/fxMath';
import { curveAlpha, curveSize, recipeCount, recipeTint, travel } from './fxCurves';
import { ensureFx7Sheet, FX7_ASPECT, type FxTextureRef } from './fxSheet';
import { FX_TUNING, type ParticleRecipe } from './fxTuning';

const CURVE_LINEAR = 0;
const CURVE_POP = 1;
const CURVE_FLASH = 2;
const CURVES = ['linear', 'pop', 'flash'] as const;

/** One layer: a ring of Images plus their state columns. */
class Layer {
  readonly imgs: Phaser.GameObjects.Image[] = [];
  readonly active: Uint8Array;
  readonly start: Float64Array;
  readonly life: Float32Array;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly vx: Float32Array;
  readonly vy: Float32Array;
  readonly drag: Float32Array;
  readonly grav: Float32Array;
  readonly s0: Float32Array;
  readonly s1: Float32Array;
  readonly asp: Float32Array;
  readonly alpha: Float32Array;
  readonly rot: Float32Array;
  readonly spin: Float32Array;
  readonly curve: Uint8Array;
  readonly align: Uint8Array;
  next = 0;
  cap: number;

  constructor(
    readonly size: number,
    cap: number,
  ) {
    this.cap = cap;
    this.active = new Uint8Array(size);
    this.start = new Float64Array(size);
    this.life = new Float32Array(size);
    this.x = new Float32Array(size);
    this.y = new Float32Array(size);
    this.vx = new Float32Array(size);
    this.vy = new Float32Array(size);
    this.drag = new Float32Array(size);
    this.grav = new Float32Array(size);
    this.s0 = new Float32Array(size);
    this.s1 = new Float32Array(size);
    this.asp = new Float32Array(size);
    this.alpha = new Float32Array(size);
    this.rot = new Float32Array(size);
    this.spin = new Float32Array(size);
    this.curve = new Uint8Array(size);
    this.align = new Uint8Array(size);
  }

  take(): number {
    const i = this.next;
    this.next = (i + 1) % this.cap;
    return i;
  }

  kill(i: number): void {
    if (this.active[i] === 0) return;
    this.active[i] = 0;
    this.imgs[i]?.setVisible(false);
  }
}

export class FxParticles {
  private readonly glow: Layer;
  private readonly debris: Layer;
  private sheet: string | null;
  private readonly depthOf = new Map<Layer, number>();
  private now = 0;
  private budget = 0;
  private seed = 1;

  constructor(
    private readonly scene: Phaser.Scene,
    private reduced: boolean,
  ) {
    const P = FX_TUNING.particles;
    this.glow = new Layer(P.glow.high, reduced ? P.glow.low : P.glow.high);
    this.debris = new Layer(P.debris.high, reduced ? P.debris.low : P.debris.high);
    this.sheet = ensureFx7Sheet(scene);
    if (!this.sheet) return;
    this.depthOf.set(this.debris, DEPTHS.effects + P.debrisDepth);
    this.depthOf.set(this.glow, DEPTHS.effects + P.glowDepth);
    this.grow(this.debris);
    this.grow(this.glow);
  }

  /** G7-D2: create the Images of `layer` up to its current cap (never shrinks). */
  private grow(layer: Layer): void {
    if (!this.sheet) return;
    const depth = this.depthOf.get(layer) ?? DEPTHS.effects;
    const add = layer === this.glow;
    for (let i = layer.imgs.length; i < layer.cap; i++) {
      const im = this.scene.add
        .image(-200, -200, this.sheet, 'glow')
        .setDepth(depth)
        .setVisible(false);
      if (add) im.setBlendMode(BLEND_ADD);
      layer.imgs.push(im);
    }
  }

  /** Images created so far, both layers (tests / perf). */
  get created(): number {
    return this.glow.imgs.length + this.debris.imgs.length;
  }

  /** False in headless doubles (no canvas): every call is then a no-op. */
  get ready(): boolean {
    return this.sheet !== null;
  }

  get isReduced(): boolean {
    return this.reduced;
  }

  /** Graphics Low/High, live: smaller rings and budget on Low. */
  setReducedEffects(reduced: boolean): void {
    if (reduced === this.reduced) return;
    this.reduced = reduced;
    const P = FX_TUNING.particles;
    for (const [layer, spec] of [
      [this.glow, P.glow],
      [this.debris, P.debris],
    ] as const) {
      layer.cap = reduced ? spec.low : spec.high;
      layer.next = 0;
      for (let i = layer.cap; i < layer.size; i++) layer.kill(i);
      this.grow(layer); // G7-D2: High after a Low start creates the rest once
    }
  }

  /** Open a frame: refills the spawn budget. */
  begin(nowMs: number): void {
    this.now = nowMs;
    const B = FX_TUNING.particles.budget;
    this.budget = this.reduced ? B.low : B.high;
  }

  /** Live particles (tests, debug). */
  get live(): number {
    let n = 0;
    for (const l of [this.glow, this.debris]) for (let i = 0; i < l.cap; i++) n += l.active[i]!;
    return n;
  }

  /**
   * Emit one recipe at (x, y). `dirAngle` (rad) centres its spread cone; `color` is the colour
   * the recipe's 'spec' / 'light' / 'dark' modes start from; `scale` multiplies sizes, speeds and
   * offsets (the spec's impact size); `force` skips the per-frame budget (rare, important).
   * `delayMs` staggers the start. Returns how many were spawned.
   */
  burst(
    r: ParticleRecipe,
    x: number,
    y: number,
    dirAngle: number,
    color: number,
    scale: number,
    force: boolean,
    delayMs = 0,
  ): number {
    if (!this.sheet) return 0;
    const n = recipeCount(r.count, r.low, this.reduced);
    if (n === 0) return 0;
    const layer = r.additive ? this.glow : this.debris;
    const tint = recipeTint(r.color, color);
    const spread = (r.spreadDeg * Math.PI) / 180;
    const asp = FX7_ASPECT[r.frame];
    const curve = r.curve === 'pop' ? CURVE_POP : r.curve === 'flash' ? CURVE_FLASH : CURVE_LINEAR;
    let made = 0;
    for (let j = 0; j < n; j++) {
      if (!force) {
        if (this.budget <= 0) break;
        this.budget--;
      }
      const s = ++this.seed;
      const r1 = hash01(s * 1.13 + x * 0.37 + y * 0.71);
      const r2 = hash01(s * 2.71 + y * 0.13);
      const r3 = hash01(s * 0.57 + x * 0.29);
      const ang = dirAngle + (r1 - 0.5) * spread;
      const speed = (r.speedMin + (r.speedMax - r.speedMin) * r2) * scale;
      const off = r.offsetPx * scale * r3;
      const oa = r3 * 17.3;
      const i = layer.take();
      const im = layer.imgs[i]!;
      if (im.texture.key !== this.sheet) im.setTexture(this.sheet, r.frame);
      else im.setFrame(r.frame);
      im.setTint(tint);
      im.setVisible(false); // shown by update() once started
      layer.active[i] = 1;
      layer.start[i] = this.now + delayMs;
      layer.life[i] = r.lifeMs;
      layer.x[i] = x + Math.cos(oa) * off;
      layer.y[i] = y + Math.sin(oa) * off;
      layer.vx[i] = Math.cos(ang) * speed;
      layer.vy[i] = Math.sin(ang) * speed;
      layer.drag[i] = r.drag;
      layer.grav[i] = r.gravity * scale;
      layer.s0[i] = r.size0 * scale;
      layer.s1[i] = r.size1 * scale;
      layer.asp[i] = asp;
      layer.alpha[i] = r.alpha;
      layer.rot[i] = r.align ? ang : r1 * Math.PI * 2;
      layer.spin[i] = (r.spinDegPerSec * Math.PI) / 180;
      layer.curve[i] = curve;
      layer.align[i] = r.align ? 1 : 0;
      made++;
    }
    return made;
  }

  /**
   * One sprite that does not move: a muzzle flash, a shockwave. `ref` from `fxTexture`; `w`/`h`
   * the start size, `grow` the end size factor; it fades over `ms` ('flash' curve: quadratic).
   * `additive`: the glow layer (soft light) or the debris layer (solid, outlined art). `force`
   * skips the budget.
   */
  single(
    ref: FxTextureRef,
    x: number,
    y: number,
    angle: number,
    w: number,
    h: number,
    color: number,
    alpha: number,
    ms: number,
    grow: number,
    force: boolean,
    additive = true,
  ): boolean {
    if (!this.sheet) return false;
    if (!force) {
      if (this.budget <= 0) return false;
      this.budget--;
    }
    const layer = additive ? this.glow : this.debris;
    const i = layer.take();
    const im = layer.imgs[i]!;
    if (ref.frame !== undefined) {
      if (im.texture.key !== ref.key) im.setTexture(ref.key, ref.frame);
      else im.setFrame(ref.frame);
    } else im.setTexture(ref.key);
    im.setTint(color).setVisible(false);
    layer.active[i] = 1;
    layer.start[i] = this.now;
    layer.life[i] = ms;
    layer.x[i] = x;
    layer.y[i] = y;
    layer.vx[i] = 0;
    layer.vy[i] = 0;
    layer.drag[i] = 0;
    layer.grav[i] = 0;
    layer.s0[i] = w;
    layer.s1[i] = w * grow;
    layer.asp[i] = w / (h || 1);
    layer.alpha[i] = alpha;
    layer.rot[i] = angle;
    layer.spin[i] = 0;
    layer.curve[i] = CURVE_FLASH;
    layer.align[i] = 0;
    return true;
  }

  /** Move, size and fade every live particle; hide finished ones. Allocation-free. */
  update(nowMs: number): void {
    this.now = nowMs;
    if (!this.sheet) return;
    this.step(this.debris, nowMs);
    this.step(this.glow, nowMs);
  }

  private step(l: Layer, nowMs: number): void {
    for (let i = 0; i < l.cap; i++) {
      if (l.active[i] === 0) continue;
      const age = nowMs - l.start[i]!;
      const im = l.imgs[i]!;
      if (age < 0) {
        if (im.visible) im.setVisible(false);
        continue;
      }
      const t = age / l.life[i]!;
      if (t >= 1) {
        l.active[i] = 0;
        im.setVisible(false);
        continue;
      }
      const sec = age / 1000;
      const c = CURVES[l.curve[i]!]!;
      const k = curveSize(c, t);
      const size = l.s0[i]! + (l.s1[i]! - l.s0[i]!) * k;
      const vx = l.vx[i]!;
      const vy = l.vy[i]!;
      const g = l.grav[i]!;
      let rot = l.rot[i]! + l.spin[i]! * sec;
      if (l.align[i] === 1 && g !== 0) {
        // falling sparks turn with their path: v(t) = v0·e^(−drag·t) + g·t
        const e = Math.exp(-l.drag[i]! * sec);
        rot = Math.atan2(vy * e + g * sec, vx * e);
      }
      im.setPosition(
        l.x[i]! + travel(vx, sec, l.drag[i]!, 0),
        l.y[i]! + travel(vy, sec, l.drag[i]!, g),
      )
        .setDisplaySize(size, size / l.asp[i]!)
        .setRotation(rot)
        .setAlpha(l.alpha[i]! * curveAlpha(c, t));
      if (!im.visible) im.setVisible(true);
    }
  }

  /** Drop every particle (new world). */
  clear(): void {
    for (const l of [this.glow, this.debris]) for (let i = 0; i < l.size; i++) l.kill(i);
  }

  destroy(): void {
    for (const l of [this.glow, this.debris]) {
      for (const im of l.imgs) im.destroy();
      l.imgs.length = 0;
    }
  }
}
