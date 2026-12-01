/**
 * P7-52 stacked boss HP bars: up to 4 rows (`BOSS_FX.bars.max`), furthest-along boss first, each
 * with the boss icon, its name, a red fill (total HP of the layer and every boss layer inside it,
 * with the generation dividers), a trailing ghost, a cyan shield strip, a white flash when the
 * boss crosses a damage stage and a red pulse once it is about to leak. A "+N" pill counts
 * bosses beyond the 4th.
 *
 * The first row sits exactly on the HUD's own boss bar (`BOSS_BAR_RECT`, Hud.renderBoss) and
 * covers it; docs/requests.md asks the HUD owner to retire that bar and to place its banner and
 * toasts below `bossBarsBottom()`.
 *
 * Pooled: one Graphics, 4 icons, 4 name texts, 4 percent texts and a "+N" text, created once;
 * texts are only re-set when their content changes.
 */
import type Phaser from 'phaser';
import { BOSS_FX } from './bossFxConfig';
import { barRect, bossStackBottom, dangerPulse, type BarRect } from './bossFxMath';
import type { BossTracker } from './BossTracker';

const B = BOSS_FX.bars;

let stackBottom = 0;

/** Bottom y of the boss bars shown last frame (0 = none). For the HUD's banner / toasts. */
export function bossBarsBottom(): number {
  return stackBottom;
}

export class BossBars {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly icons: Phaser.GameObjects.Image[] = [];
  private readonly names: Phaser.GameObjects.Text[] = [];
  private readonly pcts: Phaser.GameObjects.Text[] = [];
  private readonly more: Phaser.GameObjects.Text;
  private readonly rowType = new Int32Array(B.max).fill(-2);
  private readonly rowPct = new Int32Array(B.max).fill(-1);
  private moreShown = -1;
  private readonly flashAt = new Float64Array(BOSS_FX.damage.trackMax).fill(-Infinity);
  private readonly r: BarRect = { x: 0, y: 0, w: 0, h: 0 };
  private shown = 0;

