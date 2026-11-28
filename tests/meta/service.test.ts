import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SETTINGS,
  MATCH_DISCARD_TEXT,
  MATCH_KEY,
  MetaService,
  PROFILE_BACKUP_PREFIX,
  PROFILE_KEY,
  PROFILE_NOTICE,
  createMemoryStore,
  defaultProfile,
  encodeProfile,
  openIdbStore,
  STORAGE_NOTICE,
  type MatchSave,
  type Settings,
} from '@meta/index';

/** Notices other than the memory-backend one (these tests run on the memory store). */
const notes = (m: MetaService): string[] =>
  m.takeNotices().filter((n) => n !== STORAGE_NOTICE.memory);

const settingsBox = (init: Partial<Settings> = {}) => {
  let s: Settings = { ...DEFAULT_SETTINGS, ...init };
  return {
    get: () => s,
    read: () => s,
    write: (n: Settings) => void (s = n),
  };
};

const fakeSave = (over: Partial<MatchSave> = {}, v = 5): MatchSave =>
  ({
    version: 1,
    savedAt: 1,
    config: { mapId: 'dustfall-mine', difficultyId: 'medium', mode: 'standard' },
    label: { mapName: 'Dustfall Mine', round: 7 },
    inputs: {},
    progress: { awarded: false, pops: {}, cash: {}, dropsConsumed: { 'spike-strip': 1 } },
    snapshot: { v, seed: 3, contentHash: 'abc', state: { supportDropsUsed: { 'spike-strip': 3 } } },
    ...over,
  }) as unknown as MatchSave;

