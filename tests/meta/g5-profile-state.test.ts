/**
 * G5 F2 / F5 / F8: Shard-bearing state (Tower Labs, achievements, the daily crate) lives in the
 * Profile; the old per-device keys are folded in once; 1.0.1 profiles, settings and save codes
 * keep loading; a stored 1.0.x `graphics: 'high'` becomes 'auto' once.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { labCost } from '@data/labs';
import { SETTINGS_VERSION } from '@data/schemas';
import { unlockAfterClaim } from '@meta/achievements';
import { claimInto } from '@meta/dailyReward';
import { EXTRAS_KEY, emptyExtras, loadExtras, type ExtrasStorage } from '@meta/extras';
import { buyLabLevel } from '@meta/labs';
import {
  DEFAULT_SETTINGS,
  LABS_KEY,
  MetaService,
  PROFILE_KEY,
  SETTINGS_KEY,
  SettingsStore,
  addSessionGains,
  createMemoryStore,
  decodeProfile,
  defaultProfile,
  mergeProfiles,
  migrateProfile,
  type KvStore,
} from '@meta/index';
import {
  bindProfileStateSource,
  foldDeviceState,
  profileAchievements,
  profileDaily,
  profileLabs,
} from '@meta/profileState';

/** A profile exactly as 1.0.1 (main) wrote it: no labs / achievements / daily, old settings. */
const V101_PROFILE = {
  version: 1,
  updatedAt: 1764000000000,
  xp: 5200,
  level: 6,
  shards: 340,
  towerXp: { 'pulse-turret': 4200, 'rail-sniper': 900 },
  unlocks: ['rail-sniper', 'arc-coil'],
  research: ['pulse-1'],
  medals: { 'dustfall-mine/easy': { wins: 2, bestRound: 40 } },
  supportDrops: { 'spike-strip': 2 },
  settings: {
    musicVolume: 0.4,
    sfxVolume: 0.8,
    graphics: 'high',
    autoStart: true,
    unlockAll: false,
  },
  stats: {
    matches: 9,
    wins: 4,
    losses: 5,
    roundsSurvived: 300,
    pops: 52000,
    xpEarned: 5200,
    shardsEarned: 400,
    bestRound: 52,
  },
  paidAwards: ['m1:won'],
};

/** `V101_PROFILE` exported by the 1.0.1 build (BL1, pinned: the code format must not drift). */
const V101_CODE =
  'BL1:dce5fb71:N4IgbgpgTgzglgewHYgFwEYA0ICuAHAEwEMAXCAgQRLXQHYA2AFgAZW23sAPPNAVgCZW2ADYRIwtPWwwAFkSgEYaAMwtsJBAHdoADR6pQeHMJgQAtCRxQoEaqkaDm2KETjCzMJHDzQ0ATlYAX2wcJGEEAGMAayVUAG0QFzcPLx8oEGx5CLMIhDcQAF1nCFMsmTQEoxNzdELsAFtyIhM0UAIcGBIAM2b3ergkCAB6CCIYAE9WkE0B2P5sACMSkgAlBFCCNBZA4JAYfDwEKBIAESgEPFjQGDw4KPNOqG80fl3TEhIBgHMrkHqOuARABqCGEOEaaGYADpGNIupwQWCIahoQAObBfFx4GSA2IgHFfcqZHAaADKJHkdhIUBwEBCYUiUQowgkqB61TeFJIv3qpAiMhK/mwMyQsVhIHCMFMsV4znWSEUpKsYDgkE2qGUQhAh0ufEcThA3AAovJBuqBFrZPJFCaoGatlqlp01hs9bs8K5KJprbEEvV0KhNMhCoEgA===';

const DAY_MS = 86_400_000;
const T0 = Date.UTC(2026, 10, 29, 12); // 2026-11-29

const memStorage = (
  init: Record<string, string> = {},
): ExtrasStorage & { m: Map<string, string> } => {
  const m = new Map(Object.entries(init));
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
};

