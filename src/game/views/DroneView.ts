/**
 * Draws drones in flight from `world.drones` (P2-02 read API). Sprites are keyed by the drone's
 * stable `key` (a Map; a mark-and-sweep removes sprites whose key vanished) and pooled so steady
 * state allocates nothing. Texture: `world.droneVisualKeys[visual[i]]`; rotation = heading.
 *
 * P5-58 (P5-55 art): a craft key with tier variants (`<key>-a1|a2|b1|b2` in the textures, e.g.
 * `tower-drone-craft-a2`) is drawn as the variant for the owning tower's highest T1/T2 path tier
 * (the higher tier wins, a tie goes to path A). T3+ art comes from the data (`visualKey` patches,
 * the gunship), which is a different key with no variants, so it is drawn as is.
 */
import type Phaser from 'phaser';
import type { World } from '@sim/world';
import { VIEWS } from './viewsConfig';

interface DroneSprite {
  img: Phaser.GameObjects.Image;
  visual: number;
  /** P5-58: variant code drawn (0 base, 1 a1, 2 a2, 3 b1, 4 b2). */
  variant: number;
  seen: number;
}

const VARIANTS = ['a1', 'a2', 'b1', 'b2'] as const;

/**
 * P5-58: variant code for a tower at `tiers` (0 = base art). Path A at tier t -> t (1..2),
 * path B -> 2 + t; tiers above 2 count as 2; the higher tier wins, a tie goes to A. Pure.
 */
export function droneVariantCode(tierA: number, tierB: number): number {
  const a = tierA > 2 ? 2 : tierA;
  const b = tierB > 2 ? 2 : tierB;
  if (a <= 0 && b <= 0) return 0;
  return a >= b ? a : 2 + b;
}

export class DroneViews {
  private readonly live = new Map<number, DroneSprite>();
  private readonly free: Phaser.GameObjects.Image[] = [];
  private keys: string[] = [];
  /** P5-58: per visual index, [base, a1, a2, b1, b2] texture keys (null = no variants). */
  private variantKeys: (string[] | null)[] = [];
  private frame = 0;
  private visibleCount = 0;

  constructor(private readonly scene: Phaser.Scene) {}

  setWorld(world: World): void {
    const tex = this.scene.textures;
    this.keys = world.droneVisualKeys.map((k) => (tex.exists(k) ? k : '__MISSING'));
    // P5-58: tier variants, only when all four exist
    this.variantKeys = world.droneVisualKeys.map((k) => {
      const v = VARIANTS.map((s) => `${k}-${s}`);
      return v.every((x) => tex.exists(x)) ? [tex.exists(k) ? k : '__MISSING', ...v] : null;
    });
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
        v = { img: this.acquire(), visual: -1, variant: -1, seen: 0 };
        this.live.set(key, v);
      }
      v.seen = this.frame;
      const vis = d.visual[i] as number;
      // P5-58: tier variant of the owning tower (only for keys that have variant art)
      const vk = this.variantKeys[vis];
      let code = 0;
      if (vk) {
        const tiers = world.getTower(d.tower[i] as number)?.state.tiers;
        if (tiers) code = droneVariantCode(tiers[0] ?? 0, tiers[1] ?? 0);
      }
      if (v.visual !== vis || v.variant !== code) {
        v.visual = vis;
        v.variant = code;
        v.img.setTexture(vk ? (vk[code] as string) : (this.keys[vis] ?? '__MISSING'));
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
