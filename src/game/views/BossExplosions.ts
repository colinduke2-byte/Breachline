/**
 * Boss death (P2-22 pop art, P7-52 multi-stage explosion). Every time a boss LAYER is destroyed
 * (`layerPopped` of a boss type: Titan -> Dreadnoughts, Carrier -> Bulwarks, ...):
 * 1. the layer's 4-frame `unit-<boss>-pop-0..3` art plays where it has some (pooled Images);
 * 2. a staged explosion, scaled by the boss's hitbox size: a white-hot flash, a layered fireball
 *    (additive), outlined debris shards in the boss's colours flying out under gravity, a
 *    shockwave ring and rising smoke;
 * 3. a camera shake scaled by boss size (on the scroll, like Effects, so the HUD stays still;
 *    `CameraOffset` yields to Effects' own shake).
 * When it was the LAST boss alive (no boss-type unit left after the pop, children included) it
 * is the finale: a screen flash, a longer shake and a 150 ms visual slow-mo (`bossSlowMo`, which
 * only paces the stepper in Game.ts; the sim is untouched).
 * Graphics Low: flash + fireball + ring only, no shake, no slow-mo. Reduce motion: no shake, no
 * slow-mo, no screen flash. Fixed slots (`BOSS_FX.death.slots`, the oldest recycled) drawn by two
 * Graphics: no per-frame allocation. The generic pop debris (Effects) skips bosses.
 */
import type Phaser from 'phaser';
import type { World } from '@sim/world';
import { FEEL } from '../config';
import { DEPTHS } from '../config';
import { PLAY_AREA } from '../layout';
import { VIEWS } from './viewsConfig';
import { motionPrefs } from '../ui/transitions';
import { BOSS_FX } from './boss/bossFxConfig';
import { deathStages, newDeathStages, shade, shakeFor, shardAt } from './boss/bossFxMath';
import { bossSlowMo } from './boss/slowMo';
import { CameraOffset } from './boss/cameraOffset';
import { shakeOffset } from './effectsMath';
import { screenFlashGate } from '../render/fx/screenFlash';

const B = VIEWS.boss;
const D = BOSS_FX.death;

/** One death in flight. */
interface DeathSlot {
  active: boolean;
  final: boolean;
  /** G7-D1: the finale won the shared full-screen flash gate (screenFlash.ts). */
  flashOk: boolean;
  start: number;
  x: number;
  y: number;
  /** Display size of the boss (px). */
  size: number;
  seed: number;
  colors: [number, number, number, number];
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
  // P7-52 death sequences
  private readonly slots: DeathSlot[] = Array.from({ length: D.slots }, () => ({
    active: false,
    final: false,
    flashOk: false,
    start: 0,
    x: 0,
    y: 0,
    size: 0,
    seed: 0,
    colors: [0, 0, 0, 0] as [number, number, number, number],
  }));
  private fireG: Phaser.GameObjects.Graphics | null = null;
  private g: Phaser.GameObjects.Graphics | null = null;
  private flashR: Phaser.GameObjects.Rectangle | null = null;
  private nextSlot = 0;
  private world: World | null = null;
  private bossInfo = new Map<string, { size: number; color: number }>();
  private isBossType: Uint8Array = new Uint8Array(0);
  private readonly st = newDeathStages();
  private readonly sh = { dx: 0, dy: 0, rot: 0, alpha: 0, scale: 0 };
  private drawn = false;
  private readonly cam = new CameraOffset();
  private pendingFinal = -1;
  private shakeStart = -Infinity;
  private shakeMs = 0;
  private shakeAmp = 0;
  private readonly shakeOut = { x: 0, y: 0 };
  /** Deaths / finales started since setWorld (tests / e2e). */
  deaths = 0;
  finales = 0;

  constructor(private readonly scene: Phaser.Scene) {
    if (typeof window !== 'undefined')
      (
        window as unknown as {
          __breachlineBossDeaths?: () => { deaths: number; finales: number; active: number };
        }
      ).__breachlineBossDeaths = () => ({
        deaths: this.deaths,
        finales: this.finales,
        active: this.activeDeaths,
      });
  }

