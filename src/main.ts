import Phaser from 'phaser';
import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '@game/layout';
import { BootScene } from '@game/scenes/Boot';
import { GameScene } from '@game/scenes/Game';
import { prefetchLazyScenes } from '@game/scenes/lazy';
import { LoadoutScene } from '@game/scenes/Loadout';
import { MapSelectScene } from '@game/scenes/MapSelect';
import { MenuScene } from '@game/scenes/Menu';
import { SandboxScene } from '@game/scenes/Sandbox';
import './pwa';

// `?scene=hud-preview` boots the HUD against the mock port (dev tool).
const sceneParam = new URLSearchParams(window.location.search).get('scene');
const hudPreview = sceneParam === 'hud-preview';
// `?scene=view-preview` (P2-22): the render views over hand-placed units, drones and pickups.
const viewPreview = sceneParam === 'view-preview';

type SceneList = Phaser.Types.Core.GameConfig['scene'];

/**
 * P4-02: the dev preview scenes (and the mock port they use) are separate chunks, fetched only for
 * `?scene=hud-preview|view-preview`; Research and Profile load after boot (scenes/lazy.ts).
 */
async function scenes(): Promise<SceneList> {
  if (hudPreview) return [(await import('@game/scenes/HudPreview')).HudPreviewScene];
  if (viewPreview) return [(await import('./dev/ViewPreview')).ViewPreviewScene];
  return [BootScene, MenuScene, MapSelectScene, LoadoutScene, GameScene, SandboxScene];
}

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
  scene: await scenes(),
  // G4-fix-2 N1: Phaser's default `autoFocus` calls `window.focus()` at boot, which a sandboxed
  // artifact frame reports as a "focus-without-user-activation" permissions-policy violation.
  // Focus is taken on the first pointer press instead (`focusOnPress` below), so hotkeys work
  // after the first click or tap.
  autoFocus: false,
  // Listen for touch whenever the browser delivers it, not only when feature detection inside
  // this (possibly sandboxed, opaque-origin) frame says so. A browser that never fires touch
  // events never calls these listeners, so this is a no-op on mouse-only desktops.
  input: { touch: true },
});
if (!hudPreview && !viewPreview) prefetchLazyScenes(game);
focusOnPress(game.canvas);

/**
 * Gives this window keyboard focus on a pointer press (with user activation, so no permissions
 * policy violation). Needed when the game runs inside an iframe: keyboard events only reach the
 * focused frame. A no-op when the window already has focus.
 */
function focusOnPress(canvas: HTMLCanvasElement): void {
  const take = (): void => {
    if (!document.hasFocus()) window.focus();
  };
  canvas.addEventListener('pointerdown', take, { passive: true });
  canvas.addEventListener('touchstart', take, { passive: true });
}

// Exposed for e2e smoke tests and debugging.
(window as unknown as { __breachline?: Phaser.Game }).__breachline = game;
