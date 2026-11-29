/**
 * Draws projectiles in flight from `world.projectiles` (zero-copy columns). Pooled per slot like
 * UnitViews; projectiles have no per-id render state, so slot reuse is harmless.
 * Texture: `world.projectileVisualKeys[visual[i]]`; rotation `atan2(dirY, dirX)` (art faces +x).
 *
 * P5-30: the pool is presized (`POOLS.projectiles`) and grows in chunks. Graphics Low draws at
 * most `GRAPHICS_LOW.maxProjectiles` sprites (the oldest slots; the rest are hidden). Projectiles
 * are cosmetic here, the sim resolves every hit, so nothing about the game changes.
 */
import type Phaser from 'phaser';
import type { World } from '@sim/world';
import { DEPTHS, FEEL, GRAPHICS_LOW, POOLS } from '../config';

export class ProjectileViews {
  private readonly sprites: Phaser.GameObjects.Image[] = [];
  private spriteVisual = new Int32Array(64).fill(-1);
  private visible = 0;
  private keys: string[] = [];
  /** Most sprites drawn per frame (Infinity on High). */
  private cap = Infinity;

  constructor(private readonly scene: Phaser.Scene) {
    this.ensure(POOLS.projectiles);
  }

  /** P5-30 Graphics Low: cap the drawn projectiles. Live switch. */
  setReducedEffects(on: boolean): void {
    this.cap = on ? GRAPHICS_LOW.maxProjectiles : Infinity;
  }

  setWorld(world: World): void {
    const tex = this.scene.textures;
    this.keys = world.projectileVisualKeys.map((k) => (tex.exists(k) ? k : '__MISSING'));
    this.spriteVisual.fill(-1);
  }

  get drawn(): number {
    return this.visible;
  }

  draw(world: World, alpha: number): void {
    const p = world.projectiles;
    const n = p.count < this.cap ? p.count : this.cap;
    this.ensure(n);
    for (let i = 0; i < n; i++) {
      const s = this.sprites[i] as Phaser.GameObjects.Image;
      const v = p.visual[i] as number;
      if (this.spriteVisual[i] !== v) {
        this.spriteVisual[i] = v;
        s.setTexture(this.keys[v] ?? '__MISSING');
        s.setDisplaySize(FEEL.projectileDisplay.w, FEEL.projectileDisplay.h);
      }
      const px = p.prevX[i] as number;
      const py = p.prevY[i] as number;
      s.setPosition(px + ((p.x[i] as number) - px) * alpha, py + ((p.y[i] as number) - py) * alpha);
      s.setRotation(Math.atan2(p.dirY[i] as number, p.dirX[i] as number));
      if (!s.visible) s.setVisible(true);
    }
    for (let i = n; i < this.visible; i++)
      (this.sprites[i] as Phaser.GameObjects.Image).setVisible(false);
    this.visible = n;
  }

  destroy(): void {
    for (const s of this.sprites) s.destroy();
    this.sprites.length = 0;
  }

  private ensure(n: number): void {
    if (n <= this.sprites.length) return;
    const target = Math.max(n, this.sprites.length + POOLS.growChunk);
    if (target > this.spriteVisual.length) {
      let cap = this.spriteVisual.length;
      while (cap < target) cap *= 2;
      const b = new Int32Array(cap).fill(-1);
      b.set(this.spriteVisual);
      this.spriteVisual = b;
    }
    while (this.sprites.length < target) {
      const s = this.scene.add.image(-100, -100, '__MISSING');
      s.setDepth(DEPTHS.projectiles).setVisible(false);
      this.sprites.push(s);
    }
  }
}
