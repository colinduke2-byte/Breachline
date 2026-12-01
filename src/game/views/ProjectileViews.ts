/**
 * Draws projectiles in flight from `world.projectiles` (zero-copy columns). Pooled per slot like
 * UnitViews; projectiles have no per-id render state, so slot reuse is harmless.
 * Texture: `world.projectileVisualKeys[visual[i]]`; rotation `atan2(dirY, dirX)` (art faces +x).
 *
 * P5-30: the pool is presized (`POOLS.projectiles`) and grows in chunks. Graphics Low draws at
 * most `GRAPHICS_LOW.maxProjectiles` sprites (the oldest slots; the rest are hidden). Projectiles
 * are cosmetic here, the sim resolves every hit, so nothing about the game changes.
 *
 * P7-50: each projectile is drawn with its tower's FX spec (`projectile` block of
 * render/fx/towerFx.ts, resolved per tier): `scale`, `spin` (rad/s), optional sprite swaps
 * (`sprites`: sim visualKey → texture or `fx:<frame>`) and `tint`. Resolved when a slot's visual
 * or firing tower changes (no per-frame lookups). Trails are render/fx/ProjectileTrails.
 */
import type Phaser from 'phaser';
import type { World } from '@sim/world';
import { DEPTHS, FEEL, GRAPHICS_LOW, POOLS } from '../config';
import { fxForWorld, type TowerFxCache } from '../render/fx/resolveFx'; // P7-50
import { fxTexture } from '../render/fx/fxSheet'; // P7-50

export class ProjectileViews {
  private readonly sprites: Phaser.GameObjects.Image[] = [];
  private spriteVisual = new Int32Array(64).fill(-1);
  // P7-50: per slot, the tower id its spec look was applied for (slots shift as projectiles die,
  // so keying on the tower avoids re-texturing every shifted slot) and its spin
  private spriteProj = new Float64Array(64).fill(-1);
  private spriteSpin = new Float32Array(64);
  private fx: TowerFxCache | null = null;
  private spinClock = 0;
  private offUpgrade: (() => void) | null = null;
  private visible = 0;
  private keys: string[] = [];
  private rawKeys: readonly string[] = [];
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
    this.rawKeys = world.projectileVisualKeys; // P7-50: spec sprite swaps key on the sim name
    this.spriteVisual.fill(-1);
    this.spriteProj.fill(-1); // P7-50
    this.fx = fxForWorld(world);
    this.offUpgrade?.();
    // an upgrade can change the look: re-apply every slot on the next draw
    this.offUpgrade = world.events.on('towerUpgraded', () => this.spriteProj.fill(-1));
  }

  get drawn(): number {
    return this.visible;
  }

  draw(world: World, alpha: number): void {
    const p = world.projectiles;
    const n = p.count < this.cap ? p.count : this.cap;
    this.ensure(n);
    this.spinClock = this.scene.time?.now ?? 0; // P7-50
    for (let i = 0; i < n; i++) {
      const s = this.sprites[i] as Phaser.GameObjects.Image;
      const v = p.visual[i] as number;
      const tid = p.tower[i] as number;
      if (this.spriteVisual[i] !== v || this.spriteProj[i] !== tid) {
        this.spriteVisual[i] = v;
        this.spriteProj[i] = tid;
        this.applyLook(s, i, v, p.tower[i] as number); // P7-50
      }
      const px = p.prevX[i] as number;
      const py = p.prevY[i] as number;
      s.setPosition(px + ((p.x[i] as number) - px) * alpha, py + ((p.y[i] as number) - py) * alpha);
      const spin = this.spriteSpin[i] as number; // P7-50
      s.setRotation(
        Math.atan2(p.dirY[i] as number, p.dirX[i] as number) +
          (spin !== 0 ? (spin * this.spinClock) / 1000 : 0),
      );
      if (!s.visible) s.setVisible(true);
    }
    for (let i = n; i < this.visible; i++)
      (this.sprites[i] as Phaser.GameObjects.Image).setVisible(false);
    this.visible = n;
  }

  /** P7-50: texture, size, tint and spin of slot `i` from its tower's spec. */
  private applyLook(s: Phaser.GameObjects.Image, i: number, v: number, towerId: number): void {
    const look = this.fx ? this.fx.forTower(towerId).projectile : null;
    const simKey = this.keys[v] ?? '__MISSING';
    const swap = look?.sprites ? look.sprites[this.rawKeys[v] ?? ''] : undefined;
    const ref = swap !== undefined ? fxTexture(this.scene, swap) : null;
    if (ref) s.setTexture(ref.key, ref.frame);
    else s.setTexture(simKey);
    const k = look ? look.scale : 1;
    s.setDisplaySize(FEEL.projectileDisplay.w * k, FEEL.projectileDisplay.h * k);
    if (look?.tint !== undefined && look.tint !== 0xffffff) s.setTint(look.tint);
    else s.clearTint();
    this.spriteSpin[i] = look ? look.spin : 0;
  }

  destroy(): void {
    this.offUpgrade?.(); // P7-50
    this.offUpgrade = null;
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
      // P7-50
      const pr = new Float64Array(cap).fill(-1);
      pr.set(this.spriteProj);
      this.spriteProj = pr;
      const sp = new Float32Array(cap);
      sp.set(this.spriteSpin);
      this.spriteSpin = sp;
    }
    while (this.sprites.length < target) {
      const s = this.scene.add.image(-100, -100, '__MISSING');
      s.setDepth(DEPTHS.projectiles).setVisible(false);
      this.sprites.push(s);
    }
  }
}
