/**
 * P5-58 (P5-57 request): soft drop shadows under towers and ground units. One shared blob texture
 * (a dark radial-gradient ellipse baked once per game), one pooled Image per slot, placed by the
 * owner every frame (no allocation in steady state; the pool only grows to the high-water mark).
 * Graphics Low: hidden (`setEnabled(false)`). Tuning: `VIEWS.shadow`.
 *
 * Usage (see UnitViews / TowerViews):
 *   shadows.begin();
 *   for each drawn thing: shadows.place(x, y, footprint);
 *   shadows.end();
 */
import type Phaser from 'phaser';
import { POOLS } from '../config';
import { VIEWS } from './viewsConfig';

const S = VIEWS.shadow;

/**
 * P7-00: how a shadow sits under its owner. The light comes from the top-left (STYLE-v2), so
 * shadows fall down-right by (dx, dy). Width = footprint × widthScale, height = width × squash.
 * Presets: `RENDER.shadow.tower` / `.unit` (render/renderConfig.ts).
 */
export interface ShadowStyle {
  dx: number;
  dy: number;
  widthScale: number;
  squash: number;
  alpha: number;
}

/** The pre-P7 look (centred, VIEWS.shadow), the default when no style is given. */
export const LEGACY_SHADOW: ShadowStyle = {
  dx: 0,
  dy: S.dy,
  widthScale: S.widthScale,
  squash: S.squash,
  alpha: S.alpha,
};

/** Bake the blob texture once (no-op without a canvas, e.g. in unit tests). */
export function ensureShadowTexture(scene: Phaser.Scene): boolean {
  const tex = scene.textures;
  if (tex.exists(S.key)) return true;
  if (typeof tex.createCanvas !== 'function') return false;
  const c = tex.createCanvas(S.key, S.texSize, S.texSize);
  const ctx = c?.getContext();
  if (!c || !ctx) return false;
  const r = S.texSize / 2;
  const g = ctx.createRadialGradient(r, r, 0, r, r, r);
  g.addColorStop(0, 'rgba(0,0,0,1)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.6)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S.texSize, S.texSize);
  c.refresh();
  return true;
}

export class SoftShadows {
  private readonly items: Phaser.GameObjects.Image[] = [];
  private used = 0;
  private shown = 0;
  private enabled = true;
  private readonly ok: boolean;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly depth: number,
    private readonly style: ShadowStyle = LEGACY_SHADOW, // P7-00
  ) {
    this.ok = ensureShadowTexture(scene);
  }

  /** Graphics Low: false hides every shadow and makes `place` a no-op. */
  setEnabled(on: boolean): void {
    this.enabled = on;
    if (!on) for (const s of this.items) if (s.visible) s.setVisible(false);
    if (!on) this.shown = 0;
  }

  begin(): void {
    this.used = 0;
  }

  /** The next shadow this frame, under a thing `footprint` px wide centred at (x, y). */
  place(x: number, y: number, footprint: number): void {
    if (!this.ok || !this.enabled) return;
    if (this.used >= this.items.length) {
      // grow in chunks like the unit pool (P5-30): each add queues a display-list sort
      for (let k = 0; k < POOLS.growChunk; k++)
        this.items.push(
          this.scene.add
            .image(-100, -100, S.key)
            .setDepth(this.depth)
            .setAlpha(this.style.alpha)
            .setVisible(false),
        );
    }
    const s = this.items[this.used] as Phaser.GameObjects.Image;
    this.used++;
    const st = this.style;
    const w = footprint * st.widthScale;
    s.setPosition(x + st.dx, y + st.dy);
    if (s.displayWidth !== w) s.setDisplaySize(w, w * st.squash);
    if (!s.visible) s.setVisible(true);
  }

  end(): void {
    for (let i = this.used; i < this.shown; i++) this.items[i]?.setVisible(false);
    this.shown = this.used;
  }

  /** Shadows shown last frame (tests / debug). */
  get count(): number {
    return this.shown;
  }

  destroy(): void {
    for (const s of this.items) s.destroy();
    this.items.length = 0;
  }
}