  setWorld(world: World): void {
    for (const off of this.offs) off();
    this.world = world;
    const tex = this.scene.textures;
    this.arts = new Map();
    this.bossInfo = new Map();
    this.isBossType = Uint8Array.from(world.content.units, (u) => (u.def.boss ? 1 : 0));
    for (const u of world.content.units) {
      if (!u.def.boss) continue;
      this.bossInfo.set(u.def.id, {
        size: u.def.size * FEEL.unitDisplayPerSize,
        color: parseInt(u.def.layerColor.slice(1), 16),
      });
      const frames = [0, 1, 2, 3].map((i) => `${u.def.visualKey}-pop-${i}`);
      if (!frames.every((k) => tex.exists(k))) continue;
      this.arts.set(u.def.id, {
        frames,
        size: u.def.size * FEEL.unitDisplayPerSize * B.explosionScale,
      });
    }
    this.start.fill(-Infinity);
    for (const s of this.pool) s.setVisible(false);
    for (const sl of this.slots) sl.active = false;
    this.deaths = this.finales = 0;
    this.pendingFinal = -1;
    bossSlowMo.reset();
    screenFlashGate.reset(); // G7-D1: a new world starts with no flash history
    this.shakeStart = -Infinity;
    this.shakeAmp = 0;
    if (this.cam.engaged) this.cam.release(this.scene.cameras.main);
    this.hideDeath();
    this.offs = [
      world.events.on('layerPopped', (e) => {
        this.spawn(e.unitType, e.x, e.y);
        const info = this.bossInfo.get(e.unitType);
        if (!info) return;
        const slot = this.startDeath(e.x, e.y, info.size, info.color);
        // several bosses can die in one tick: only the last one flushed becomes the finale
        if (!this.anyBossAlive()) this.pendingFinal = slot;
      }),
    ];
  }

  /** Is any boss-type unit alive (events flush after the tick, so children are counted)? */
  private anyBossAlive(): boolean {
    const w = this.world;
    if (!w) return false;
    const u = w.units;
    for (let i = 0; i < u.count; i++)
      if (u.alive[i] === 1 && this.isBossType[u.type[i] as number] === 1) return true;
    return false;
  }

  /** Active death sequences (tests / debug). */
  get activeDeaths(): number {
    let n = 0;
    for (const sl of this.slots) if (sl.active) n++;
    return n;
  }

  /** Active pop-art explosions (tests / debug). */
  get active(): number {
    let n = 0;
    for (let i = 0; i < B.explosionPool; i++) if (this.pool[i]?.visible) n++;
    return n;
  }

  update(nowMs: number): void {
    this.now = nowMs;
    if (this.pendingFinal >= 0) {
      this.promoteFinal(this.pendingFinal);
      this.pendingFinal = -1;
    }
    this.updateDeath(nowMs);
    this.updateShake(nowMs);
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
    this.fireG?.destroy();
    this.g?.destroy();
    this.flashR?.destroy();
    this.fireG = this.g = null;
    this.flashR = null;
    bossSlowMo.reset();
  }

  // ------------------------------------------------------------ P7-52 death sequence

  /** Shaking the camera scroll right now (tests / debug). */
  get shaking(): boolean {
    return this.shakeStart !== -Infinity;
  }

  private updateShake(now: number): void {
    if (this.shakeStart === -Infinity) return;
    const cam = this.scene.cameras.main;
    const ms = now - this.shakeStart;
    if (ms >= this.shakeMs || ms < 0) {
      this.shakeStart = -Infinity;
      this.shakeAmp = 0;
      this.cam.release(cam);
      return;
    }
    const o = shakeOffset(
      ms,
      this.shakeMs,
      this.shakeAmp,
      D.shakeFreqX,
      D.shakeFreqY,
      this.shakeOut,
    );
    this.cam.apply(cam, o.x, o.y);
  }

  private ensureDeathObjects(): void {
    if (this.g) return;
    const s = this.scene;
    this.g = s.add.graphics().setDepth(D.depth);
    this.fireG = s.add
      .graphics()
      .setDepth(D.depth + 0.5)
      .setBlendMode('ADD');
    this.flashR = s.add
      .rectangle(PLAY_AREA.w / 2, PLAY_AREA.h / 2, PLAY_AREA.w, PLAY_AREA.h, 0xffffff, 1)
      .setDepth(D.depth + 1)
      .setScrollFactor(0)
      .setVisible(false);
  }

