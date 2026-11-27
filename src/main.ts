import Phaser from 'phaser';
import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '@game/layout';
import { BootScene } from '@game/scenes/Boot';
import { GameScene } from '@game/scenes/Game';
import './pwa';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: GAME_WIDTH,
  height: GAME_HEIGHT,
  backgroundColor: COLORS.background,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  scene: [BootScene, GameScene],
});

// Exposed for e2e smoke tests and debugging.
(window as unknown as { __breachline?: Phaser.Game }).__breachline = game;
