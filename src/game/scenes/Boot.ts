import Phaser from 'phaser';
import { preloadAll } from '../assets/manifest';
import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '../layout';
import { startsDirectly } from '../matchContent';

/** First scene: rasterises every manifest SVG (with a loading bar), then the menu (or a direct match). */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  preload(): void {
    const w = 640;
    const h = 28;
    const x = (GAME_WIDTH - w) / 2;
    const y = GAME_HEIGHT / 2;
    this.add
      .text(GAME_WIDTH / 2, y - 60, 'BREACHLINE', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '56px',
        fontStyle: 'bold',
        color: COLORS.text,
      })
      .setOrigin(0.5);
    const frame = this.add.graphics();
    frame.lineStyle(3, COLORS.outline, 1);
    frame.strokeRoundedRect(x - 4, y - 4, w + 8, h + 8, 10);
    const bar = this.add.graphics();
    this.load.on(Phaser.Loader.Events.PROGRESS, (p: number) => {
      bar.clear();
      bar.fillStyle(COLORS.accent, 1);
      bar.fillRoundedRect(x, y, Math.max(8, w * p), h, 6);
    });
    preloadAll(this);
  }

  create(): void {
    this.scene.start(startsDirectly(new URLSearchParams(window.location.search)) ? 'Game' : 'Menu');
  }
}
