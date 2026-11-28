/**
 * Event-driven juice (PLAN §1.11), all pooled:
 * - pop debris: on `layerPopped`, the popped layer's `<visualKey>-pop-0` frame, switching to
 *   `-pop-1` halfway, growing and fading over `FEEL.popMs`. A fixed ring of Images: when full,
 *   the oldest debris is recycled (so a mass pop never allocates).
 * - leak flash: on `unitLeaked`, a red pulse at the exit of the lane the unit leaked from
 *   (`lane` / `x`, `y` on the event; each exit pulses on its own timer).
 * - screen shake: only on `bossDamaged` and boss death, rate-limited. It scrolls the main camera
 *   by a decaying wobble; the HUD roots use scroll factor 0 so the side panel never moves.
 * - floating "+$N" (P2-14): from `cashChanged` of economy-type reasons at the earning tower, and
 *   from a boss dying (its summed pop cash). Lazily created pool of Text objects.
 * - muzzle flash (P2-14): on `projectileFired`, a short pooled flash (P4-02: two pooled, tinted
 *   dot Images per slot instead of Graphics circles).
 *
 * `reducedEffects` (Graphics: Low) quarters the debris pool and disables shake
 * (`setReducedEffects` switches it live).
 * Event payloads are pooled by the sim: handlers copy the fields they need immediately.
 */
