/**
 * Round feel (P5-51): "ROUND N" and "Round cleared +$X" banners, a gold flourish every 10th round,
 * and leak feedback (red vignette pulse plus a shaking "-N" at the life counter).
 *
 * TODO (docs/requests.md, P5-51): the real life counter belongs to the HUD (P5-53); until it offers
 * a shake hook, the shake is a floating "-N" drawn at the counter's spot (`JUICE.leak.counter*`).
 * Reduce motion: banners only fade (no slide or scale), no ring burst, no shake or rise.
 */
import type Phaser from 'phaser';
import type { World } from '@sim/world';
import { PLAY_AREA } from '../layout';
import { motionPrefs } from '../ui/transitions';
import { ensureVignette } from './BossJuice';
import { JUICE } from './juiceConfig';
import {
  bannerFrame,
  clearedBannerText,
  counterShakeX,
  isMilestoneRound,
  roundBannerText,
  vignetteAlpha,
} from './juiceMath';

const R = JUICE.round;
const L = JUICE.leak;

interface Banner {
  text: Phaser.GameObjects.Text;
  start: number;
  ms: number;
  restY: number;
}

export class RoundJuice {
  private readonly round: Banner;
  private readonly cleared: Banner;
  private readonly ring: Phaser.GameObjects.Graphics;
  private ringStart = -Infinity;
  private readonly vignette: Phaser.GameObjects.Image;
  private vigStart = -Infinity;
  private vigLives = 1;
  private readonly lost: Phaser.GameObjects.Text;
  private lostStart = -Infinity;
  private offs: (() => void)[] = [];

  constructor(scene: Phaser.Scene) {
    const mk = (fontPx: number, color: string, restY: number): Banner => ({
      text: scene.add
        .text(PLAY_AREA.w / 2, restY, '', {
          fontFamily: 'system-ui, sans-serif',
          fontSize: `${fontPx}px`,
          fontStyle: 'bold',
          color,
          stroke: R.stroke,
          strokeThickness: 8,
        })
        .setOrigin(0.5)
        .setDepth(R.depth)
        .setScrollFactor(0)
        .setVisible(false),
      start: -Infinity,
      ms: R.bannerMs,
      restY,
    });
    this.round = mk(R.fontPx, R.textColor, R.bannerY);
    this.cleared = mk(R.clearedFontPx, R.clearedColor, R.clearedY);
    this.ring = scene.add.graphics().setDepth(R.depth - 1).setScrollFactor(0).setVisible(false);
    this.vignette = scene.add
      .image(PLAY_AREA.w / 2, PLAY_AREA.h / 2, ensureVignette(scene))
      .setDisplaySize(PLAY_AREA.w, PLAY_AREA.h)
      .setDepth(L.depth)
      .setScrollFactor(0)
      .setAlpha(0)
      .setVisible(false);
    this.lost = scene.add
      .text(L.counterX, L.counterY, '', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: `${L.fontPx}px`,
        fontStyle: 'bold',
        color: L.color,
        stroke: R.stroke,
        strokeThickness: 5,
      })
      .setDepth(L.depth + 1)
      .setScrollFactor(0)
      .setVisible(false);
  }

  setWorld(world: World): void {
    for (const off of this.offs) off();
    this.hideAll();
    const ev = world.events;
    this.offs = [
      ev.on('roundStarted', (e) => this.onRoundStart(e.round)),
      ev.on('roundEnded', (e) => this.onRoundEnd(e.bonus)),
      ev.on('unitLeaked', (e) => this.onLeak(e.livesLost)),
    ];
  }

  private hideAll(): void {
    for (const b of [this.round, this.cleared]) {
      b.start = -Infinity;
      b.text.setVisible(false);
    }
    this.ring.clear().setVisible(false);
    this.ringStart = -Infinity;
    this.vigStart = this.lostStart = -Infinity;
    this.vignette.setVisible(false);
    this.lost.setVisible(false);
  }

  private now = 0;

  private onRoundStart(round: number): void {
    const milestone = isMilestoneRound(round);
    const t = this.round;
    t.text
      .setText(milestone ? `ROUND ${round}!` : roundBannerText(round))
      .setColor(milestone ? R.milestoneColor : R.textColor)
      .setFontSize(milestone ? R.milestoneFontPx : R.fontPx);
    t.ms = milestone ? R.milestoneMs : R.bannerMs;
    // P7-54: the HUD round splash (ui/hud/fx/roundSplash.ts) is the single "ROUND N" banner now;
    // this text stays hidden (t.start untouched) and only the milestone ring flourish plays.
    if (milestone && !motionPrefs().reduce) this.ringStart = this.now;
  }

  private onRoundEnd(bonus: number): void {
    const b = this.cleared;
    b.text.setText(clearedBannerText(bonus));
    b.ms = R.clearedMs;
    b.start = this.now;
  }

  private onLeak(lives: number): void {
    // G7 N1 (photosensitivity): a pulse already running is not restarted, so a stream of leaks
    // reads as one held red edge instead of strobing; it just takes the larger loss.
    if (this.vigStart === -Infinity) {
      this.vigStart = this.now;
      this.vigLives = Math.max(1, lives);
    } else {
      this.vigLives = Math.max(this.vigLives, lives);
    }
    this.lostStart = this.now;
    this.lost.setText(`-${Math.max(1, lives)}`);
  }

  update(now: number): void {
    this.now = now;
    const reduce = motionPrefs().reduce;
    for (const b of [this.round, this.cleared]) {
      if (b.start === -Infinity) continue;
      const t = (now - b.start) / b.ms;
      if (t >= 1) {
        b.start = -Infinity;
        b.text.setVisible(false);
        continue;
      }
      const f = bannerFrame(t, R.slidePx, reduce);
      b.text.setVisible(true).setAlpha(f.alpha).setScale(f.scale).setY(b.restY + f.dy);
    }
    // milestone ring
    if (this.ringStart !== -Infinity) {
      const t = (now - this.ringStart) / R.milestoneRingMs;
      if (t >= 1) {
        this.ringStart = -Infinity;
        this.ring.clear().setVisible(false);
      } else {
        const e = 1 - (1 - t) ** 3;
        this.ring.clear().setVisible(true);
        this.ring.lineStyle(10 * (1 - t) + 2, 0xffd84a, 1 - t);
        this.ring.strokeCircle(PLAY_AREA.w / 2, R.bannerY, R.milestoneRingRadius * e);
      }
    }
    // leak vignette
    if (this.vigStart !== -Infinity) {
      const t = (now - this.vigStart) / L.vignetteMs;
      if (t >= 1) {
        this.vigStart = -Infinity;
        this.vignette.setVisible(false);
      } else this.vignette.setVisible(true).setAlpha(vignetteAlpha(t, this.vigLives));
    }
    // life counter feedback
    if (this.lostStart !== -Infinity) {
      const ms = now - this.lostStart;
      if (ms >= L.floatMs) {
        this.lostStart = -Infinity;
        this.lost.setVisible(false);
      } else {
        const k = ms / L.floatMs;
        const x = reduce ? 0 : counterShakeX(ms);
        this.lost
          .setVisible(true)
          .setPosition(L.counterX + 120 + x, L.counterY - (reduce ? 0 : L.floatRisePx * k))
          .setAlpha(1 - k * k);
      }
    }
  }

  destroy(): void {
    for (const off of this.offs) off();
    this.round.text.destroy();
    this.cleared.text.destroy();
    this.ring.destroy();
    this.vignette.destroy();
    this.lost.destroy();
  }
}
