/**
 * Draws drones in flight from `world.drones` (P2-02 read API). Sprites are keyed by the drone's
 * stable `key` (a Map; a mark-and-sweep removes sprites whose key vanished) and pooled so steady
 * state allocates nothing. Texture: `world.droneVisualKeys[visual[i]]`; rotation = heading.
 */
import type Phaser from 'phaser';
import type { World } from '@sim/world';
import { VIEWS } from './viewsConfig';

interface DroneSprite {
  img: Phaser.GameObjects.Image;
  visual: number;
  seen: number;
}

export class DroneViews {
  private readonly live = new Map<number, DroneSprite>();
  private readonly free: Phaser.GameObjects.Image[] = [];
  private keys: string[] = [];
  private frame = 0;
  private visibleCount = 0;

  constructor(private readonly scene: Phaser.Scene) {}

  setWorld(world: World): void {
    const tex = this.scene.textures;
    this.keys = world.droneVisualKeys.map((k) => (tex.exists(k) ? k : '__MISSING'));
    this.reset();
  }

  /** Drones drawn last frame (debug overlay / tests). */
  get drawn(): number {
    return this.visibleCount;
  }

  draw(world: World, alpha: number): void {
    const d = world.drones;
    const n = d.count;
    this.frame++;
    for (let i = 0; i < n; i++) {
      const key = d.key[i] as number;
      let v = this.live.get(key);
      if (!v) {
        v = { img: this.acquire(), visual: -1, seen: 0 };
        this.live.set(key, v);
      }
      v.seen = this.frame;
      const vis = d.visual[i] as number;
      if (v.visual !== vis) {
        v.visual = vis;
        v.img.setTexture(this.keys[vis] ?? '__MISSING');
        v.img.setDisplaySize(VIEWS.droneSize, VIEWS.droneSize);
      }
      const px = d.prevX[i] as number;
      const py = d.prevY[i] as number;
      v.img.setPosition(
        px + ((d.x[i] as number) - px) * alpha,
        py + ((d.y[i] as number) - py) * alpha,
      );
      v.img.setRotation(Math.atan2(d.dirY[i] as number, d.dirX[i] as number));
    }
    if (this.live.size !== n) {
      for (const [key, v] of this.live) {
        if (v.seen === this.frame) continue;
        v.img.setVisible(false);
        this.free.push(v.img);
        this.live.delete(key);
      }
    }
    this.visibleCount = n;
  }

  /** Drop every drone sprite (new world). */
  reset(): void {
    for (const v of this.live.values()) {
      v.img.setVisible(false);
      this.free.push(v.img);
    }
    this.live.clear();
    this.visibleCount = 0;
  }

  destroy(): void {
    for (const v of this.live.values()) v.img.destroy();
    for (const s of this.free) s.destroy();
    this.live.clear();
    this.free.length = 0;
  }

  private acquire(): Phaser.GameObjects.Image {
    const s = this.free.pop();
    if (s) return s.setVisible(true);
    return this.scene.add.image(-100, -100, '__MISSING').setDepth(VIEWS.droneDepth);
  }
}
