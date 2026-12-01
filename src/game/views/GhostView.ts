/**
 * Placement ghost: the tower art at the ghost position plus its range circle, green when
 * `world.check(placeTower)` passes and red otherwise, with the placement issue as a small label
 * ("Can't build on the path"). Redrawn only when the ghost moves or its validity changes.
 */
import type Phaser from 'phaser';
import type { CommandResult } from '@sim/commands';
import type { TowerDef } from '@data/schemas';
import { DEPTHS } from '../config';
import { ghostRejectText } from '../input/placement'; // G6-polish
import { RENDER } from '../render/renderConfig'; // P7-00

/** P7-00: the ghost art matches the placed tower's render size (footprint/range unchanged). */
const ART = RENDER.tower.artSize;

const OK = 0x3ddc84;
const BAD = 0xff5d5d;
const AIM = 0xffd166;

export class GhostView {
  private readonly gfx: Phaser.GameObjects.Graphics;
  private readonly base: Phaser.GameObjects.Image;
  private readonly head: Phaser.GameObjects.Image;
  private readonly label: Phaser.GameObjects.Text;
  private key = '';

  constructor(private readonly scene: Phaser.Scene) {
    this.gfx = scene.add.graphics().setDepth(DEPTHS.ghost);
    const size = ART;
    this.base = scene.add
      .image(0, 0, '__MISSING')
      .setDepth(DEPTHS.ghost + 1)
      .setVisible(false);
    this.head = scene.add
      .image(0, 0, '__MISSING')
      .setDepth(DEPTHS.ghost + 2)
      .setVisible(false);
    this.base.setDisplaySize(size, size);
    this.head.setDisplaySize(size, size);
    this.label = scene.add
      .text(0, 0, '', {
        fontFamily: 'system-ui, "Segoe UI", Roboto, sans-serif',
        fontSize: '22px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#0b1020',
        strokeThickness: 5,
      })
      .setOrigin(0.5, 1)
      .setDepth(DEPTHS.ghost + 3)
      .setVisible(false);
  }

  draw(
    def: Pick<TowerDef, 'id' | 'base' | 'footprint' | 'visualKey'> | null, // P3-02: towers and heroes
    pos: { x: number; y: number } | null,
    check: CommandResult | null,
  ): void {
    const issue = check && !check.ok ? (check.detail ?? check.reason) : '';
    const key = def && pos ? `${def.id}:${pos.x}:${pos.y}:${check?.ok}:${issue}` : '';
    if (key === this.key) return;
    this.key = key;
    const g = this.gfx;
    g.clear();
    const show = def !== null && pos !== null;
    this.base.setVisible(show);
    this.head.setVisible(show);
    this.label.setVisible(false);
    if (!def || !pos) return;
    const ok = check?.ok === true;
    const color = ok ? OK : BAD;
    const range = def.base.range;
    g.fillStyle(color, 0.18);
    g.fillCircle(pos.x, pos.y, range);
    g.lineStyle(3, color, 0.9);
    g.strokeCircle(pos.x, pos.y, range);
    g.lineStyle(3, color, 1);
    g.strokeCircle(pos.x, pos.y, def.footprint);
    const tex = this.scene.textures;
    const size = ART;
    if (this.base.texture.key !== def.visualKey && tex.exists(def.visualKey)) {
      this.base.setTexture(def.visualKey).setDisplaySize(size, size);
    }
    const headKey = `${def.visualKey}-head`;
    if (this.head.texture.key !== headKey && tex.exists(headKey)) {
      this.head
        .setTexture(headKey)
        .setDisplaySize(size, size)
        .setRotation(-Math.PI / 2);
    }
    this.base.setPosition(pos.x, pos.y).setAlpha(ok ? 0.85 : 0.5);
    this.head.setPosition(pos.x, pos.y).setAlpha(ok ? 0.85 : 0.5);
    if (check && !check.ok) {
      this.label
        .setText(ghostRejectText(check) ?? '') // G6-polish: HUD overlap text
        .setPosition(pos.x, pos.y - ART / 2 - 6)
        .setVisible(true);
    }
  }

  /** P2-01: reticle for a point-targeted ability (pick-a-point mode). */
  drawAim(pos: { x: number; y: number } | null, radius: number): void {
    const key = pos ? `aim:${pos.x}:${pos.y}:${radius}` : 'aim:';
    if (key === this.key) return;
    this.key = key;
    const g = this.gfx;
    g.clear();
    this.base.setVisible(false);
    this.head.setVisible(false);
    this.label.setVisible(false);
    if (!pos) return;
    g.fillStyle(AIM, 0.15);
    g.fillCircle(pos.x, pos.y, radius);
    g.lineStyle(3, AIM, 0.95);
    g.strokeCircle(pos.x, pos.y, radius);
    g.lineBetween(pos.x - radius - 8, pos.y, pos.x - 6, pos.y);
    g.lineBetween(pos.x + 6, pos.y, pos.x + radius + 8, pos.y);
    g.lineBetween(pos.x, pos.y - radius - 8, pos.x, pos.y - 6);
    g.lineBetween(pos.x, pos.y + 6, pos.x, pos.y + radius + 8);
  }

  destroy(): void {
    this.gfx.destroy();
    this.base.destroy();
    this.head.destroy();
    this.label.destroy();
  }
}