import type Phaser from 'phaser';
import type { World } from '@sim/world';
import { DEPTHS, FEEL } from '../config';
import { ensureDotTexture } from './fxTextures';
import { PLAY_AREA } from '../layout';
import { JUICE } from './effectsConfig';
import {
  floatAlpha,
  floatProgress,
  floatRise,
  formatFloatCash,
  shakeOffset,
  type Offset,
} from './effectsMath';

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
  private readonly fullCap: number;
  private cap: number;
  private keys = new Map<string, PopKeys>();
  /** One per lane: where its leak flash plays and when it last started. */
  private exits: { lane: string; x: number; y: number; start: number }[] = [];
  private readonly leakGfx: Phaser.GameObjects.Graphics;
  private leakDrawn = false;
  private lastShake = -Infinity;
  private shakeStart = -Infinity;
  private shakeMs = 0;
  private shakeAmp = 0;
  private shaking = false;
  private readonly shakeOut: Offset = { x: 0, y: 0 };
  private now = 0;
  private world: World | null = null;
  // floating cash text (lazy pool)
  private floats: Phaser.GameObjects.Text[] | null = null;
  private readonly floatStart = new Float64Array(JUICE.floatPool).fill(-Infinity);
  private readonly floatX = new Float64Array(JUICE.floatPool);
  private readonly floatY = new Float64Array(JUICE.floatPool);
  private floatNext = 0;
  // muzzle flash ring (lazy pools: outer glow + core per slot, P4-02)
  private muzzleOuter: Phaser.GameObjects.Image[] | null = null;
  private muzzleCore: Phaser.GameObjects.Image[] | null = null;
  private readonly muzzleStart = new Float64Array(JUICE.muzzlePool).fill(-Infinity);
  private readonly muzzleX = new Float64Array(JUICE.muzzlePool);
  private readonly muzzleY = new Float64Array(JUICE.muzzlePool);
  private muzzleNext = 0;
  private muzzleDrawn = false;
  // boss death tracking
  private bossId = -1;
  private bossCash = 0;
  private bossX = 0;
  private bossY = 0;
  private offs: (() => void)[] = [];

  constructor(
    private readonly scene: Phaser.Scene,
    private reducedEffects: boolean,
  ) {
    this.fullCap = FEEL.popPool;
    this.cap = this.capFor(reducedEffects);
    this.popStart = new Float64Array(this.fullCap);
    this.popSize = new Float64Array(this.fullCap);
    this.popActive = new Uint8Array(this.fullCap);
    this.popF1 = new Array<string>(this.fullCap).fill('__MISSING');
    for (let i = 0; i < this.fullCap; i++) {
      this.pops.push(
        scene.add.image(-100, -100, '__MISSING').setDepth(DEPTHS.effects).setVisible(false),
      );
    }
    this.leakGfx = scene.add.graphics().setDepth(DEPTHS.effects + 1);
  }

  private capFor(reduced: boolean): number {
    return reduced
      ? Math.max(JUICE.reducedPopMin, Math.floor(FEEL.popPool / JUICE.reducedPopDivisor))
      : this.fullCap;
  }

  /** Graphics Low/High, live: pop pool ÷4 and no shake when reduced. */
  setReducedEffects(reduced: boolean): void {
    if (reduced === this.reducedEffects) return;
    this.reducedEffects = reduced;
    this.cap = this.capFor(reduced);
    this.popNext = 0;
    for (let i = this.cap; i < this.fullCap; i++) {
      this.popActive[i] = 0;
      (this.pops[i] as Phaser.GameObjects.Image).setVisible(false);
    }
    if (reduced) this.stopShake();
  }

  /** Subscribe to a (new) world's events and resolve its pop textures. */
  setWorld(world: World): void {
    for (const off of this.offs) off();
    const tex = this.scene.textures;
    this.keys = new Map();
    for (const u of world.content.units) {
      if (u.def.boss) continue; // P2-22: bosses get the 4-frame BossExplosions instead of debris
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
    for (let i = 0; i < this.fullCap; i++) {
      this.popActive[i] = 0;
      (this.pops[i] as Phaser.GameObjects.Image).setVisible(false);
    }
    this.world = world;
    this.bossId = -1;
    this.bossCash = 0;
    this.floatStart.fill(-Infinity);
    this.muzzleStart.fill(-Infinity);
    this.stopShake();
    const ev = world.events;
    this.offs = [
      ev.on('layerPopped', (e) => {
        this.spawnPop(e.unitType, e.x, e.y);
        if (e.unitId === this.bossId) {
          this.bossCash += e.cash;
          this.bossX = e.x;
          this.bossY = e.y;
        }
      }),
      ev.on('unitLeaked', (e) => this.flashLeak(e.lane, e.x, e.y)),
      ev.on('bossDamaged', (e) => {
        if (e.unitId !== this.bossId) {
          this.bossId = e.unitId;
          this.bossCash = 0;
        }
        this.shake(JUICE.shakeMs, JUICE.shakeIntensity, JUICE.shakeCooldownMs);
      }),
      ev.on('unitRemoved', (e) => {
        if (e.unitId !== this.bossId) return;
        if (e.reason === 'destroyed') {
          if (this.bossCash > 0) this.spawnFloat(this.bossX, this.bossY, this.bossCash);
          this.shake(JUICE.bossDeathShakeMs, JUICE.bossDeathShakeIntensity, 0);
        }
        this.bossId = -1;
        this.bossCash = 0;
      }),
      ev.on('cashChanged', (e) => {
        if (e.delta <= 0 || e.towerId < 0) return;
        if (!(JUICE.floatReasons as readonly string[]).includes(e.reason)) return;
        const t = this.world?.getTower(e.towerId);
        if (t) this.spawnFloat(t.state.x, t.state.y - FEEL.towerDisplay / 2, e.delta);
      }),
      // P2-22: economy payouts / collects / withdrawals (positioned by the sim)
      ev.on('towerCash', (e) => {
        if (e.amount > 0) this.spawnFloat(e.x, e.y - FEEL.towerDisplay / 2, e.amount);
      }),
      ev.on('projectileFired', (e) => this.spawnMuzzle(e.x, e.y, e.dirX, e.dirY)),
    ];
  }

  /** Advance animations; `nowMs` is the scene clock. */
  update(nowMs: number): void {
    this.now = nowMs;
    const life = FEEL.popMs;
    for (let i = 0; i < this.fullCap; i++) {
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
    this.updateFloats(nowMs);
    this.updateMuzzle(nowMs);
    this.updateShake(nowMs);
  }

  private updateFloats(nowMs: number): void {
    const texts = this.floats;
    if (!texts) return;
    for (let i = 0; i < texts.length; i++) {
      const t = texts[i] as Phaser.GameObjects.Text;
      if (!t.visible) continue;
      const p = floatProgress(nowMs, this.floatStart[i] as number, JUICE.floatMs);
      if (p < 0) {
        t.setVisible(false);
        continue;
      }
      t.setY((this.floatY[i] as number) - floatRise(p, JUICE.floatRisePx));
      t.setAlpha(floatAlpha(p));
    }
  }

  private updateMuzzle(nowMs: number): void {
    const outer = this.muzzleOuter;
    const core = this.muzzleCore;
    if (!outer || !core) return;
    let active = false;
    for (let i = 0; i < JUICE.muzzlePool; i++) {
      const o = outer[i] as Phaser.GameObjects.Image;
      const c = core[i] as Phaser.GameObjects.Image;
      const t = (nowMs - (this.muzzleStart[i] as number)) / JUICE.muzzleMs;
      if (!(t >= 0 && t < 1)) {
        if (o.visible) {
          o.setVisible(false);
          c.setVisible(false);
        }
        continue;
      }
      active = true;
      const x = this.muzzleX[i] as number;
      const y = this.muzzleY[i] as number;
      const ro = JUICE.muzzleRadius * (1 - 0.5 * t);
      const rc = JUICE.muzzleRadius * 0.5 * (1 - t);
      o.setPosition(x, y)
        .setDisplaySize(ro * 2, ro * 2)
        .setAlpha(0.85 * (1 - t));
      c.setPosition(x, y)
        .setDisplaySize(rc * 2, rc * 2)
        .setAlpha(1 - t);
      if (!o.visible) {
        o.setVisible(true);
        c.setVisible(true);
      }
    }
    this.muzzleDrawn = active;
  }

  private updateShake(nowMs: number): void {
    if (!this.shaking) return;
    const cam = this.scene.cameras.main;
    const o = shakeOffset(
      nowMs - this.shakeStart,
      this.shakeMs,
      this.shakeAmp,
      JUICE.shakeFreqX,
      JUICE.shakeFreqY,
      this.shakeOut,
    );
    cam.scrollX = o.x;
    cam.scrollY = o.y;
    if (nowMs - this.shakeStart >= this.shakeMs) this.stopShake();
  }

  private stopShake(): void {
    if (!this.shaking) return;
    this.shaking = false;
    const cam = this.scene.cameras.main;
    cam.scrollX = 0;
    cam.scrollY = 0;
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
    for (const im of this.muzzleOuter ?? []) im.destroy();
    for (const im of this.muzzleCore ?? []) im.destroy();
    for (const t of this.floats ?? []) t.destroy();
    this.stopShake();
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

  /**
   * Shake the play area only: the main camera scrolls, and every HUD root has scroll factor 0.
   * Off in Graphics Low. `cooldownMs` rate-limits repeated hits.
   */
  private shake(ms: number, intensity: number, cooldownMs: number): void {
    if (this.reducedEffects) return;
    if (this.now - this.lastShake < cooldownMs) return;
    this.lastShake = this.now;
    this.shakeStart = this.now;
    this.shakeMs = ms;
    this.shakeAmp = intensity * PLAY_AREA.w;
    this.shaking = true;
  }

  private spawnFloat(x: number, y: number, amount: number): void {
    if (!this.floats) {
      this.floats = [];
      for (let i = 0; i < JUICE.floatPool; i++) {
        this.floats.push(
          this.scene.add
            .text(0, 0, '', {
              fontFamily: 'system-ui, "Segoe UI", Roboto, sans-serif',
              fontSize: `${JUICE.floatFontPx}px`,
              fontStyle: 'bold',
              color: JUICE.floatColor,
              stroke: JUICE.floatStroke,
              strokeThickness: 5,
            })
            .setOrigin(0.5)
            .setDepth(DEPTHS.effects + 2)
            .setVisible(false),
        );
      }
    }
    const i = this.floatNext;
    this.floatNext = (i + 1) % JUICE.floatPool;
    const t = this.floats[i] as Phaser.GameObjects.Text;
    t.setText(formatFloatCash(amount));
    this.floatX[i] = x;
    this.floatY[i] = y;
    this.floatStart[i] = this.now;
    t.setPosition(x, y).setAlpha(1).setVisible(true);
  }

  private spawnMuzzle(x: number, y: number, dirX: number, dirY: number): void {
    if (!this.muzzleOuter || !this.muzzleCore) {
      const key = ensureDotTexture(this.scene);
      const mk = (tint: number): Phaser.GameObjects.Image =>
        this.scene.add
          .image(-100, -100, key)
          .setDepth(DEPTHS.effects + 1)
          .setTint(tint)
          .setVisible(false);
      this.muzzleOuter = [];
      this.muzzleCore = [];
      // Outer before core so the core draws on top (same depth, insertion order).
      for (let k = 0; k < JUICE.muzzlePool; k++) this.muzzleOuter.push(mk(JUICE.muzzleColor));
      for (let k = 0; k < JUICE.muzzlePool; k++) this.muzzleCore.push(mk(JUICE.muzzleCoreColor));
    }
    const i = this.muzzleNext;
    this.muzzleNext = (i + 1) % JUICE.muzzlePool;
    this.muzzleX[i] = x + dirX * JUICE.muzzleForwardPx;
    this.muzzleY[i] = y + dirY * JUICE.muzzleForwardPx;
    this.muzzleStart[i] = this.now;
  }
}
