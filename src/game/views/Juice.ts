/**
 * One-call wiring of the P5-51 juice into the Game scene (`bindJuice(...)  // P5-51`): applies
 * the Reduce-motion / Low prefs, builds the boss bar fx, boss warning and round juice, follows
 * world restarts and settings changes, and tears everything down on shutdown.
 */
import type Phaser from 'phaser';
import type { World } from '@sim/world';
import type { UiViewModel } from '../ui/port';
import { applySettingsToMotion } from '../ui/transitions';
import { BossBarFx, BossWarning } from './BossJuice';
import { RoundJuice } from './RoundJuice';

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
  const bar = new BossBarFx(scene);
  const warning = new BossWarning(scene);
  const round = new RoundJuice(scene);
  const offWorld = port.onWorld((w) => {
    bar.reset();
    warning.setWorld(w);
    round.setWorld(w);
  });
  const offSettings = settings.subscribe((s) => applySettingsToMotion(s));
  const onUpdate = (_time: number, delta: number): void => {
    const now = scene.time.now;
    bar.update(now, delta, port.getViewModel().boss);
    warning.update(now);
    round.update(now);
  };
  scene.events.on('update', onUpdate);
  scene.events.once('shutdown', () => {
    scene.events.off('update', onUpdate);
    offWorld();
    offSettings();
    warning.destroy();
    round.destroy();
  });
}
