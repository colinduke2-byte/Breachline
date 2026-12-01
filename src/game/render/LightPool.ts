/**
 * P7-00: pooled additive light flashes, the base every 7B per-tower FX builds on.
 *
 * One baked white radial-falloff texture, one additive Image per slot (created up front, so a
 * busy round never adds display objects), driven by `LightSlots` (ring with oldest-recycle and a
 * per-frame spawn budget). Graphics Low shrinks the ring to `RENDER.lights.capLow` and the budget
 * to `budgetLow`; callers should only send `low: true` kinds there (CombatLights does).
 * Reduce motion halves the peak and stops the radius growth.
 *
 * Usage (see CombatLights):
 *   const lights = new LightPool(scene);
 *   lights.flash(x, y, 0x4fd8ff, 'muzzle');          // any time (event handlers too)
 *   lights.update(scene.time.now);                    // once per frame
 *   lights.setLow(true); lights.setReduceMotion(true);
 *
 * Light colours come from `towerAccent` (render/towerStyle.ts) or a unit's `layerColor`.
 */
import type Phaser from 'phaser';
import { LightSlots, type LightSample } from './lightSlots';
import { RENDER, type LightKind } from './renderConfig';

const L = RENDER.lights;

/** Phaser.BlendModes.ADD (a value import of Phaser would keep this module out of unit tests). */
const BLEND_ADD = 1;

/** Bake the light texture once (no-op without a canvas, e.g. in unit tests). */
export function ensureLightTexture(scene: Phaser.Scene): boolean {
  const tex = scene.textures;
  if (tex.exists(L.textureKey)) return true;
  if (typeof tex.createCanvas !== 'function') return false;
  const c = tex.createCanvas(L.textureKey, L.texSize, L.texSize);
  const ctx = c?.getContext();
  if (!c || !ctx) return false;
  const r = L.texSize / 2;
  const g = ctx.createRadialGradient(r, r, 0, r, r, r);
  // a hot core and a long soft falloff (reads as light, not as a disc)
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.18, 'rgba(255,255,255,0.75)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.28)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, L.texSize, L.texSize);
  c.refresh();
  return true;
}

export class LightPool {
  private readonly slots = new LightSlots(L.capHigh, L.attack, L.grow);
  private readonly imgs: Phaser.GameObjects.Image[] = [];
  private readonly shown: Uint8Array;
  private readonly tint: Int32Array;
  private readonly out: LightSample = { alpha: 0, radius: 0 };
  private readonly ok: boolean;
  private low = false;
  private reduce = false;
  private now = 0;
  /** Lights drawn last frame (debug / tests). */
  drawn = 0;

  constructor(private readonly scene: Phaser.Scene) {
    this.ok = ensureLightTexture(scene);
    this.shown = new Uint8Array(L.capHigh);
    this.tint = new Int32Array(L.capHigh).fill(-1);
    if (!this.ok) return;
    for (let i = 0; i < L.capHigh; i++) {
      this.imgs.push(
        scene.add
          .image(-200, -200, L.textureKey)
          .setBlendMode(BLEND_ADD)
          .setDepth(L.depth)
          .setVisible(false),
      );
    }
  }

  /** Graphics Low: a small ring and budget (callers send only `low` kinds). */
  setLow(low: boolean): void {
    this.low = low;
    this.slots.setLimit(low ? L.capLow : L.capHigh);
  }

  setReduceMotion(on: boolean): void {
    this.reduce = on;
  }

  get isLow(): boolean {
    return this.low;
  }

  /**
   * Start a light of `kind` at (x, y) in `color` (0xRRGGBB). `scale` multiplies the kind's
   * radius. Returns false when dropped (budget, Low, no texture).
   */
  flash(x: number, y: number, color: number, kind: LightKind, scale = 1, force = false): boolean {
    if (!this.ok) return false;
    const k = L.kinds[kind];
    if (this.low && !k.low) return false;
    const peak = this.reduce ? k.peak * L.reduceAlpha : k.peak;
    return this.slots.spawn(this.now, x, y, k.radius * scale, color, k.lifeMs, peak, force) >= 0;
  }

  /** Advance and draw every light; also opens the next frame's spawn budget. */
  update(now: number): void {
    this.now = now;
    this.slots.beginFrame(this.low ? L.budgetLow : L.budgetHigh);
    if (!this.ok) return;
    const s = this.slots;
    const out = this.out;
    let n = 0;
    for (let i = 0; i < L.capHigh; i++) {
      const im = this.imgs[i] as Phaser.GameObjects.Image;
      if (!s.sample(i, now, out, !this.reduce) || out.alpha <= 0.004) {
        if (this.shown[i] === 1) {
          im.setVisible(false);
          this.shown[i] = 0;
        }
        continue;
      }
      n++;
      if (this.shown[i] === 0) {
        im.setVisible(true);
        this.shown[i] = 1;
      }
      const d = out.radius * 2;
      im.setPosition(s.x[i] as number, s.y[i] as number);
      im.setDisplaySize(d, d);
      im.setAlpha(out.alpha);
      const c = s.color[i] as number;
      if (this.tint[i] !== c) {
        this.tint[i] = c;
        im.setTint(c);
      }
    }
    this.drawn = n;
  }

  clear(): void {
    this.slots.clear();
  }

  destroy(): void {
    for (const im of this.imgs) im.destroy();
    this.imgs.length = 0;
  }
}
