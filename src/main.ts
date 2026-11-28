import Phaser from 'phaser';
import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '@game/layout';
import { BootScene } from '@game/scenes/Boot';
import { GameScene } from '@game/scenes/Game';
import { HudPreviewScene } from '@game/scenes/HudPreview';
import { MapSelectScene } from '@game/scenes/MapSelect';
import { MenuScene } from '@game/scenes/Menu';
import { SandboxScene } from '@game/scenes/Sandbox';
import './pwa';

// `?scene=hud-preview` boots the HUD against the mock port (dev tool).
const hudPreview = new URLSearchParams(window.location.search).get('scene') === 'hud-preview';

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
  scene: hudPreview
    ? [HudPreviewScene]
    : [BootScene, MenuScene, MapSelectScene, GameScene, SandboxScene],
});

// Exposed for e2e smoke tests and debugging.
(window as unknown as { __breachline?: Phaser.Game }).__breachline = game;
