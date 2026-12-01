/**
 * Hero and Support Drop FX (P3-32), pooled:
 * - `heroLeveled`: a gold ring burst at the hero plus a "LEVEL N" float.
 * - `supportDropUsed`: orbital strike = a scorch sprite at the target (the column is TowerFx's);
 *   shield patch = the `world-shield-patch` sprite pulsing at the Core with a ring and "+N lives";
 *   cash crate = `world-cash-crate` falling onto a spot by the Core, then a "+$N" float
 *   (amount from the drop's own `cashChanged`, reason 'supportDrop').
 * Slots live in fixed rings (the oldest is recycled when full); Text objects are created lazily.
 * Graphics Low skips the second ring and the scorch.
 */
import { RENDER } from '../render/renderConfig'; // P7-00: tower art size
import type Phaser from 'phaser';
import { BLEND_NORMAL } from '../render/fx/phaserConsts';
import type { World } from '@sim/world';
import { DEPTHS } from '../config';
import { SUPPORT_FX as S } from './supportFxConfig';
import { coreSpot, crateFall } from './supportFxMath';
import { easeOut, lerp } from './fxMath';

const K_NONE = 0;
const K_RING = 1;
const K_SCORCH = 2;
const K_SHIELD = 3;
const K_CRATE = 4;

const N = S.drop.pool;
const TEXTS = 8;

