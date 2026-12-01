/**
 * P7-54: the round-start splash ("ROUND 37" stamped at the centre top for 0.8 s; "BOSS ROUND"
 * bigger and red, 1.3 s). Two parts:
 * - pure model (`splashFrame`, `roundBossName`): timing, alpha and scale from the age, and which
 *   rounds have a boss (read from the round data, so no tuning lives here);
 * - `RoundSplash`: three pooled game objects created ONCE (backing bar, title, subtitle); a
 *   splash only sets text, alpha and scale (no per-frame allocation).
 * Reduce motion: no slam and no bar, the text just fades in and out.
 */
import type Phaser from 'phaser';
import { NO_BAKE } from '../../bake';
import { C, DEPTH, FONT, FX_UI, T } from '../theme';
import { textStyle } from '../widgets';
import { splashFrame } from './model';
export { roundBossName, splashFrame, splashDuration } from './model';

const S = FX_UI.splash;

type Container = Phaser.GameObjects.Container;

/** Pooled splash objects; `start` begins a splash, `tick` advances it (cheap when idle). */
export class RoundSplash {
  private readonly root: Container;
  private readonly bar: Phaser.GameObjects.Graphics;
  private readonly title: Phaser.GameObjects.Text;
  private readonly sub: Phaser.GameObjects.Text;
  private startedAt = -1;
  private boss = false;

  constructor(
    private readonly scene: Phaser.Scene,
    /** Logical x of the splash centre (the middle of the play area). */
    centerX: number,
  ) {
    this.root = scene.add.container(centerX, S.y).setDepth(DEPTH.toast).setScrollFactor(0);
    this.root.setVisible(false);
    this.bar = scene.add.graphics();
    this.bar.setData(NO_BAKE, true);
    this.title = scene.add
      .text(0, 0, '', {
        ...textStyle(S.fontSize, T.white),
        fontFamily: FONT,
        strokeThickness: 10,
      })
      .setOrigin(0.5);
    this.sub = scene.add
      .text(0, 0, '', { ...textStyle(30, T.yellow), strokeThickness: 6 })
      .setOrigin(0.5);
    this.root.add([this.bar, this.title, this.sub]);
    this.root.setData(NO_BAKE, true);
  }

  /** Is a splash on screen? */
  get active(): boolean {
    return this.startedAt >= 0;
  }

  /** Begin the splash of `round` (boss styling when `boss`; `bossName` goes on the subtitle). */
  start(round: number, boss: boolean, bossName: string | null, reduce: boolean): void {
    this.startedAt = this.scene.time.now;
    this.boss = boss;
    const size = boss ? FX_UI.splash.bossFontSize : FX_UI.splash.fontSize;
    this.title.setFontSize(size);
    this.title.setText(boss ? 'BOSS ROUND' : `ROUND ${round}`);
    this.title.setColor(boss ? '#ff6b6b' : T.white);
    this.sub.setText(
      boss ? `ROUND ${round}${bossName ? `  ·  ${bossName.toUpperCase()}` : ''}` : '',
    );
    this.sub.setY(size * 0.72);
    const w = Math.max(this.title.width, this.sub.width) + 90;
    const h = boss ? size + 78 : size + 30;
    const cy = boss ? size * 0.36 : 0;
    this.bar.clear();
    if (!reduce) {
      const col = boss ? FX_UI.splash.bossColor : C.cyan;
      this.bar.fillStyle(C.ink, 0.72);
      this.bar.fillRoundedRect(-w / 2, cy - h / 2, w, h, 18);
      this.bar.lineStyle(4, col, 1);
      this.bar.strokeRoundedRect(-w / 2, cy - h / 2, w, h, 18);
      this.bar.fillStyle(col, 0.9);
      this.bar.fillRect(-w / 2 + 18, cy - h / 2 + 5, w - 36, 4);
      this.bar.fillRect(-w / 2 + 18, cy + h / 2 - 9, w - 36, 4);
    }
    this.root.setVisible(true);
    this.tick(reduce);
  }

  /** Advance one frame; hides the splash when over. No allocation. */
  tick(reduce: boolean): void {
    if (this.startedAt < 0) return;
    const f = splashFrame(this.scene.time.now - this.startedAt, this.boss, reduce);
    if (!f.active) {
      this.startedAt = -1;
      this.root.setVisible(false);
      return;
    }
    this.root.setAlpha(f.alpha);
    this.root.setScale(f.scale);
  }

  /** Test hook: what the splash currently shows. */
  peek(): { visible: boolean; title: string; sub: string; alpha: number } {
    return {
      visible: this.root.visible,
      title: this.title.text,
      sub: this.sub.text,
      alpha: this.root.alpha,
    };
  }

  destroy(): void {
    this.root.destroy();
  }
}
