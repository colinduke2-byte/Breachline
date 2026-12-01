/**
 * One-call wiring of the P5-51 juice into the Game scene (`bindJuice(...)  // P5-51`): applies
 * the Reduce-motion / Low prefs, builds the boss warning and round juice, follows
 * world restarts and settings changes, and tears everything down on shutdown.
 * (P7-50: the boss bar fx is gone; P7-52's stacked bars own the boss HP bars.)
 */
import type Phaser from 'phaser';
import type { World } from '@sim/world';
import type { UiViewModel } from '../ui/port';
import { applySettingsToMotion } from '../ui/transitions';
import { BossWarning } from './BossJuice';
import { RoundJuice } from './RoundJuice';
import { safely } from '../shutdownStep';

export interface JuicePort {
  onWorld(fn: (w: World) => void): () => void;
  getViewModel(): Readonly<UiViewModel>;
}

export interface JuiceSettings {
  get(): { graphics?: string };
  subscribe(fn: (s: { graphics?: string }) => void): () => void;
}

export function bindJuice(scene: Phaser.Scene, port: JuicePort, settings: JuiceSettings): void {
  applySettingsToMotion(settings.get());
  const warning = new BossWarning(scene);
  const round = new RoundJuice(scene);
  const offWorld = port.onWorld((w) => {
    warning.setWorld(w);
    round.setWorld(w);
  });
  const offSettings = settings.subscribe((s) => applySettingsToMotion(s));
  const onUpdate = (): void => {
    const now = scene.time.now;
    warning.update(now);
    round.update(now);
  };
  scene.events.on('update', onUpdate);
  scene.events.once('shutdown', () => {
    // 1.3.1: isolated steps (see Game.shutdown)
    safely('juice.update', () => scene.events.off('update', onUpdate));
    safely('juice.world', offWorld);
    safely('juice.settings', offSettings);
    safely('juice.warning', () => warning.destroy());
    safely('juice.round', () => round.destroy());
  });
}
