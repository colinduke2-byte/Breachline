/** P5-58 (P5-56): the `towerUpgradeUnlocked` sting plays at most once per tick batch. */
import { describe, expect, it } from 'vitest';
import { attachSimAudio, type SimEventSource } from '../../src/audio/events';
import { UPGRADE_UNLOCK_SOUND } from '../../src/audio/soundMap';
import { PRESET_NAMES } from '../../src/audio/presets';

describe('P5-58 unlock sting', () => {
  it('plays once for several unlocks in one batch, and again in the next batch', async () => {
    const handlers = new Map<string, (e: unknown) => void>();
    const src: SimEventSource = {
      on: (type, fn) => {
        handlers.set(type, fn as (e: unknown) => void);
        return () => void handlers.delete(type);
      },
    };
    const played: string[] = [];
    attachSimAudio(src, { play: (n) => (played.push(n), true), duck: () => undefined });
    const fire = handlers.get('towerUpgradeUnlocked')!;
    expect(fire).toBeDefined();
    fire({ towerType: 'pulse-turret', path: 0, tier: 3 });
    fire({ towerType: 'pulse-turret', path: 1, tier: 3 });
    expect(played).toEqual([UPGRADE_UNLOCK_SOUND]);
    await Promise.resolve();
    fire({ towerType: 'rail-sniper', path: 0, tier: 3 });
    expect(played).toEqual([UPGRADE_UNLOCK_SOUND, UPGRADE_UNLOCK_SOUND]);
    expect(PRESET_NAMES).toContain(UPGRADE_UNLOCK_SOUND);
  });
});
