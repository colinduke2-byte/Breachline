/**
 * Event-driven juice (PLAN §1.11), all pooled:
 * - pop debris: on `layerPopped`, the popped layer's `<visualKey>-pop-0` frame, switching to
 *   `-pop-1` halfway, growing and fading over `FEEL.popMs`. A fixed ring of Images: when full,
 *   the oldest debris is recycled (so a mass pop never allocates).
 * - leak flash: on `unitLeaked`, a red pulse at the exit of the lane the unit leaked from
 *   (`lane` / `x`, `y` on the event; each exit pulses on its own timer).
 * - screen shake: only on `bossDamaged` (none in Phase 1, wired for later), rate-limited.
 *
 * `reducedEffects` (Graphics: Low, later) quarters the debris pool and disables shake.
 * Event payloads are pooled by the sim: handlers copy the fields they need immediately.
 */
import type Phaser from 'phaser';
import type { World } from '@sim/world';
import { DEPTHS, FEEL } from '../config';

interface PopKeys {
  f0: string;
  f1: string;
  size: number;
}

const LEAK_COLOR = 0xff3b3b;
const LEAK_RADIUS = 70;

export class Effects {
  private readonly pops: Phaser.GameObjects.Image[] = [];
  private readonly popStart: Float64Array;
  private readonly popSize: Float64Array;
  private readonly popF1: string[];
  private readonly popActive: Uint8Array;
  private popNext = 0;
  private readonly cap: number;
  private keys = new Map<string, PopKeys>();
  /** One per lane: where its leak flash plays and when it last started. */
  private exits: { lane: string; x: number; y: number; start: number }[] = [];
  private readonly leakGfx: Phaser.GameObjects.Graphics;
  private leakDrawn = false;
  private lastShake = -Infinity;
  private now = 0;
  private offs: (() => void)[] = [];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly reducedEffects: boolean,
  ) {
    this.cap = reducedEffects ? Math.max(8, Math.floor(FEEL.popPool / 4)) : FEEL.popPool;
    this.popStart = new Float64Array(this.cap);
    this.popSize = new Float64Array(this.cap);
    this.popActive = new Uint8Array(this.cap);
    this.popF1 = new Array<string>(this.cap).fill('__MISSING');
    for (let i = 0; i < this.cap; i++) {
      this.pops.push(
        scene.add.image(-100, -100, '__MISSING').setDepth(DEPTHS.effects).setVisible(false),
      );
    }
    this.leakGfx = scene.add.graphics().setDepth(DEPTHS.effects + 1);
  }

  /** Subscribe to a (new) world's events and resolve its pop textures. */
  setWorld(world: World): void {
    for (const off of this.offs) off();
    const tex = this.scene.textures;
    this.keys = new Map();
    for (const u of world.content.units) {
      const k = u.def.visualKey;
      const f0 = tex.exists(`${k}-pop-0`) ? `${k}-pop-0` : k;
      const f1 = tex.exists(`${k}-pop-1`) ? `${k}-pop-1` : f0;
      this.keys.set(u.def.id, { f0, f1, size: u.def.size * FEEL.unitDisplayPerSize });
    }
    this.exits = world.content.lanes.map((l) => ({
      lane: l.id,
      x: l.xs[l.xs.length - 1] as number,
      y: l.ys[l.ys.length - 1] as number,
      start: -Infinity,
    }));
    for (let i = 0; i < this.cap; i++) {
      this.popActive[i] = 0;
      (this.pops[i] as Phaser.GameObjects.Image).setVisible(false);
    }
    const ev = world.events;
    this.offs = [
      ev.on('layerPopped', (e) => this.spawnPop(e.unitType, e.x, e.y)),
      ev.on('unitLeaked', (e) => this.flashLeak(e.lane, e.x, e.y)),
      ev.on('bossDamaged', () => this.shake()),
    ];
  }

  /** Advance animations; `nowMs` is the scene clock. */
  update(nowMs: number): void {
    this.now = nowMs;
    const life = FEEL.popMs;
    for (let i = 0; i < this.cap; i++) {
      if (this.popActive[i] === 0) continue;
      const s = this.pops[i] as Phaser.GameObjects.Image;
      const t = (nowMs - (this.popStart[i] as number)) / life;
      if (t >= 1) {
        this.popActive[i] = 0;
        s.setVisible(false);
        continue;
      }
      if (t >= 0.5 && this.popActive[i] === 1) {
        this.popActive[i] = 2;
        s.setTexture(this.popF1[i] as string);
      }
      const size = (this.popSize[i] as number) * (0.9 + 0.6 * t);
      s.setDisplaySize(size, size);
      s.setAlpha(1 - t * t);
    }
    const g = this.leakGfx;
    let active = false;
    for (const p of this.exits) {
      const lt = (nowMs - p.start) / FEEL.leakMs;
      if (!(lt >= 0 && lt < 1)) continue;
      if (!active) g.clear();
      active = true;
      g.fillStyle(LEAK_COLOR, 0.45 * (1 - lt));
      g.fillCircle(p.x, p.y, LEAK_RADIUS * (0.6 + 0.4 * lt));
    }
    if (!active && this.leakDrawn) g.clear();
    this.leakDrawn = active;
  }

  /** Start the leak pulse at the exit of `lane` (the event's own x/y if the lane is unknown). */
  private flashLeak(lane: string, x: number, y: number): void {
    let exit = this.exits.find((p) => p.lane === lane);
    if (!exit) {
      exit = { lane, x, y, start: -Infinity };
      this.exits.push(exit);
    }
    exit.start = this.now;
  }

  /** Active debris count (debug overlay). */
  get activePops(): number {
    let n = 0;
    for (let i = 0; i < this.cap; i++) if (this.popActive[i] !== 0) n++;
    return n;
  }

  destroy(): void {
    for (const off of this.offs) off();
    for (const s of this.pops) s.destroy();
    this.leakGfx.destroy();
  }

  private spawnPop(unitType: string, x: number, y: number): void {
    const k = this.keys.get(unitType);
    if (!k) return;
    const i = this.popNext;
    this.popNext = (i + 1) % this.cap;
    const s = this.pops[i] as Phaser.GameObjects.Image;
    s.setTexture(k.f0);
    s.setPosition(x, y);
    s.setRotation(((x * 7 + y * 13) % 628) / 100); // cheap deterministic variety
    s.setDisplaySize(k.size, k.size);
    s.setAlpha(1);
    s.setVisible(true);
    this.popStart[i] = this.now;
    this.popSize[i] = k.size;
    this.popF1[i] = k.f1;
    this.popActive[i] = 1;
  }

  private shake(): void {
    if (this.reducedEffects) return;
    if (this.now - this.lastShake < FEEL.shakeCooldownMs) return;
    this.lastShake = this.now;
    this.scene.cameras.main.shake(FEEL.shakeMs, FEEL.shakeIntensity);
  }
}
