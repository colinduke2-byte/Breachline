/**
 * Boss death explosion (P2-22): when a boss layer pops (`layerPopped` of a boss type) the layer's
 * 4-frame `unit-<boss>-pop-0..3` art plays at its position, growing slightly. Fixed pool of
 * Images; when it is full the oldest is recycled. The generic pop debris (Effects) skips bosses.
 *
 * P5-51 death sequence: the LAST boss alive to die gets a staged finale (cracks grow from the
 * kill point, a white flash, then debris flies out); a boss layer that is not the last gets a
 * short crack only. Graphics: Low keeps just the crack; Reduce motion drops the flash and shake
 * (`deathFrame`, juiceMath.ts). All pooled: no per-frame allocation.
 */
import type Phaser from 'phaser';
import type { World } from '@sim/world';
import { FEEL } from '../config';
import { DEPTHS } from '../config';
import { VIEWS } from './viewsConfig';
import { JUICE } from './juiceConfig';
import { crackSegment, debrisAt, deathFrame } from './juiceMath';
import { motionPrefs } from '../ui/transitions';

const B = VIEWS.boss;
const DJ = JUICE.death;
const SLOTS = 2;

/** One death sequence in flight. */
interface DeathSlot {
  active: boolean;
  big: boolean;
  start: number;
  x: number;
  y: number;
}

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
  // P5-51
  private readonly slots: DeathSlot[] = Array.from({ length: SLOTS }, () => ({
    active: false,
    big: false,
    start: 0,
    x: 0,
    y: 0,
  }));
  private crackG: Phaser.GameObjects.Graphics | null = null;
  private flashR: Phaser.GameObjects.Rectangle | null = null;
  private debris: Phaser.GameObjects.Rectangle[] = [];
  private nextSlot = 0;
  private readonly liveBosses = new Set<number>();
  private bossIds = new Set<string>();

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
    // P5-51: death sequences
    this.bossIds = new Set(world.content.units.filter((u) => u.def.boss).map((u) => u.def.id));
    this.liveBosses.clear();
    for (const sl of this.slots) sl.active = false;
    this.hideDeath();
    this.offs = [
      world.events.on('unitSpawned', (e) => {
        if (this.bossIds.has(e.unitType)) this.liveBosses.add(e.unitId);
      }),
      world.events.on('unitRemoved', (e) => void this.liveBosses.delete(e.unitId)),
      world.events.on('layerPopped', (e) => {
        this.spawn(e.unitType, e.x, e.y);
        if (this.bossIds.has(e.unitType) && e.childType === '') {
          this.liveBosses.delete(e.unitId);
          this.startDeath(e.x, e.y, this.liveBosses.size === 0);
        }
      }),
    ];
  }

  /** Active death sequences (tests / debug). */
  get activeDeaths(): number {
    let n = 0;
    for (const sl of this.slots) if (sl.active) n++;
    return n;
  }

  /** Active explosions (tests / debug). */
  get active(): number {
    let n = 0;
    for (let i = 0; i < B.explosionPool; i++) if (this.pool[i]?.visible) n++;
    return n;
  }

  update(nowMs: number): void {
    this.now = nowMs;
    this.updateDeath(nowMs);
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
    this.crackG?.destroy();
    this.flashR?.destroy();
    for (const r of this.debris) r.destroy();
    this.debris.length = 0;
    this.crackG = this.flashR = null;
  }

  // ------------------------------------------------------------ P5-51 death sequence

  private ensureDeathObjects(): void {
    if (this.crackG) return;
    const s = this.scene;
    this.crackG = s.add.graphics().setDepth(DJ.depth).setVisible(false);
    this.flashR = s.add
      .rectangle(640, 450, 1280, 900, 0xffffff, 1)
      .setDepth(DJ.depth + 1)
      .setVisible(false);
    for (let i = 0; i < SLOTS * DJ.debrisCount; i++) {
      this.debris.push(
        s.add
          .rectangle(-100, -100, DJ.debrisSize, DJ.debrisSize, 0xffffff, 1)
          .setDepth(DJ.depth + 0.5)
          .setVisible(false),
      );
    }
  }

  private hideDeath(): void {
    this.crackG?.clear().setVisible(false);
    this.flashR?.setVisible(false);
    for (const r of this.debris) r.setVisible(false);
  }

  private startDeath(x: number, y: number, big: boolean): void {
    this.ensureDeathObjects();
    const i = this.nextSlot;
    this.nextSlot = (i + 1) % SLOTS;
    const sl = this.slots[i] as DeathSlot;
    sl.active = true;
    sl.big = big;
    sl.start = this.now;
    sl.x = x;
    sl.y = y;
    if (big) {
      const prefs = motionPrefs();
      if (!prefs.low && !prefs.reduce) this.scene.cameras.main.shake(DJ.shakeMs, DJ.shakeIntensity);
      for (let k = 0; k < DJ.debrisCount; k++) {
        const r = this.debris[i * DJ.debrisCount + k] as Phaser.GameObjects.Rectangle;
        r.setFillStyle(DJ.debrisColors[k % DJ.debrisColors.length] as number, 1).setVisible(false);
      }
    }
  }

  private updateDeath(now: number): void {
    const g = this.crackG;
    if (!g) return;
    const prefs = motionPrefs();
    let any = false;
    let flash = 0;
    g.clear();
    for (let i = 0; i < SLOTS; i++) {
      const sl = this.slots[i] as DeathSlot;
      if (!sl.active) continue;
      const f = deathFrame(now - sl.start, prefs.low || !sl.big, prefs.reduce);
      if (f.stage === 'done') {
        sl.active = false;
        for (let k = 0; k < DJ.debrisCount; k++)
          (this.debris[i * DJ.debrisCount + k] as Phaser.GameObjects.Rectangle).setVisible(false);
        continue;
      }
      any = true;
      flash = Math.max(flash, sl.big ? f.flash : 0);
      const n = sl.big ? DJ.crackCount : DJ.miniCrackCount;
      const len = sl.big ? DJ.crackLen : DJ.miniCrackLen;
      const fade = f.debris >= 0 ? 1 - f.debris : 1;
      g.lineStyle(3, DJ.crackColor, 0.9 * fade);
      for (let k = 0; k < n; k++) {
        const c = crackSegment(k, n, f.crack, len);
        const ex = sl.x + Math.cos(c.ang) * c.len;
        const ey = sl.y + Math.sin(c.ang) * c.len;
        const mx = sl.x + Math.cos(c.ang + 0.25) * c.len * 0.5;
        const my = sl.y + Math.sin(c.ang + 0.25) * c.len * 0.5;
        g.lineBetween(sl.x, sl.y, mx, my);
        g.lineBetween(mx, my, ex, ey);
      }
      if (sl.big && f.debris >= 0 && !prefs.low) {
        for (let k = 0; k < DJ.debrisCount; k++) {
          const d = debrisAt(k, DJ.debrisCount, f.debris);
          const r = this.debris[i * DJ.debrisCount + k] as Phaser.GameObjects.Rectangle;
          r.setPosition(sl.x + d.dx, sl.y + d.dy)
            .setAlpha(d.alpha)
            .setRotation(k + f.debris * 4);
          r.setVisible(true);
        }
      }
    }
    g.setVisible(any);
    const fr = this.flashR as Phaser.GameObjects.Rectangle;
    if (flash > 0) fr.setAlpha(flash).setVisible(true);
    else fr.setVisible(false);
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
