/**
 * Boss death explosion (P2-22): when a boss layer pops (`layerPopped` of a boss type) the layer's
 * 4-frame `unit-<boss>-pop-0..3` art plays at its position, growing slightly. Fixed pool of
 * Images; when it is full the oldest is recycled. The generic pop debris (Effects) skips bosses.
 */
import type Phaser from 'phaser';
import type { World } from '@sim/world';
import { FEEL } from '../config';
import { DEPTHS } from '../config';
import { VIEWS } from './viewsConfig';

const B = VIEWS.boss;

/** Frame index (0..frames-1) at progress t in [0,1). Pure. */
export function explosionFrame(t: number, frames: number): number {
  const f = Math.floor(t * frames);
  return f < 0 ? 0 : f >= frames ? frames - 1 : f;
}

interface BossArt {
  frames: string[];
  size: number;
}

export class BossExplosions {
  private readonly pool: Phaser.GameObjects.Image[] = [];
  private readonly start = new Float64Array(B.explosionPool).fill(-Infinity);
  private readonly art: (BossArt | null)[] = new Array<BossArt | null>(B.explosionPool).fill(null);
  private readonly frameShown = new Int8Array(B.explosionPool).fill(-1);
  private next = 0;
  private now = 0;
  private arts = new Map<string, BossArt>();
  private offs: (() => void)[] = [];

  constructor(private readonly scene: Phaser.Scene) {}

  setWorld(world: World): void {
    for (const off of this.offs) off();
    const tex = this.scene.textures;
    this.arts = new Map();
    for (const u of world.content.units) {
      if (!u.def.boss) continue;
      const frames = [0, 1, 2, 3].map((i) => `${u.def.visualKey}-pop-${i}`);
      if (!frames.every((k) => tex.exists(k))) continue;
      this.arts.set(u.def.id, {
        frames,
        size: u.def.size * FEEL.unitDisplayPerSize * B.explosionScale,
      });
    }
    this.start.fill(-Infinity);
    for (const s of this.pool) s.setVisible(false);
    this.offs = [world.events.on('layerPopped', (e) => this.spawn(e.unitType, e.x, e.y))];
  }

  /** Active explosions (tests / debug). */
  get active(): number {
    let n = 0;
    for (let i = 0; i < B.explosionPool; i++) if (this.pool[i]?.visible) n++;
    return n;
  }

  update(nowMs: number): void {
    this.now = nowMs;
    for (let i = 0; i < this.pool.length; i++) {
      const s = this.pool[i] as Phaser.GameObjects.Image;
      if (!s.visible) continue;
      const t = (nowMs - (this.start[i] as number)) / B.explosionMs;
      if (!(t >= 0 && t < 1)) {
        s.setVisible(false);
        continue;
      }
      const art = this.art[i] as BossArt;
      const f = explosionFrame(t, art.frames.length);
      if (f !== this.frameShown[i]) {
        this.frameShown[i] = f;
        s.setTexture(art.frames[f] as string);
      }
      const size = art.size * (0.85 + 0.3 * t);
      s.setDisplaySize(size, size);
      s.setAlpha(t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3);
    }
  }

  destroy(): void {
    for (const off of this.offs) off();
    for (const s of this.pool) s.destroy();
    this.pool.length = 0;
  }

  private spawn(unitType: string, x: number, y: number): void {
    const art = this.arts.get(unitType);
    if (!art) return;
    const i = this.next;
    this.next = (i + 1) % B.explosionPool;
    let s = this.pool[i];
    if (!s) {
      s = this.scene.add.image(-100, -100, '__MISSING').setDepth(DEPTHS.effects).setVisible(false);
      this.pool[i] = s;
    }
    this.art[i] = art;
    this.start[i] = this.now;
    this.frameShown[i] = -1;
    s.setPosition(x, y).setRotation(((x * 7 + y * 13) % 628) / 100);
    s.setDisplaySize(art.size, art.size).setAlpha(1).setVisible(true);
  }
}