  private hideDeath(): void {
    this.g?.clear();
    this.fireG?.clear();
    this.flashR?.setVisible(false);
    this.drawn = false;
  }

  /** Start a death in the next slot (not a finale yet); returns the slot. */
  private startDeath(x: number, y: number, size: number, color: number): number {
    this.ensureDeathObjects();
    const i = this.nextSlot;
    this.nextSlot = (i + 1) % D.slots;
    const sl = this.slots[i] as DeathSlot;
    sl.active = true;
    sl.final = false;
    sl.flashOk = false;
    sl.start = this.now;
    sl.x = x;
    sl.y = y;
    sl.size = size;
    sl.seed = (x * 31 + y * 17 + this.deaths * 7) | 0;
    sl.colors[0] = color;
    sl.colors[1] = shade(color, 0.35);
    sl.colors[2] = shade(color, -0.3);
    sl.colors[3] = 0xffb02e;
    this.deaths++;
    this.shake(size, false);
    return i;
  }

  /** The last boss alive died in slot `i`: bigger fireball and ring, screen flash, slow-mo. */
  private promoteFinal(i: number): void {
    const sl = this.slots[i] as DeathSlot;
    if (!sl.active) return;
    sl.final = true;
    sl.start = this.now;
    this.finales++;
    this.shake(sl.size, true);
    const prefs = motionPrefs();
    sl.flashOk = !prefs.low && !prefs.reduce && screenFlashGate.request(this.now);
    if (!prefs.low && !prefs.reduce) bossSlowMo.trigger(this.now);
  }

  private shake(size: number, final: boolean): void {
    const prefs = motionPrefs();
    if (prefs.low || prefs.reduce) return;
    const s = shakeFor(size / FEEL.unitDisplayPerSize, final);
    const amp = s.intensity * PLAY_AREA.w;
    // a bigger shake overrides a fading smaller one
    const left = this.shakeAmp * Math.max(0, 1 - (this.now - this.shakeStart) / this.shakeMs);
    if (amp >= left) {
      this.shakeStart = this.now;
      this.shakeMs = s.ms;
      this.shakeAmp = amp;
    }
  }