/** A device: its primary store, its old extras record, and its clock. */
const open = (kv: KvStore, extras: ExtrasStorage | null = null, now = T0) =>
  MetaService.open({
    kv,
    mirror: null,
    extrasStorage: extras,
    now: () => now,
    readSettings: () => DEFAULT_SETTINGS,
    writeSettings: () => undefined,
    persist: () => Promise.resolve(false),
  });

afterEach(() => bindProfileStateSource(null));

describe('1.0.1 data keeps loading', () => {
  it('a stored 1.0.1 profile migrates with every value kept and empty G5 state', async () => {
    const m = migrateProfile(JSON.parse(JSON.stringify(V101_PROFILE)));
    expect(m.ok).toBe(true);
    if (!m.ok) return;
    const p = m.profile;
    expect(p.shards).toBe(340);
    expect(p.xp).toBe(5200);
    expect(p.towerXp).toEqual(V101_PROFILE.towerXp);
    expect(p.research).toEqual(['pulse-1']);
    expect(p.paidAwards).toEqual(['m1:won']);
    expect(p.labs).toBeUndefined(); // not folded yet: the service does that
    expect(p.settings.graphics).toBe('auto'); // F8: the old default
    expect(p.settings.reduceMotion).toBeNull();

    const kv = createMemoryStore();
    await kv.set(PROFILE_KEY, JSON.stringify(V101_PROFILE));
    const svc = await open(kv);
    expect(svc.profile.shards).toBe(340);
    expect(svc.profile.labs).toEqual({});
    expect(svc.profile.achievements).toEqual({});
    expect(svc.profile.daily).toEqual({ lastClaim: '', streak: 0, boostMatches: 0 });
    expect(svc.takeNotices().filter((n) => !n.includes("can't be saved"))).toEqual([]);
    await svc.flush();
    const stored = JSON.parse(kv.data.get(PROFILE_KEY)!);
    expect(stored.labs).toEqual({});
    expect(stored.settings.settingsVersion).toBe(SETTINGS_VERSION);
  });

  it('a 1.0.1 save code still decodes and imports', async () => {
    const d = decodeProfile(V101_CODE);
    expect(d.ok).toBe(true);
    if (!d.ok) return;
    expect(d.profile.shards).toBe(340);
    expect(d.profile.medals['dustfall-mine/easy']).toEqual({ wins: 2, bestRound: 40 });

    // replace on a device that has Labs and a claimed crate: the code's (empty) state wins
    const kv = createMemoryStore();
    const svc = await open(kv);
    svc.commit({
      ...svc.profile,
      labs: { 'pulse-turret': 2 },
      daily: { lastClaim: '2026-11-29', streak: 3, boostMatches: 1 },
    });
    const r = svc.importCode(V101_CODE, 'replace');
    expect(r.ok).toBe(true);
    expect(svc.profile.shards).toBe(340);
    expect(svc.profile.labs).toEqual({});
    expect(svc.profile.daily?.lastClaim).toBe('');

    // merge keeps both sides' best (a pre-G5 code adds nothing to the G5 state)
    const svc2 = await open(createMemoryStore());
    svc2.commit({ ...svc2.profile, labs: { 'pulse-turret': 2 } });
    expect(svc2.importCode(V101_CODE, 'merge').ok).toBe(true);
    expect(svc2.profile.labs).toEqual({ 'pulse-turret': 2 });
    expect(svc2.profile.shards).toBe(340);
  });

  it('merging / recovering two pre-G5 profiles leaves the G5 fields absent', () => {
    const a = defaultProfile(0);
    expect(mergeProfiles(a, a, 1).labs).toBeUndefined();
    expect(addSessionGains(a, a, a, 1).daily).toBeUndefined();
  });
});

