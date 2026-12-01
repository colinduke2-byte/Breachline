/**
 * P8-01: the buffed range ring shared by the selected tower (`TowerViews`) and the placement
 * ghost (`GhostView`). It draws into the caller's Graphics (the caller clears it and decides
 * when to redraw) and owns the small "+N%" tag:
 * - unbuffed: fill + stroke at the range, as before P8;
 * - buffed: fill at the EFFECTIVE range, stroke in the buff tint (or the caller's colour when it
 *   must keep meaning, e.g. a red invalid ghost), a faint dashed ring at the base range, and the
 *   tag on the ring edge at the top-right (`rangeTagPos`).
 */
import type Phaser from 'phaser';
import { PLAY_AREA } from '../../layout';
import { BUFF_VIZ } from './buffVizConfig';
import { forEachArcDash, isRangeBuffed, rangeTagPos, rangeTagText } from './buffVizMath';

export interface RingStyle {
  fill: number;
  fillAlpha: number;
  stroke: number;
  strokeAlpha: number;
  strokeWidth: number;
  /** Stroke colour when buffed (default: the buff tint). */
  buffedStroke?: number;
}

export class RangeRing {
  private readonly tag: Phaser.GameObjects.Text;
  /** Last drawn tag text ('' = hidden); tests and e2e read it through the views. */
  tagText = '';

  constructor(scene: Phaser.Scene, depth: number) {
    this.tag = scene.add
      .text(0, 0, '', {
        fontFamily: 'system-ui, "Segoe UI", Roboto, sans-serif',
        fontSize: `${BUFF_VIZ.tagFontPx}px`,
        fontStyle: 'bold',
        color: BUFF_VIZ.tagColor,
        stroke: BUFF_VIZ.tagStroke,
        strokeThickness: 5,
      })
      .setOrigin(0, 0)
      .setDepth(depth)
      .setVisible(false);
  }

  /** Draw the ring at (`x`, `y`); `base` / `eff` from the port (eff = base when unbuffed). */
  draw(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    base: number,
    eff: number,
    s: RingStyle,
  ): void {
    const buffed = isRangeBuffed(base, eff, BUFF_VIZ.minRangeDeltaPx);
    const r = buffed ? eff : base;
    g.fillStyle(s.fill, s.fillAlpha);
    g.fillCircle(x, y, r);
    g.lineStyle(
      s.strokeWidth + (buffed ? BUFF_VIZ.buffedExtraWidth : 0),
      buffed ? (s.buffedStroke ?? BUFF_VIZ.buffTint) : s.stroke,
      s.strokeAlpha,
    );
    g.strokeCircle(x, y, r);
    const text = buffed ? rangeTagText(base, eff) : null;
    if (buffed) {
      const b = BUFF_VIZ.baseRing;
      g.lineStyle(b.width, b.color, b.alpha);
      forEachArcDash(base, b.dash, b.gap, (a0, a1) => {
        g.beginPath();
        g.arc(x, y, base, a0, a1);
        g.strokePath();
      });
    }
    this.tagText = text ?? '';
    if (!text) {
      this.tag.setVisible(false);
      return;
    }
    this.tag.setText(text);
    const p = rangeTagPos(x, y, r, PLAY_AREA, this.tag.width, this.tag.height);
    this.tag.setPosition(p.x, p.y).setVisible(true);
  }

  hide(): void {
    this.tagText = '';
    this.tag.setVisible(false);
  }

  destroy(): void {
    this.tag.destroy();
  }
}
