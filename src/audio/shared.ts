import { AudioManager } from './AudioManager';

let shared: AudioManager | null = null;

/** One AudioManager for the whole page, so music continues across scenes (menu → match). */
export function sharedAudio(): AudioManager {
  if (!shared) {
    shared = new AudioManager();
    shared.attachUnlock();
  }
  return shared;
}