describe('the one-time fold of the old per-device keys', () => {
  const oldExtras = () =>
    memStorage({
      [EXTRAS_KEY]: JSON.stringify({
        ...emptyExtras(),
        daily: { lastClaim: '2026-11-28', streak: 4, boostMatches: 2 },
        achievements: { 'rift-walker': '2026-11-27' },
      }),
    });

  it('folds labs + achievements + daily into the profile and drops the labs key', async () => {
    const kv = createMemoryStore();
    await kv.set(PROFILE_KEY, JSON.stringify({ ...V101_PROFILE, shards: 100 }));
    await kv.set(LABS_KEY, JSON.stringify({ 'pulse-turret': 3, bogus: 9 }));
    const svc = await open(kv, oldExtras());
    expect(svc.labs).toEqual({ 'pulse-turret': 3 });
    expect(svc.profile.achievements).toEqual({ 'rift-walker': '2026-11-27' });
    expect(svc.profile.daily).toEqual({ lastClaim: '2026-11-28', streak: 4, boostMatches: 2 });
    await svc.flush();
    expect(kv.data.has(LABS_KEY)).toBe(false);
    expect(JSON.parse(kv.data.get(PROFILE_KEY)!).labs).toEqual({ 'pulse-turret': 3 });
  });

  it('never folds twice: a replace-import is not undone by the stale device copy', async () => {
    const kv = createMemoryStore();
    const ex = oldExtras();
    await kv.set(PROFILE_KEY, JSON.stringify(V101_PROFILE));
    const a = await open(kv, ex);
    expect(a.profile.achievements).toEqual({ 'rift-walker': '2026-11-27' });
    a.importCode(V101_CODE, 'replace'); // the code has no achievements
    await a.flush();
    const b = await open(kv, ex); // the old extras record is still on the device
    expect(b.profile.achievements).toEqual({});
    expect(b.profile.daily?.lastClaim).toBe('');
  });

  it('foldDeviceState keeps fields the profile already has', () => {
    const p = { ...defaultProfile(0), labs: { inferno: 1 } };
    const f = foldDeviceState(p, { labs: { inferno: 5 }, extras: null });
    expect(f.labs).toEqual({ inferno: 1 });
    expect(f.achievements).toEqual({});
  });
});

describe('save codes carry Labs, achievements and the crate (export on A, import on fresh B)', () => {
  it('round-trips the G5 state', async () => {
    const a = await open(createMemoryStore());
    a.commit({ ...a.profile, shards: 1000 });
    const r = buyLabLevel(a.profile, a.labs, 'pulse-turret', T0);
    if (!r.ok) throw new Error('buy failed');
    a.commitLabs(r.levels, r.profile);
    a.commit({
      ...a.profile,
      achievements: { 'rift-walker': '2026-11-29' },
      daily: { lastClaim: '2026-11-29', streak: 2, boostMatches: 1 },
    });
    const code = a.exportCode();

    const b = await open(createMemoryStore(), memStorage());
    expect(b.importCode(code, 'replace').ok).toBe(true);
    expect(b.labs).toEqual({ 'pulse-turret': 1 });
    expect(b.profile.shards).toBe(1000 - labCost(1));
    expect(b.profile.achievements).toEqual({ 'rift-walker': '2026-11-29' });
    expect(b.profile.daily).toEqual({ lastClaim: '2026-11-29', streak: 2, boostMatches: 1 });
  });

  it('replace-import restores Labs together with the Shards (no free Labs)', async () => {
    const a = await open(createMemoryStore());
    a.commit({ ...a.profile, shards: 1000 });
    const before = a.exportCode();
    const r = buyLabLevel(a.profile, a.labs, 'pulse-turret', T0);
    if (!r.ok) throw new Error('buy failed');
    a.commitLabs(r.levels, r.profile);
    expect(a.profile.shards).toBe(1000 - labCost(1));
    a.importCode(before, 'replace');
    expect(a.profile.shards).toBe(1000);
    expect(a.labs).toEqual({});
  });

  it('the crate pays once per day across devices (replace and merge)', async () => {
    const a = await open(createMemoryStore());
    const claimed = claimInto(a.profile, loadExtras(null), T0);
    expect(claimed).not.toBeNull();
    a.commit(claimed!.profile);
    const code = a.exportCode();

    for (const mode of ['replace', 'merge'] as const) {
      // device B never claimed (its own extras record says so)
      const b = await open(createMemoryStore(), memStorage());
      b.importCode(code, mode);
      expect(claimInto(b.profile, emptyExtras(), T0 + 1000)).toBeNull();
      expect(claimInto(b.profile, emptyExtras(), T0 + DAY_MS)).not.toBeNull();
    }
  });

  it('an achievement paid on one device is not paid again on another', async () => {
    const a = await open(createMemoryStore());
    a.commit({
      ...a.profile,
      daily: { lastClaim: '2026-11-28', streak: 6, boostMatches: 0 },
    });
    const c = claimInto(a.profile, emptyExtras(), T0)!; // streak 7: Daily Habit
    const first = unlockAfterClaim(c.profile, c.extras, '2026-11-29', T0);
    expect(first.unlocked.map((u) => u.id)).toContain('daily-habit');
    a.commit(first.profile);
    const shards = a.profile.shards;

    const b = await open(createMemoryStore(), memStorage());
    b.importCode(a.exportCode(), 'replace');
    // B's device record knows nothing; the profile does
    const again = unlockAfterClaim(b.profile, emptyExtras(), '2026-11-29', T0);
    expect(again.unlocked).toEqual([]);
    expect(again.profile.shards).toBe(shards);
    expect(profileAchievements(b.profile)['daily-habit']).toBe('2026-11-29');
  });
});

