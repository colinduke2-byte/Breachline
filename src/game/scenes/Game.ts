import Phaser from 'phaser';
import { COLORS, GAME_HEIGHT, PLAY_AREA, SIDE_PANEL } from '../layout';
import { installRotateOverlay } from '../ui/rotateOverlay';

/**
 * Phase 0 shell: draws the 1280×900 play area and the 320×900 side panel outlines.
 * Phase 1 adds the sim loop (fixed-step accumulator × speed), unit/tower views and the HUD.
 */
export class GameScene extends Phaser.Scene {
  private removeOverlay: (() => void) | null = null;

  constructor() {
    super('Game');
  }

  create(): void {
    const g = this.add.graphics();
    g.fillStyle(COLORS.playArea, 1);
    g.fillRect(PLAY_AREA.x, PLAY_AREA.y, PLAY_AREA.w, PLAY_AREA.h);
    g.fillStyle(COLORS.panel, 1);
    g.fillRect(SIDE_PANEL.x, SIDE_PANEL.y, SIDE_PANEL.w, SIDE_PANEL.h);
    g.lineStyle(3, COLORS.outline, 1);
    g.strokeRect(PLAY_AREA.x + 1.5, PLAY_AREA.y + 1.5, PLAY_AREA.w - 3, PLAY_AREA.h - 3);
    g.lineStyle(3, COLORS.accent, 1);
    g.strokeRect(SIDE_PANEL.x + 1.5, SIDE_PANEL.y + 1.5, SIDE_PANEL.w - 3, SIDE_PANEL.h - 3);

    this.add
      .text(PLAY_AREA.w / 2, GAME_HEIGHT / 2, 'BREACHLINE', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '64px',
        color: COLORS.text,
      })
      .setOrigin(0.5)
      .setAlpha(0.25);

    this.removeOverlay = installRotateOverlay((portrait) => {
      if (portrait) this.scene.pause();
      else this.scene.resume();
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.removeOverlay?.());
  }
}
