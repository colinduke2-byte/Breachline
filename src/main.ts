import Phaser from 'phaser';
import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '@game/layout';
import { BootScene } from '@game/scenes/Boot';
import { GameScene } from '@game/scenes/Game';
import { HudPreviewScene } from '@game/scenes/HudPreview';
import { ViewPreviewScene } from './dev/ViewPreview';
import { LoadoutScene } from '@game/scenes/Loadout';
import { MapSelectScene } from '@game/scenes/MapSelect';
import { MenuScene } from '@game/scenes/Menu';
import { ResearchScene } from '@game/scenes/Research';
import { ProfileScene } from '@game/scenes/Profile';
import { SandboxScene } from '@game/scenes/Sandbox';
import './pwa';

// `?scene=hud-preview` boots the HUD against the mock port (dev tool).
const sceneParam = new URLSearchParams(window.location.search).get('scene');
const hudPreview = sceneParam === 'hud-preview';
// `?scene=view-preview` (P2-22): the render views over hand-placed units, drones and pickups.
const viewPreview = sceneParam === 'view-preview';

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
    : viewPreview
      ? [ViewPreviewScene]
      : [
          BootScene,
          MenuScene,
          MapSelectScene,
          LoadoutScene,
          GameScene,
          SandboxScene,
          ResearchScene,
          ProfileScene,
        ],
});

// Exposed for e2e smoke tests and debugging.
(window as unknown as { __breachline?: Phaser.Game }).__breachline = game;