  private updateDeath(now: number): void {
    const g = this.g;
    const fg = this.fireG;
    if (!g || !fg) return;
    if (this.drawn) {
      g.clear();
      fg.clear();
    }
    const prefs = motionPrefs();
    let any = false;
    let flash = 0;
    const st = this.st;
    const sh = this.sh;
    for (let i = 0; i < D.slots; i++) {
      const sl = this.slots[i] as DeathSlot;
      if (!sl.active) continue;
      const ms = now - sl.start;
      deathStages(ms, prefs.low, st);
      if (st.done) {
        sl.active = false;
        continue;
      }
      any = true;
      const R = sl.size * 0.5;
      // smoke (under everything else): puffs drifting out and up, swelling and fading
      if (st.smoke >= 0) {
        const n = prefs.low ? D.smokeLowCount : D.smokeCount;
        const t = st.smoke;
        for (let k = 0; k < n; k++) {
          const ang = (k / n) * Math.PI * 2 + (sl.seed & 7);
          const d = R * (0.5 + 1.1 * t) * (0.7 + (0.5 * ((k * 37) % 10)) / 10);
          const rad = R * (0.28 + 0.4 * t);
          g.fillStyle(D.smokeColor, D.smokeAlpha * (1 - t) * Math.min(1, t * 6));
          g.fillCircle(
            sl.x + Math.cos(ang) * d,
            sl.y + Math.sin(ang) * d * 0.6 - D.smokeRise * t,
            rad,
          );
        }
      }
      // fireball, cartoon style: outlined red puffs, orange puffs, a hot core (outer layers
      // here, the additive core with the flash below)
      if (st.fireball >= 0) this.fireball(g, fg, sl, st.fireball, R);
      // shockwave ring
      if (st.ring >= 0) {
        const t = st.ring;
        const e = 1 - (1 - t) ** 3;
        g.lineStyle(Math.max(2, 12 * (1 - t)), D.ringColor, 0.9 * (1 - t));
        g.strokeCircle(sl.x, sl.y, R * D.ringR * (0.3 + 0.7 * e) * (sl.final ? 1.3 : 1));
      }
      // debris shards: outlined triangles in the boss's colours
      if (st.debris >= 0) {
        const n = D.debrisCount;
        for (let k = 0; k < n; k++) {
          shardAt(k, n, sl.seed, st.debris, sl.size / FEEL.unitDisplayPerSize, sh);
          const cx = sl.x + sh.dx;
          const cy = sl.y + sh.dy;
          const r = sl.size * D.debrisSize * sh.scale;
          const c = Math.cos(sh.rot);
          const s = Math.sin(sh.rot);
          const x1 = cx + c * r;
          const y1 = cy + s * r;
          const x2 = cx + (-c * 0.6 - s * 0.7) * r;
          const y2 = cy + (-s * 0.6 + c * 0.7) * r;
          const x3 = cx + (-c * 0.5 + s * 0.8) * r;
          const y3 = cy + (-s * 0.5 - c * 0.8) * r;
          g.fillStyle(sl.colors[k % 4] as number, sh.alpha);
          g.fillTriangle(x1, y1, x2, y2, x3, y3);
          g.lineStyle(2, D.ink, sh.alpha);
          g.strokeTriangle(x1, y1, x2, y2, x3, y3);
        }
      }
      // white-hot flash
      if (st.flash >= 0) {
        fg.fillStyle(0xffffff, st.flash);
        fg.fillCircle(sl.x, sl.y, R * D.flashR * (1.4 - st.flash * 0.4));
        if (sl.final && sl.flashOk && ms < D.screenFlashMs)
          flash = Math.max(flash, D.screenFlashAlpha * (1 - ms / D.screenFlashMs));
      }
    }
    this.drawn = any;
    const fr = this.flashR as Phaser.GameObjects.Rectangle;
    if (flash > 0 && !prefs.reduce && !prefs.low) fr.setAlpha(flash).setVisible(true);
    else if (fr.visible) fr.setVisible(false);
  }

  /** The fireball at progress t: puffs around the centre that swell, then shrink and fade. */
  private fireball(
    g: Phaser.GameObjects.Graphics,
    fg: Phaser.GameObjects.Graphics,
    sl: DeathSlot,
    t: number,
    R: number,
  ): void {
    const n = D.fireballPuffs;
    const grow = 1 - (1 - Math.min(1, t * 2.5)) ** 2;
    const shrink = t < 0.5 ? 1 : 1 - (t - 0.5) / 0.5;
    const base = R * D.fireballR * (sl.final ? 1.25 : 1) * grow;
    const a = t < 0.75 ? 1 : 1 - (t - 0.75) / 0.25;
    // outline pass, then the three colour layers (outer red, orange, yellow)
    for (let layer = -1; layer < 3; layer++) {
      const col = layer < 0 ? D.ink : (D.fireballColors[2 - layer] as number);
      const k = layer < 0 ? 0 : layer;
      const scale = (1 - k * 0.24) * (0.55 + 0.45 * shrink);
      g.fillStyle(col, a);
      for (let p = 0; p < n; p++) {
        const ang = (p / n) * Math.PI * 2 + (sl.seed % 13) * 0.3 + k * 0.4;
        const off = base * (0.42 - k * 0.1) * (0.8 + 0.4 * (((p * 7 + sl.seed) & 7) / 7));
        const r = base * 0.5 * scale * (0.85 + 0.3 * (((p * 5 + sl.seed) & 3) / 3));
        g.fillCircle(
          sl.x + Math.cos(ang) * off,
          sl.y + Math.sin(ang) * off - k * R * 0.05,
          r + (layer < 0 ? 4 : 0),
        );
      }
    }
    // hot core (additive)
    fg.fillStyle(D.fireballColors[0] as number, 0.85 * a * shrink);
    fg.fillCircle(sl.x, sl.y - R * 0.1, base * 0.38 * (0.6 + 0.4 * shrink));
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