describe('MetaService', () => {
  it('first run: a default profile seeded from the current settings, persisted', async () => {
    const kv = createMemoryStore();
    const st = settingsBox({ musicVolume: 0.2 });
    const m = await MetaService.open({ kv, now: () => 42, readSettings: st.read });
    expect(m.profile).toMatchObject({ level: 1, xp: 0, updatedAt: 42 });
    expect(m.profile.settings.musicVolume).toBe(0.2);
    await m.flush();
    expect(JSON.parse(kv.data.get(PROFILE_KEY)!)).toMatchObject({ version: 1, level: 1 });
    expect(m.matchSave).toBeNull();
    expect(notes(m)).toEqual([]);
  });

  it('profile and match save persist across reopen (IndexedDB)', async () => {
    const factory = new IDBFactory();
    const st = settingsBox();
    const a = await MetaService.open({
      kv: (await openIdbStore(factory))!,
      readSettings: st.read,
      persist: () => Promise.resolve(true),
    });
    a.commit({ ...a.profile, xp: 900, level: 3, shards: 77 });
    a.saveMatch(fakeSave());
    await a.flush();
    const b = await MetaService.open({ kv: (await openIdbStore(factory))!, readSettings: st.read });
    expect(b.backend).toBe('indexeddb');
    expect(b.profile).toMatchObject({ xp: 900, level: 3, shards: 77 });
    expect(b.matchSave?.label).toEqual({ mapName: 'Dustfall Mine', round: 7 });
    b.clearMatch();
    await b.flush();
    const c = await MetaService.open({ kv: (await openIdbStore(factory))!, readSettings: st.read });
    expect(c.matchSave).toBeNull();
  });

  it('commits are coalesced and the settings mirror is refreshed on write', async () => {
    const kv = createMemoryStore();
    const set = vi.spyOn(kv, 'set');
    const st = settingsBox();
    const m = await MetaService.open({ kv, readSettings: st.read });
    await m.flush();
    set.mockClear();
    st.write({ ...st.get(), graphics: 'low' });
    for (let i = 1; i <= 5; i++) m.commit({ ...m.profile, shards: i });
    await m.flush();
    expect(set.mock.calls.filter((c) => c[0] === PROFILE_KEY).length).toBeLessThanOrEqual(2);
    const saved = JSON.parse(kv.data.get(PROFILE_KEY)!);
    expect(saved.shards).toBe(5);
    expect(saved.settings.graphics).toBe('low');
  });

  it('an unreadable profile is backed up, replaced, and announced', async () => {
    const kv = createMemoryStore();
    kv.data.set(PROFILE_KEY, '{not json');
    const m = await MetaService.open({ kv, now: () => 5, readSettings: settingsBox().read });
    expect(m.profile.level).toBe(1);
    expect(kv.data.get(`${PROFILE_BACKUP_PREFIX}5`)).toBe('{not json');
    expect(notes(m)).toEqual([PROFILE_NOTICE.invalid]);
    expect(notes(m)).toEqual([]);
  });

  it('a newer-version profile is kept as a backup, not overwritten silently', async () => {
    const kv = createMemoryStore();
    const newer = JSON.stringify({ ...defaultProfile(), version: 9, xp: 5000 });
    kv.data.set(PROFILE_KEY, newer);
    const m = await MetaService.open({ kv, now: () => 6, readSettings: settingsBox().read });
    expect(kv.data.get(`${PROFILE_BACKUP_PREFIX}6`)).toBe(newer);
    expect(notes(m)).toEqual([PROFILE_NOTICE.newer]);
  });

  it('a v0 profile is migrated and rewritten as v1', async () => {
    const kv = createMemoryStore();
    kv.data.set(PROFILE_KEY, JSON.stringify({ xp: 760, shards: 3 }));
    const m = await MetaService.open({ kv, readSettings: settingsBox().read });
    await m.flush();
    expect(m.profile).toMatchObject({ version: 1, level: 3, shards: 3 });
    expect(JSON.parse(kv.data.get(PROFILE_KEY)!).version).toBe(1);
  });

  it('a match save with an old SNAPSHOT_VERSION (or damaged) is discarded with a notice', async () => {
    const kv = createMemoryStore();
    kv.data.set(MATCH_KEY, JSON.stringify(fakeSave({}, 4)));
    const m = await MetaService.open({ kv, readSettings: settingsBox().read });
    expect(m.matchSave).toBeNull();
    expect(notes(m)).toEqual([MATCH_DISCARD_TEXT.outdated]);
    expect(kv.data.has(MATCH_KEY)).toBe(false);

    const kv2 = createMemoryStore();
    kv2.data.set(MATCH_KEY, '{"version":1,"broken":true}');
    const m2 = await MetaService.open({ kv: kv2, readSettings: settingsBox().read });
    expect(m2.matchSave).toBeNull();
    expect(notes(m2)).toEqual([MATCH_DISCARD_TEXT.invalid]);
  });

  it('beginNewMatch settles a stale save: drops it used are consumed once', async () => {
    const kv = createMemoryStore();
    const m = await MetaService.open({
      kv,
      readSettings: settingsBox().read,
      persist: () => Promise.resolve(true),
    });
    m.commit({ ...m.profile, supportDrops: { 'spike-strip': 5 } });
    m.saveMatch(fakeSave()); // used 3, 1 already consumed
    m.beginNewMatch();
    expect(m.profile.supportDrops['spike-strip']).toBe(3);
    expect(m.matchSave).toBeNull();
    m.beginNewMatch();
    expect(m.profile.supportDrops['spike-strip']).toBe(3);
  });

  it('asks navigator.storage.persist once, on the first match save', async () => {
    const persist = vi.fn(() => Promise.resolve(true));
    const m = await MetaService.open({
      kv: createMemoryStore(),
      readSettings: settingsBox().read,
      persist,
    });
    expect(persist).not.toHaveBeenCalled();
    m.saveMatch(fakeSave());
    m.saveMatch(fakeSave());
    expect(persist).toHaveBeenCalledTimes(1);
  });

  it('export → import between two devices (replace applies settings, merge does not)', async () => {
    const pcSettings = settingsBox({ sfxVolume: 0.1 });
    const pc = await MetaService.open({ kv: createMemoryStore(), readSettings: pcSettings.read });
    pc.commit({ ...pc.profile, xp: 2100, shards: 300, towerXp: { 'pulse-turret': 400 } });
    const code = pc.exportCode();

    const phoneSettings = settingsBox();
    const phone = await MetaService.open({
      kv: createMemoryStore(),
      readSettings: phoneSettings.read,
      writeSettings: phoneSettings.write,
    });
    expect(phone.previewImport(code)).toMatchObject({
      ok: true,
      profile: { level: 5, shards: 300 },
    });
    expect(phone.importCode(code, 'merge').ok).toBe(true);
    expect(phone.profile).toMatchObject({ xp: 2100, level: 5, shards: 300 });
    expect(phoneSettings.get().sfxVolume).toBe(DEFAULT_SETTINGS.sfxVolume);
    expect(phone.importCode(code, 'replace').ok).toBe(true);
    expect(phoneSettings.get().sfxVolume).toBe(0.1);
    expect(phone.importCode('BL1:deadbeef:xxx', 'merge')).toMatchObject({ ok: false });
    expect(encodeProfile(phone.profile).startsWith('BL1:')).toBe(true);
  });
});