  constructor(private readonly scene: Phaser.Scene) {
    this.g = scene.add.graphics().setDepth(B.depth).setScrollFactor(0);
    for (let k = 0; k < B.max; k++) {
      const big = k === 0;
      this.icons.push(
        scene.add
          .image(0, 0, '__MISSING')
          .setDepth(B.depth + 1)
          .setScrollFactor(0)
          .setVisible(false),
      );
      const style = {
        fontFamily: 'system-ui, sans-serif',
        fontSize: `${big ? B.fontPx : B.smallFontPx}px`,
        fontStyle: 'bold',
        color: B.textColor,
        stroke: '#0b1020',
        strokeThickness: big ? 5 : 4,
      };
      this.names.push(
        scene.add
          .text(0, 0, '', style)
          .setOrigin(0, 0.5)
          .setDepth(B.depth + 1)
          .setScrollFactor(0)
          .setVisible(false),
      );
      this.pcts.push(
        scene.add
          .text(0, 0, '', style)
          .setOrigin(1, 0.5)
          .setDepth(B.depth + 1)
          .setScrollFactor(0)
          .setVisible(false),
      );
    }
    this.more = scene.add
      .text(0, 0, '', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: `${B.smallFontPx}px`,
        fontStyle: 'bold',
        color: '#ffd0d0',
        stroke: '#0b1020',
        strokeThickness: 4,
      })
      .setOrigin(0, 0.5)
      .setDepth(B.depth + 1)
      .setScrollFactor(0)
      .setVisible(false);
  }

  /** Rows drawn last frame (tests / e2e). */
  get rows(): number {
    return this.shown;
  }

  /** Flash the row of tracker slot `s` (a damage stage was crossed). */
  flash(s: number, now: number): void {
    this.flashAt[s] = now;
  }

  reset(): void {
    this.flashAt.fill(-Infinity);
    this.hideFrom(0);
    this.g.clear();
    this.shown = 0;
    stackBottom = 0;
  }

  update(t: BossTracker, now: number, reduce: boolean): void {
    const g = this.g;
    const rows = Math.min(t.count, B.max);
    if (rows === 0 && this.shown === 0) return;
    g.clear();
    for (let k = 0; k < rows; k++) this.drawRow(t, k, t.order[k] as number, now, reduce);
    this.hideFrom(rows);
    // "+N" for bosses beyond the 4th
    const extra = t.total - rows;
    if (extra > 0) {
      const r = barRect(rows - 1, this.r);
      if (extra !== this.moreShown) {
        this.more.setText(`+${extra}`);
        this.moreShown = extra;
      }
      const mx = r.x + r.w + 8;
      const mw = this.more.width + 16;
      g.fillStyle(B.panel, 0.95);
      g.fillRoundedRect(mx, r.y, mw, r.h, 8);
      g.lineStyle(3, B.ink, 1);
      g.strokeRoundedRect(mx, r.y, mw, r.h, 8);
      this.more.setPosition(mx + 8, r.y + r.h / 2).setVisible(true);
    } else if (this.more.visible) {
      this.more.setVisible(false);
      this.moreShown = -1;
    }
    this.shown = rows;
    stackBottom = bossStackBottom(rows);
  }

  private drawRow(t: BossTracker, k: number, s: number, now: number, reduce: boolean): void {
    const g = this.g;
    const r = barRect(k, this.r);
    const big = k === 0;
    const type = t.type[s] as number;
    const frac = t.frac[s] as number;
    const ghost = t.ghost[s * 2] as number;
    // panel (the first row is padded to cover the HUD's bar underneath)
    const pad = big ? B.coverPad : 0;
    g.fillStyle(B.panel, 1);
    g.fillRoundedRect(r.x - pad, r.y - pad, r.w + pad * 2, r.h + pad * 2, B.radius + pad);
    // icon badge on the left
    const badge = r.h;
    const fx = r.x + badge + 2;
    const fw = r.w - badge - 2 - B.inset;
    const fy = r.y + B.inset;
    const fh = r.h - B.inset * 2;
    g.fillStyle(t.colors[type] as number, 1);
    g.fillCircle(r.x + badge / 2, r.y + r.h / 2, badge / 2 - 2);
    // fill, ghost, danger pulse
    const danger = dangerPulse(t.progress[s] as number, now, reduce);
    if (ghost > frac + 1e-4) {
      g.fillStyle(B.ghost, 0.9);
      g.fillRect(fx + fw * frac, fy, fw * (ghost - frac), fh);
    }
    if (frac > 0) {
      g.fillStyle(danger > 0 ? B.dangerFill : B.fill, 1);
      g.fillRoundedRect(fx, fy, Math.max(8, fw * frac), fh, Math.min(8, fh / 2));
      // top highlight
      g.fillStyle(0xffffff, 0.22);
      g.fillRect(fx + 4, fy + 2, Math.max(0, fw * frac - 8), Math.max(2, fh * 0.18));
    }
    // generation dividers
    const segs = t.segments[type] ?? [];
    if (segs.length > 0) {
      g.lineStyle(3, B.ink, 1);
      for (let i = 0; i < segs.length; i++) {
        const sx = fx + fw * (segs[i] as number);
        g.lineBetween(sx, fy, sx, fy + fh);
      }
    }
    // shield strip
    const sh = t.shield[s] as number;
    if (sh >= 0) {
      g.fillStyle(B.ink, 0.6);
      g.fillRect(fx, fy, fw, B.shieldH);
      if (sh > 0) {
        g.fillStyle(B.shield, 1);
        g.fillRect(fx, fy, fw * sh, B.shieldH);
      }
    }
    // stage flash
    const since = now - (this.flashAt[s] as number);
    if (!reduce && since >= 0 && since < B.stageFlashMs) {
      g.fillStyle(0xffffff, B.stageFlashAlpha * (1 - since / B.stageFlashMs));
      g.fillRoundedRect(r.x, r.y, r.w, r.h, B.radius);
    }
    // outline (red-tinted while in danger)
    g.lineStyle(big ? 4 : 3, B.ink, 1);
    g.strokeRoundedRect(r.x, r.y, r.w, r.h, B.radius);
    if (danger > 0) {
      g.lineStyle(3, B.dangerFill, danger);
      g.strokeRoundedRect(r.x - 2, r.y - 2, r.w + 4, r.h + 4, B.radius + 2);
    }
    g.lineStyle(3, B.ink, 1);
    g.strokeCircle(r.x + badge / 2, r.y + r.h / 2, badge / 2 - 2);
    // icon
    const icon = this.icons[k] as Phaser.GameObjects.Image;
    const name = this.names[k] as Phaser.GameObjects.Text;
    const pct = this.pcts[k] as Phaser.GameObjects.Text;
    if (this.rowType[k] !== type) {
      this.rowType[k] = type;
      const key = t.visualKeys[type] ?? '';
      icon.setTexture(this.scene.textures.exists(key) ? key : '__MISSING');
      name.setText(t.names[type] ?? 'Boss');
    }
    const ip = badge - 6;
    icon
      .setPosition(r.x + badge / 2, r.y + r.h / 2)
      .setDisplaySize(ip, ip)
      .setVisible(true);
    name.setPosition(fx + 8, r.y + r.h / 2).setVisible(true);
    const p = Math.ceil(frac * 100);
    if (this.rowPct[k] !== p) {
      this.rowPct[k] = p;
      pct.setText(`${p}%`);
    }
    pct.setPosition(fx + fw - 8, r.y + r.h / 2).setVisible(true);
  }

  private hideFrom(k: number): void {
    for (let i = k; i < B.max; i++) {
      if (!(this.icons[i] as Phaser.GameObjects.Image).visible) continue;
      (this.icons[i] as Phaser.GameObjects.Image).setVisible(false);
      (this.names[i] as Phaser.GameObjects.Text).setVisible(false);
      (this.pcts[i] as Phaser.GameObjects.Text).setVisible(false);
      this.rowType[i] = -2;
      this.rowPct[i] = -1;
    }
    if (k === 0) this.more.setVisible(false);
  }

  destroy(): void {
    this.g.destroy();
    for (const o of [...this.icons, ...this.names, ...this.pcts]) o.destroy();
    this.more.destroy();
    stackBottom = 0;
  }
}
