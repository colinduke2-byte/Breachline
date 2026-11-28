/**
 * Track hazards (P3-32): the `world-spike-strip` sprite (or the spec's `visualKey`) laid on
 * `hazardPlaced`, rotated to the lane direction, fading as its pops are used and removed on
 * `hazardRemoved` (a short fade-out). Sprites exist per live hazard only (placement is rare), the
 * per-frame work is a lookup in `world.state.hazards` for the remaining pops.
 */
import type Phaser from 'phaser';
import type { World } from '@sim/world';
import { SUPPORT_FX as S } from './supportFxConfig';
import { hazardAlpha, hazardRotation } from './supportFxMath';

interface HazardSprite {
  img: Phaser.GameObjects.Image;
  pops: number;
  placedAt: number;
  /** Scene time the removal started (-1 = alive). */
  removedAt: number;
  /** Alpha when the fade-out began. */
  lastAlpha: number;
}

export class HazardViews {
  private readonly views = new Map<number, HazardSprite>();
  private offs: (() => void)[] = [];
  private world: World | null = null;
  private now = 0;

  constructor(private readonly scene: Phaser.Scene) {}

  /** Subscribe to a (new) world's events and drop every sprite. */
  setWorld(world: World): void {
    for (const off of this.offs) off();
    this.clear();
    this.world = world;
    for (const h of world.state.hazards ?? [])
      this.add(h.id, h.x, h.y, h.dirX, h.dirY, h.popsLeft, this.visualOf(h.spec));
    this.offs = [
      world.events.on('hazardPlaced', (e) =>
        this.add(e.hazardId, e.x, e.y, e.dirX, e.dirY, e.pops, e.visualKey),
      ),
      world.events.on('hazardRemoved', (e) => {
        const v = this.views.get(e.hazardId);
        if (v && v.removedAt < 0) v.removedAt = this.now;
      }),
    ];
  }

  /** Live (not fading) strips, for tests and debugging. */
  get count(): number {
    let n = 0;
    for (const v of this.views.values()) if (v.removedAt < 0) n++;
    return n;
  }

  /** Sprite of a hazard id (tests / screenshots). */
  imageOf(id: number): Phaser.GameObjects.Image | undefined {
    return this.views.get(id)?.img;
  }

  update(nowMs: number): void {
    this.now = nowMs;
    const w = this.world;
    if (!w) return;
    let left: Map<number, number> | null = null;
    for (const [id, v] of this.views) {
      if (v.removedAt >= 0) {
        const t = (nowMs - v.removedAt) / S.hazard.fadeMs;
        if (t >= 1) {
          v.img.destroy();
          this.views.delete(id);
        } else {
          v.img.setAlpha(v.lastAlpha * (1 - t));
        }
        continue;
      }
      if (!left) {
        left = new Map();
        for (const h of w.state.hazards) left.set(h.id, h.popsLeft);
      }
      const popsLeft = left.get(id);
      if (popsLeft === undefined) {
        v.removedAt = nowMs; // gone without an event we saw (e.g. world swap): fade out
        continue;
      }
      v.lastAlpha = hazardAlpha(popsLeft, v.pops, S.hazard.minAlpha);
      v.img.setAlpha(v.lastAlpha);
      // Placement pop-in: scale from dropScale to 1.
      const k = Math.min(1, (nowMs - v.placedAt) / S.hazard.dropMs);
      const sc = S.hazard.dropScale + (1 - S.hazard.dropScale) * k;
      v.img.setDisplaySize(S.hazard.width * sc, S.hazard.height * sc);
    }
  }

  private visualOf(spec: number): string {
    return this.world?.content.variants.hazards[spec]?.visualKey ?? 'world-spike-strip';
  }

  private add(
    id: number,
    x: number,
    y: number,
    dirX: number,
    dirY: number,
    pops: number,
    visualKey: string,
  ): void {
    if (this.views.has(id)) return;
    const tex = this.scene.textures;
    const key = tex.exists(visualKey)
      ? visualKey
      : tex.exists('world-spike-strip')
        ? 'world-spike-strip'
        : '__MISSING';
    const img = this.scene.add
      .image(x, y, key)
      .setDisplaySize(S.hazard.width * S.hazard.dropScale, S.hazard.height * S.hazard.dropScale)
      .setRotation(hazardRotation(dirX, dirY))
      .setDepth(S.hazard.depth);
    this.views.set(id, { img, pops, placedAt: this.now, removedAt: -1, lastAlpha: 1 });
  }

  private clear(): void {
    for (const v of this.views.values()) v.img.destroy();
    this.views.clear();
  }

  destroy(): void {
    for (const off of this.offs) off();
    this.offs = [];
    this.clear();
  }
}