describe('screens read the profile state through loadExtras', () => {
  it('overlays the bound profile, keeps the device stats', () => {
    const dev = memStorage({
      [EXTRAS_KEY]: JSON.stringify({
        ...emptyExtras(),
        stats: { ...emptyExtras().stats, bossKills: 3 },
        daily: { lastClaim: '2026-01-01', streak: 1, boostMatches: 0 },
      }),
    });
    const p = {
      ...defaultProfile(0),
      daily: { lastClaim: '2026-11-29', streak: 5, boostMatches: 1 },
      achievements: { 'rift-walker': '2026-11-29' },
    };
    expect(loadExtras(dev).daily.streak).toBe(1); // unbound: the device record
    bindProfileStateSource(() => p);
    const ex = loadExtras(dev);
    expect(ex.stats.bossKills).toBe(3);
    expect(ex.daily).toEqual(profileDaily(p));
    expect(ex.achievements).toEqual({ 'rift-walker': '2026-11-29' });
  });

  it('addSessionGains adds Lab levels bought while the stored profile was unread', () => {
    const anchor = { ...defaultProfile(0), labs: { inferno: 2 } };
    const base = { ...defaultProfile(0), labs: {} };
    const current = { ...defaultProfile(0), labs: { inferno: 1, 'pulse-turret': 1 } };
    expect(profileLabs(addSessionGains(anchor, base, current, 1))).toEqual({
      inferno: 3,
      'pulse-turret': 1,
    });
  });
});

describe('G5 F8: Graphics Auto for existing players', () => {
  it("maps a stored 1.0.x 'high' to 'auto' once, keeps 'low', then respects choices", () => {
    const s = memStorage({ [SETTINGS_KEY]: JSON.stringify(V101_PROFILE.settings) });
    expect(new SettingsStore(s).get().graphics).toBe('auto');
    expect(JSON.parse(s.m.get(SETTINGS_KEY)!).settingsVersion).toBe(SETTINGS_VERSION);
    const store = new SettingsStore(s);
    store.set({ graphics: 'high' }); // an explicit choice now
    expect(new SettingsStore(s).get().graphics).toBe('high');

    const low = memStorage({
      [SETTINGS_KEY]: JSON.stringify({ ...V101_PROFILE.settings, graphics: 'low' }),
    });
    expect(new SettingsStore(low).get().graphics).toBe('low');
    expect(new SettingsStore(memStorage()).get().graphics).toBe('auto'); // fresh install
  });
});
