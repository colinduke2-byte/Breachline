/**
 * P7-54: "+$123" cash pop-ups that float up from the Collect buttons (and from any screen point
 * the owning scene passes to `Hud.cashPopup`, e.g. an ore extractor). A fixed pool of Text
 * objects is created once; `spawn` reuses the oldest slot (so the count is capped and nothing is
 * allocated per pop-up), `tick` moves and fades the live ones. Reduce motion: no rise, just a
 * short fade in place. Pure timing is in `popupFrame`.
 */
import type Phaser from 'phaser';
import { NO_BAKE } from '../../bake';
import { DEPTH, FX_UI } from '../theme';
import { textStyle } from '../widgets';
import { popupFrame, popupText } from './model';
export { popupFrame, popupText } from './model';

const S = FX_UI.cash;

export class CashPopups {
  private readonly texts: Phaser.GameObjects.Text[] = [];
  private readonly born: number[] = [];
  private readonly x: number[] = [];
  private readonly y: number[] = [];
  private next = 0;
  private live = 0;

  constructor(private readonly scene: Phaser.Scene) {
    for (let i = 0; i < S.pool; i++) {
      const t = scene.add
        .text(0, 0, '', { ...textStyle(S.fontSize, S.color), strokeThickness: 6 })
        .setOrigin(0.5)
        .setDepth(DEPTH.toast)
        .setScrollFactor(0)
        .setVisible(false);
      t.setData(NO_BAKE, true);
      this.texts.push(t);
      this.born.push(-1);
      this.x.push(0);
      this.y.push(0);
    }
  }

  /** Pop-ups currently on screen. */
  get count(): number {
    return this.live;
  }

  /** Start a pop-up of `amount` at screen point (x, y); ignores amounts <= 0. */
  spawn(x: number, y: number, amount: number, reduce: boolean): void {
    if (!(amount > 0)) return;
    const i = this.next;
    this.next = (this.next + 1) % this.texts.length;
    const t = this.texts[i]!;
    if (this.born[i]! < 0) this.live++;
    this.born[i] = this.scene.time.now;
    this.x[i] = x;
    this.y[i] = y;
    t.setText(popupText(amount)).setVisible(true);
    this.apply(i, reduce);
  }

  /** Advance the live pop-ups (no allocation; cheap when none). */
  tick(reduce: boolean): void {
    if (this.live === 0) return;
    for (let i = 0; i < this.texts.length; i++) if (this.born[i]! >= 0) this.apply(i, reduce);
  }

  private apply(i: number, reduce: boolean): void {
    const t = this.texts[i]!;
    const f = popupFrame(this.scene.time.now - this.born[i]!, reduce);
    if (!f.active) {
      this.born[i] = -1;
      this.live--;
      t.setVisible(false);
      return;
    }
    t.setPosition(this.x[i]!, this.y[i]! - f.rise);
    t.setAlpha(f.alpha);
    t.setScale(f.scale);
  }

  destroy(): void {
    for (const t of this.texts) t.destroy();
  }
}