export class SupportFx {
  private readonly kind = new Uint8Array(N);
  private readonly start = new Float64Array(N);
  private readonly life = new Float64Array(N);
  private readonly px = new Float64Array(N);
  private readonly py = new Float64Array(N);
  private readonly val = new Float64Array(N);
  private readonly color = new Int32Array(N);
  private readonly amount = new Int32Array(N);
  private readonly imgs: Phaser.GameObjects.Image[] = [];
  private next = 0;
  private now = 0;
  private offs: (() => void)[] = [];
  private world: World | null = null;
  private core: { x: number; y: number } | null = null;
  private pendingCash = 0;
  private pendingLives = 0;
  private readonly texts: Phaser.GameObjects.Text[] = [];
  private readonly textStart = new Float64Array(TEXTS).fill(-Infinity);
  private readonly textLife = new Float64Array(TEXTS);
  private readonly textY = new Float64Array(TEXTS);
  private readonly textRise = new Float64Array(TEXTS);
  private textNext = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private reducedEffects: boolean,
  ) {}

  setReducedEffects(reduced: boolean): void {
    this.reducedEffects = reduced;
  }

  setWorld(world: World): void {
    for (const off of this.offs) off();
    this.kind.fill(K_NONE);
    for (const im of this.imgs) im.setVisible(false);
    this.textStart.fill(-Infinity);
    for (const t of this.texts) t.setVisible(false);
    this.world = world;
    this.core = coreSpot(world.content.lanes);
    this.pendingCash = this.pendingLives = 0;
    const ev = world.events;
    this.offs = [
      ev.on('heroLeveled', (e) => {
        const t = world.getTower(e.towerId);
        if (!t) return;
        const L = S.levelUp;
        this.add(K_RING, L.ringMs, t.state.x, t.state.y, L.ringRadius, L.ringColor, 0);
        if (!this.reducedEffects)
          this.add(K_RING, L.ring2Ms, t.state.x, t.state.y, L.ring2Radius, L.ring2Color, 0);
        this.text(
          `LEVEL ${e.level}`,
          t.state.x,
          t.state.y - RENDER.tower.artSize / 2,
          L.textColor,
          L.textFontPx,
          L.textMs,
          L.textRisePx,
        );
      }),
      // The drop's own payouts arrive right before `supportDropUsed`.
      ev.on('cashChanged', (e) => {
        if (e.reason === 'supportDrop' && e.delta > 0) this.pendingCash += e.delta;
      }),
      ev.on('livesChanged', (e) => {
        if (e.reason === 'supportDrop' && e.delta > 0) this.pendingLives += e.delta;
      }),
      ev.on('supportDropUsed', (e) => {
        const cash = this.pendingCash;
        const lives = this.pendingLives;
        this.pendingCash = this.pendingLives = 0;
        this.drop(e.dropId, e.hasPoint, e.x, e.y, cash, lives);
      }),
    ];
  }

  /** Live effect slots (tests / debug). */
  get active(): number {
    let c = 0;
    for (let i = 0; i < N; i++) if (this.kind[i] !== K_NONE) c++;
    return c;
  }

  private drop(
    id: string,
    hasPoint: boolean,
    x: number,
    y: number,
    cash: number,
    lives: number,
  ): void {
    const D = S.drop;
    const c = this.core ?? { x: 900, y: 450 };
    const at = { x: c.x + D.coreOffsetX, y: c.y };
    if (id === 'orbital-strike' || (hasPoint && cash === 0 && lives === 0)) {
      if (!this.reducedEffects) this.add(K_SCORCH, D.strike.ms, x, y, D.strike.size, 0xffffff, 0);
      return;
    }
    if (lives > 0 || id === 'shield-patch') {
      this.add(K_SHIELD, D.shield.ms, at.x, at.y, D.shield.size, D.shield.ringColor, lives);
      return;
    }
    if (cash > 0 || id === 'cash-crate') {
      this.add(
        K_CRATE,
        D.crate.fallMs + D.crate.restMs + D.crate.fadeMs,
        at.x,
        at.y + D.crate.offsetY,
        D.crate.size,
        0xffffff,
        cash,
      );
    }
  }

  private add(
    k: number,
    ms: number,
    x: number,
    y: number,
    v: number,
    col: number,
    amt: number,
  ): void {
    const i = this.next;
    this.next = (i + 1) % N;
    this.kind[i] = k;
    this.start[i] = this.now;
    this.life[i] = ms;
    this.px[i] = x;
    this.py[i] = y;
    this.val[i] = v;
    this.color[i] = col;
    this.amount[i] = amt;
    if (k === K_SHIELD) this.add(K_RING, S.drop.shield.ms, x, y, S.drop.shield.ringRadius, col, 0);
    if (k === K_SHIELD && amt > 0)
      this.text(
        `+${amt} lives`,
        x,
        y - v / 2,
        S.drop.shield.textColor,
        S.drop.textFontPx,
        S.drop.textMs,
        S.drop.textRisePx,
      );
  }

  private img(i: number, key: string): Phaser.GameObjects.Image | null {
    if (!this.scene.textures.exists(key)) return null;
    let im = this.imgs[i];
    if (!im) {
      im = this.scene.add.image(-100, -100, key).setDepth(S.drop.depth);
      this.imgs[i] = im;
    }
    if (im.texture.key !== key) im.setTexture(key);
    return im.setVisible(true).setBlendMode(BLEND_NORMAL).setDepth(S.drop.depth);
  }

  update(nowMs: number): void {
    this.now = nowMs;
    const D = S.drop;
    for (let i = 0; i < N; i++) {
      const k = this.kind[i] as number;
      if (k === K_NONE) continue;
      const s0 = this.start[i] as number;
      const life = this.life[i] as number;
      const el = nowMs - s0;
      if (el >= life) {
        this.kind[i] = K_NONE;
        this.imgs[i]?.setVisible(false);
        continue;
      }
      const t = el / life;
      const x = this.px[i] as number;
      const y = this.py[i] as number;
      const v = this.val[i] as number;
      const col = this.color[i] as number;
      switch (k) {
        case K_RING: {
          const im = this.img(i, 'proj-cryo');
          if (!im) break;
          const d = v * 2 * lerp(0.15, 1, easeOut(t));
          im.setDepth(DEPTHS.effects + 2);
          im.setPosition(x, y)
            .setDisplaySize(d, d)
            .setAlpha(0.9 * (1 - t))
            .setTint(col);
          break;
        }
        case K_SCORCH: {
          const im = this.img(i, 'world-orbital-strike');
          if (!im) break;
          const grow = lerp(0.4, 1, easeOut(Math.min(1, t * 3)));
          im.setPosition(x, y)
            .setDisplaySize(v * grow, v * grow)
            .setAlpha(1 - t * t)
            .clearTint();
          break;
        }
        case K_SHIELD: {
          const im = this.img(i, 'world-shield-patch');
          if (!im) break;
          const pulse = 1 + 0.12 * Math.sin(t * Math.PI * 4);
          const a = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85;
          im.setPosition(x, y)
            .setDisplaySize(v * pulse, v * pulse)
            .setAlpha(a)
            .clearTint();
          break;
        }
        case K_CRATE: {
          const im = this.img(i, 'world-cash-crate');
          if (!im) break;
          const fall = D.crate.fallMs;
          const landed = el >= fall;
          const h = landed ? 0 : crateFall(el / fall, D.crate.fallPx);
          const fade = el - fall - D.crate.restMs;
          const a = fade > 0 ? 1 - fade / D.crate.fadeMs : Math.min(1, el / 120);
          im.setPosition(x, y - h)
            .setDisplaySize(v, v)
            .setAlpha(a)
            .clearTint();
          if (landed && (this.amount[i] as number) !== 0) {
            this.text(
              `+$${this.amount[i]}`,
              x,
              y - v / 2,
              D.cashColor,
              D.textFontPx,
              D.textMs,
              D.textRisePx,
            );
            this.amount[i] = 0; // float once
          }
          break;
        }
      }
    }
    this.updateTexts(nowMs);
  }

  private text(
    msg: string,
    x: number,
    y: number,
    color: string,
    px: number,
    ms: number,
    rise: number,
  ): void {
    const i = this.textNext;
    this.textNext = (i + 1) % TEXTS;
    let t = this.texts[i];
    if (!t) {
      t = this.scene.add
        .text(0, 0, '', { fontFamily: 'sans-serif', fontStyle: 'bold' })
        .setOrigin(0.5)
        .setDepth(DEPTHS.effects + 4);
      this.texts[i] = t;
    }
    t.setText(msg)
      .setFontSize(px)
      .setColor(color)
      .setStroke(S.drop.textStroke, 5)
      .setPosition(x, y)
      .setAlpha(1)
      .setVisible(true);
    this.textStart[i] = this.now;
    this.textLife[i] = ms;
    this.textY[i] = y;
    this.textRise[i] = rise;
  }

  private updateTexts(nowMs: number): void {
    for (let i = 0; i < this.texts.length; i++) {
      const t = this.texts[i] as Phaser.GameObjects.Text;
      if (!t.visible) continue;
      const p = (nowMs - (this.textStart[i] as number)) / (this.textLife[i] as number);
      if (p >= 1 || p < 0) {
        t.setVisible(false);
        continue;
      }
      t.setY((this.textY[i] as number) - (this.textRise[i] as number) * easeOut(p));
      t.setAlpha(p < 0.6 ? 1 : 1 - (p - 0.6) / 0.4);
    }
  }

  get activeTexts(): number {
    let c = 0;
    for (const t of this.texts) if (t.visible) c++;
    return c;
  }

  destroy(): void {
    for (const off of this.offs) off();
    this.offs = [];
    for (const im of this.imgs) im?.destroy();
    this.imgs.length = 0;
    for (const t of this.texts) t.destroy();
    this.texts.length = 0;
  }
}
