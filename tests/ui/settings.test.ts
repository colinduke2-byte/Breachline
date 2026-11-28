import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  SETTINGS_KEY,
  SettingsStore,
  sanitizeSettings,
  type StorageLike,
} from '../../src/meta/settings';

function memStorage(initial?: string): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  if (initial !== undefined) data.set(SETTINGS_KEY, initial);
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
  };
}

describe('sanitizeSettings', () => {
  it('returns defaults for garbage', () => {
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings('x')).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings({ musicVolume: 'loud', graphics: 'ultra', autoStart: 1 })).toEqual(
      DEFAULT_SETTINGS,
    );
  });
  it('clamps volumes and drops unknown keys', () => {
    const s = sanitizeSettings({ musicVolume: 7, sfxVolume: -3, graphics: 'low', extra: 1 });
    expect(s.musicVolume).toBe(1);
    expect(s.sfxVolume).toBe(0);
    expect(s.graphics).toBe('low');
    expect('extra' in s).toBe(false);
  });
  it('rejects NaN and Infinity volumes', () => {
    expect(sanitizeSettings({ musicVolume: NaN }).musicVolume).toBe(DEFAULT_SETTINGS.musicVolume);
    expect(sanitizeSettings({ sfxVolume: Infinity }).sfxVolume).toBe(DEFAULT_SETTINGS.sfxVolume);
  });
});

describe('SettingsStore', () => {
  it('starts from defaults with no storage', () => {
    expect(new SettingsStore(null).get()).toEqual(DEFAULT_SETTINGS);
  });

  it('persists a change and a new store reads it back', () => {
    const st = memStorage();
    new SettingsStore(st).set({ graphics: 'low', unlockAll: true, sfxVolume: 0.25 });
    const again = new SettingsStore(st).get();
    expect(again.graphics).toBe('low');
    expect(again.unlockAll).toBe(true);
    expect(again.sfxVolume).toBe(0.25);
    expect(again.musicVolume).toBe(DEFAULT_SETTINGS.musicVolume);
  });

  it('survives corrupt JSON', () => {
    expect(new SettingsStore(memStorage('{not json')).get()).toEqual(DEFAULT_SETTINGS);
  });

  it('survives storage that throws on read and write', () => {
    const bad: StorageLike = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    const s = new SettingsStore(bad);
    expect(s.get()).toEqual(DEFAULT_SETTINGS);
    expect(() => s.set({ autoStart: true })).not.toThrow();
    expect(s.get().autoStart).toBe(true); // kept in memory
  });

  it('notifies with only the keys that changed, and not at all for a no-op', () => {
    const s = new SettingsStore(memStorage());
    const calls: string[][] = [];
    const off = s.subscribe((_st, changed) => calls.push([...changed]));
    s.set({ graphics: 'low', autoStart: true });
    s.set({ graphics: 'low' });
    s.set({ musicVolume: 0.1 });
    off();
    s.set({ musicVolume: 0.2 });
    expect(calls).toEqual([['graphics', 'autoStart'], ['musicVolume']]);
  });

  it('sanitizes patches (volume clamp)', () => {
    const s = new SettingsStore(null);
    s.set({ musicVolume: 3 });
    expect(s.get().musicVolume).toBe(1);
  });
});
