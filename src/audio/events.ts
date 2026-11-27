/** Sim events → sounds. Only type imports from the sim; payloads are pooled so nothing is kept. */
import type { SimEventMap, SimEventType } from '@sim/events';
import type { PresetName } from './presets';

/** The slice of AudioManager this module needs. */
export interface SfxPlayer {
  play(name: PresetName, options?: { volume?: number; detune?: number }): boolean;
}

/** The slice of EventQueue this module needs. */
export interface SimEventSource {
  on<K extends SimEventType>(type: K, fn: (e: { type: K } & SimEventMap[K]) => void): () => void;
}

/** Subscribe sound effects to sim events. Returns an unsubscribe function. */
export function attachSimAudio(events: SimEventSource, audio: SfxPlayer): () => void {
  const offs = [
    events.on('layerPopped', () => void audio.play('pop1')),
    events.on('unitLeaked', () => void audio.play('leak')),
    events.on('towerPlaced', () => void audio.play('place')),
    events.on('towerSold', () => void audio.play('sell')),
    events.on('towerUpgraded', () => void audio.play('upgrade')),
    events.on('projectileFired', () => void audio.play('pulseShot')),
    events.on('roundStarted', () => void audio.play('roundStart')),
    events.on('gameWon', () => void audio.play('roundWin')),
    events.on('gameLost', () => void audio.play('gameOver')),
  ];
  return () => {
    for (const off of offs) off();
  };
}
