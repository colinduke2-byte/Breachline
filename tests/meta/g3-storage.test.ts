/**
 * G3 F1 (storage failures never destroy a profile, tiers reconcile, failures are visible) and
 * G3 F4 (reward + save clear are one transaction; a replayed final round can't pay twice).
 * Reproduces the G3 review probes with injected stores.
 */
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it, vi } from 'vitest';
import { standardContent } from '@data/standard';
import { buildMatchContent, worldConfigFor, type MatchConfig } from '@game/matchContent';
import {
  DEFAULT_SETTINGS,
  KV_LS_PREFIX,
  MATCH_KEY,
  MatchSession,
  MetaService,
  PROFILE_KEY,
  STORAGE_NOTICE,
  createLocalStorageStore,
  createMemoryStore,
  defaultProfile,
  openIdbStore,
  openKvStore,
  openMirrorStore,
  restoreMatch,
  worldInputsFor,
  type KvEntry,
  type KvRead,
  type KvStore,
  type LocalStorageLike,
  type MatchSave,
  type Profile,
} from '@meta/index';
import { createWorld, type World } from '@sim/world';

const readSettings = () => DEFAULT_SETTINGS;

/** A memory store whose reads / writes can be made to fail. */
function faultyStore(kind: KvStore['kind'] = 'indexeddb') {
  const inner = createMemoryStore();
  const f = { failReads: 0, failWrites: false };
  const store: KvStore & { data: Map<string, string>; f: typeof f } = {
    kind,
    data: inner.data,
    f,
    read: (k): Promise<KvRead> => {
      if (f.failReads > 0) {
        f.failReads--;
        return Promise.resolve({ status: 'error' });
      }
      return inner.read(k);
    },
    get: async (k) => {
      const r = await store.read(k);
      return r.status === 'found' ? r.value : undefined;
    },
    set: (k, v) => (f.failWrites ? Promise.resolve(false) : inner.set(k, v)),
    delete: (k) => (f.failWrites ? Promise.resolve(false) : inner.delete(k)),
    setMany: (e) => (f.failWrites ? Promise.resolve(false) : inner.setMany(e)),
  };
  return store;
}

const memLs = (): LocalStorageLike & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
};

const veteran = (): Profile => ({ ...defaultProfile(1000), xp: 5000, level: 8, shards: 400 });

describe('G3 F1: a failed read is not a first run', () => {
  it('a store whose first read fails keeps its level 8 profile (review probe)', async () => {
    const kv = faultyStore();
    kv.data.set(PROFILE_KEY, JSON.stringify(veteran()));
    const stored = kv.data.get(PROFILE_KEY);
    kv.f.failReads = 1; // the profile read fails, the match read works
    const m = await MetaService.open({ kv, now: () => 2000, readSettings });
    expect(m.profile.level).toBe(1); // placeholder session
    expect(m.takeNotices()).toContain(STORAGE_NOTICE.readFailed);
    expect(m.storageWarning).toBe(STORAGE_NOTICE.readFailed);
    await m.flush();
    expect(kv.data.get(PROFILE_KEY)).toBe(stored); // untouched

    // Still unreadable on the next write: still untouched.
    kv.f.failReads = 1;
    m.commit({ ...m.profile, shards: 25, updatedAt: 2100 });
    await m.flush();
    expect(kv.data.get(PROFILE_KEY)).toBe(stored);

    // Readable again: the session's gains (+25 shards, +100 XP since boot) are ADDED to the
    // stored profile (G3-delta N2), then it is saved.
    const base = defaultProfile(2000);
    m.commit({ ...m.profile, xp: base.xp + 100, updatedAt: 2200 });
    await m.flush();
    const now = JSON.parse(kv.data.get(PROFILE_KEY)!) as Profile;
    expect(now).toMatchObject({ xp: 5100, shards: 400 + 25 - base.shards });
    expect(now.level).toBeGreaterThanOrEqual(8);
    expect(m.profile).toMatchObject({ xp: 5100 });
    expect(m.storageWarning).toBeNull();
  });

  it('a failed match read keeps the saved match; it reappears once readable', async () => {
    const kv = faultyStore();
    kv.data.set(PROFILE_KEY, JSON.stringify(veteran()));
    const save = {
      version: 1,
      savedAt: 5,
      config: { mapId: 'dustfall-mine', difficultyId: 'medium', mode: 'standard' },
      label: { mapName: 'Dustfall Mine', round: 9 },
      inputs: {},
      progress: { awarded: false, pops: {}, cash: {}, dropsConsumed: {} },
      snapshot: { v: 5, seed: 1, contentHash: 'x', state: {} },
    };
    kv.data.set(MATCH_KEY, JSON.stringify(save));
    const read = kv.read.bind(kv);
    let failMatch = true;
    kv.read = (k) =>
      k === MATCH_KEY && failMatch ? Promise.resolve({ status: 'error' } as KvRead) : read(k);
    const m = await MetaService.open({ kv, readSettings });
    expect(m.hasSavedMatch()).toBe(false);
    m.commit({ ...m.profile, shards: 1 });
    await m.flush();
    expect(kv.data.has(MATCH_KEY)).toBe(true);
    failMatch = false;
    await m.retryStorage();
    expect(m.hasSavedMatch()).toBe(true);
    expect(m.matchSave?.label.round).toBe(9);
  });

  it('IndexedDB down for one boot, then back: the newer profile and match survive', async () => {
    const factory = new IDBFactory();
    const ls = memLs();
    const env = { indexedDB: factory, localStorage: ls };
    const broken = {
      open: () => {
        throw new Error('InvalidStateError');
      },
    } as unknown as IDBFactory;

    // Boot 1: IndexedDB + mirror.
    const kv1 = await openKvStore(env);
    expect(kv1.kind).toBe('indexeddb');
    const a = await MetaService.open({ kv: kv1, mirror: openMirrorStore(kv1, env), readSettings });
    a.commit({ ...a.profile, xp: 900, level: 3, updatedAt: 10 });
    await a.flush();
    expect(JSON.parse(ls.data.get(`${KV_LS_PREFIX}${PROFILE_KEY}`)!).xp).toBe(900); // mirrored

    // Boot 2: IndexedDB fails to open -> the localStorage tier, which holds the mirror.
    const kv2 = await openKvStore({ indexedDB: broken, localStorage: ls });
    expect(kv2.kind).toBe('localstorage');
    expect(openMirrorStore(kv2, env)).toBeNull();
    const b = await MetaService.open({ kv: kv2, mirror: null, readSettings });
    expect(b.profile.xp).toBe(900); // not level 1
    b.commit({ ...b.profile, xp: 1500, level: 4, updatedAt: 20 });
    b.saveMatch({
      version: 1,
      savedAt: 21,
      config: { mapId: 'dustfall-mine', difficultyId: 'medium', mode: 'standard' },
      label: { mapName: 'Dustfall Mine', round: 4 },
      inputs: {},
      progress: { awarded: false, pops: {}, cash: {}, dropsConsumed: {} },
      snapshot: { v: 5, seed: 1, contentHash: 'x', state: {} },
    } as unknown as MatchSave);
    await b.flush();

    // Boot 3: IndexedDB is back. The fallback's newer profile and match win and move over.
    const kv3 = await openKvStore(env);
    expect(kv3.kind).toBe('indexeddb');
    const c = await MetaService.open({ kv: kv3, mirror: openMirrorStore(kv3, env), readSettings });
    expect(c.profile.xp).toBe(1500);
    expect(c.matchSave?.label.round).toBe(4);
    await c.flush();
    expect(JSON.parse((await kv3.get(PROFILE_KEY))!).xp).toBe(1500);
    expect(await kv3.get(MATCH_KEY)).toBeDefined();
    expect(ls.data.has(`${KV_LS_PREFIX}${MATCH_KEY}`)).toBe(false); // moved, not duplicated

    // Boot 4: no stale copy brings anything back.
    const d = await MetaService.open({
      kv: (await openIdbStore(factory))!,
      mirror: createLocalStorageStore(ls),
      readSettings,
    });
    d.clearMatch();
    await d.flush();
    const e = await MetaService.open({
      kv: (await openIdbStore(factory))!,
      mirror: createLocalStorageStore(ls),
      readSettings,
    });
    expect(e.matchSave).toBeNull();
    expect(e.profile.xp).toBe(1500);
  });

  it('an older mirror never overrides the primary; a newer one does', async () => {
    const kv = createMemoryStore();
    const mirror = createMemoryStore();
    kv.data.set(PROFILE_KEY, JSON.stringify({ ...veteran(), updatedAt: 50 }));
    mirror.data.set(PROFILE_KEY, JSON.stringify({ ...defaultProfile(10), xp: 10 }));
    const a = await MetaService.open({ kv, mirror, readSettings });
    expect(a.profile.xp).toBe(5000);
    await a.flush();
    expect(JSON.parse(mirror.data.get(PROFILE_KEY)!).xp).toBe(5000); // the mirror caught up
    mirror.data.set(PROFILE_KEY, JSON.stringify({ ...veteran(), xp: 6000, updatedAt: 60 }));
    const b = await MetaService.open({ kv, mirror, readSettings });
    expect(b.profile.xp).toBe(6000);
  });

  it('primary unreadable but the mirror is fine: play on the mirror, never write the primary', async () => {
    const kv = faultyStore();
    const mirror = createMemoryStore();
    kv.data.set(PROFILE_KEY, JSON.stringify({ ...veteran(), xp: 7000, updatedAt: 70 }));
    mirror.data.set(PROFILE_KEY, JSON.stringify({ ...veteran(), updatedAt: 50 }));
    kv.f.failReads = 3; // load + two retries
    const m = await MetaService.open({ kv, mirror, readSettings, now: () => 80 });
    expect(m.profile.xp).toBe(5000);
    m.commit({ ...m.profile, shards: 999, updatedAt: 80 });
    await m.flush();
    expect(JSON.parse(kv.data.get(PROFILE_KEY)!).xp).toBe(7000); // held back
    m.commit({ ...m.profile, updatedAt: 81 });
    await m.flush();
    // Readable now: the newer primary (7000 XP) plus the session's +599 shards (N2: added).
    expect(JSON.parse(kv.data.get(PROFILE_KEY)!)).toMatchObject({ xp: 7000, shards: 999 });
  });
});

describe('G3 F1: failures are visible', () => {
  it('a failing write raises a notice once, stays dirty and is retried', async () => {
    const kv = faultyStore();
    const m = await MetaService.open({ kv, readSettings });
    await m.flush();
    m.takeNotices();
    kv.f.failWrites = true;
    m.commit({ ...m.profile, shards: 5 });
    await m.flush();
    m.commit({ ...m.profile, shards: 6 });
    await m.flush();
    expect(m.takeNotices()).toEqual([STORAGE_NOTICE.writeFailed]);
    expect(m.storageWarning).toBe(STORAGE_NOTICE.writeFailed);
    kv.f.failWrites = false;
    await m.retryStorage();
    expect(JSON.parse(kv.data.get(PROFILE_KEY)!).shards).toBe(6);
    expect(m.storageWarning).toBeNull();
  });

  it('the memory-only fallback is announced', async () => {
    const kv = await openKvStore({});
    expect(kv.kind).toBe('memory');
    const m = await MetaService.open({ kv, readSettings });
    expect(m.backend).toBe('memory');
    expect(m.takeNotices()).toContain(STORAGE_NOTICE.memory);
    expect(m.storageWarning).toBe(STORAGE_NOTICE.memory);
  });

  it('IndexedDB reopens a closed connection and retries', async () => {
    const factory = new IDBFactory();
    const dbs: IDBDatabase[] = [];
    const spy = {
      open: (name: string, v?: number) => {
        const req = factory.open(name, v);
        req.addEventListener('success', () => dbs.push(req.result));
        return req;
      },
    } as unknown as IDBFactory;
    const kv = (await openIdbStore(spy))!;
    expect(await kv.set('a', '1')).toBe(true);
    dbs[0]!.close(); // the connection is gone (backgrounded tab, storage pressure)
    expect(await kv.set('b', '2')).toBe(true);
    expect(await kv.read('a')).toEqual({ status: 'found', value: '1' });
    expect(await kv.read('zz')).toEqual({ status: 'missing' });
    expect(dbs.length).toBe(2);
  });

  it('localStorage reads are three-state', async () => {
    const ls = memLs();
    const s = createLocalStorageStore(ls);
    expect(await s.read('k')).toEqual({ status: 'missing' });
    await s.set('k', 'v');
    expect(await s.read('k')).toEqual({ status: 'found', value: 'v' });
    const bad = createLocalStorageStore({
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => undefined,
      removeItem: () => undefined,
    });
    expect(await bad.read('k')).toEqual({ status: 'error' });
  });
});

// ── F4 ──────────────────────────────────────────────────────────────────────────────────────

const content = buildMatchContent(standardContent, { finalRound: 3 });
const cfg: MatchConfig = { mapId: 'dustfall-mine', difficultyId: 'medium', mode: 'standard' };
const SPOTS = [
  { x: 1000, y: 265 },
  { x: 300, y: 495 },
  { x: 1000, y: 705 },
];

function playRound(w: World): void {
  w.enqueue({ type: 'startRound' });
  w.tick();
  let guard = 0;
  while (w.state.phase === 'round' && guard++ < 60 * 300) w.tick();
}

function newMatch(meta: MetaService) {
  const inputs = worldInputsFor(meta.profile, content, cfg.mode, { unlockAll: false });
  const make = (seed: number): World => createWorld(worldConfigFor(content, cfg, inputs), seed);
  const world = make(5);
  const session = new MatchSession(meta, { config: cfg, inputs });
  session.attach(world);
  for (const s of SPOTS) world.enqueue({ type: 'placeTower', towerType: 'pulse-turret', ...s });
  world.tick();
  return { world, session, make };
}

describe('G3 F4: reward and save clear are atomic', () => {
  it('IndexedDB setMany is one transaction: a failing entry writes nothing', async () => {
    const kv = (await openIdbStore(new IDBFactory()))!;
    const bad = [
      { key: 'a', value: '1' },
      { key: {} as unknown as string, value: '2' }, // DataError: not a valid key
    ] satisfies KvEntry[];
    expect(await kv.setMany(bad)).toBe(false);
    expect(await kv.read('a')).toEqual({ status: 'missing' });
    expect(
      await kv.setMany([
        { key: 'a', value: '1' },
        { key: 'b', value: '2' },
      ]),
    ).toBe(true);
    expect(await kv.setMany([{ key: 'a', value: null }])).toBe(true);
    expect(await kv.read('a')).toEqual({ status: 'missing' });
    expect(await kv.read('b')).toEqual({ status: 'found', value: '2' });
  });

  it('a win writes the paid profile and clears the save in one setMany', async () => {
    const kv = createMemoryStore();
    const meta = await MetaService.open({ kv, readSettings, persist: () => Promise.resolve(true) });
    const { world } = newMatch(meta);
    playRound(world);
    playRound(world);
    await meta.flush();
    expect(kv.data.has(MATCH_KEY)).toBe(true);
    const setMany = vi.spyOn(kv, 'setMany');
    playRound(world);
    expect(world.state.phase).toBe('won');
    await meta.flush();
    const calls = setMany.mock.calls.map((c) => c[0].map((e) => [e.key, e.value === null]));
    expect(calls).toEqual([
      [
        [PROFILE_KEY, false],
        [MATCH_KEY, true],
      ],
    ]);
    expect(kv.data.has(MATCH_KEY)).toBe(false);
    expect(JSON.parse(kv.data.get(PROFILE_KEY)!).xp).toBeGreaterThan(0);
  });

  it('killed between the two writes: Continue replays the final round but pays once', async () => {
    // A non-transactional store (localStorage-like) that "dies" after the first entry of the
    // next multi-key write: the paid profile lands, the match clear never does.
    const ls = memLs();
    const base = createLocalStorageStore(ls);
    let killArmed = false;
    let dead = false;
    const dying: KvStore = {
      ...base,
      setMany: async (entries) => {
        if (dead) return false;
        if (killArmed && entries.length > 1) {
          dead = true;
          return base.setMany(entries.slice(0, 1));
        }
        return base.setMany(entries);
      },
      set: (k, v) => (dead ? Promise.resolve(false) : base.set(k, v)),
      delete: (k) => (dead ? Promise.resolve(false) : base.delete(k)),
    };

    const meta = await MetaService.open({
      kv: dying,
      readSettings,
      persist: () => Promise.resolve(true),
    });
    const { world, session } = newMatch(meta);
    playRound(world);
    playRound(world);
    await meta.flush();
    const saveBefore = JSON.parse(ls.data.get(`${KV_LS_PREFIX}${MATCH_KEY}`)!) as MatchSave;
    expect(saveBefore.matchId).toBe(session.matchId);
    killArmed = true;
    playRound(world);
    expect(world.state.phase).toBe('won');
    await meta.flush();
    expect(dead).toBe(true);
    const paid = JSON.parse(ls.data.get(`${KV_LS_PREFIX}${PROFILE_KEY}`)!) as Profile;
    expect(paid.xp).toBeGreaterThan(0);
    expect(paid.paidAwards).toEqual([`${session.matchId}:won`]);
    expect(ls.data.has(`${KV_LS_PREFIX}${MATCH_KEY}`)).toBe(true); // the stale round-2 save

    // Next boot: Continue -> replay round 3 -> win again.
    const meta2 = await MetaService.open({ kv: createLocalStorageStore(ls), readSettings });
    const save = meta2.matchSave!;
    expect(save.label.round).toBe(2);
    const r = restoreMatch(save, (s) => createWorld(worldConfigFor(content, cfg, save.inputs), s));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const s2 = new MatchSession(meta2, {
      config: save.config,
      inputs: save.inputs,
      progress: save.progress,
      ...(save.matchId !== undefined ? { matchId: save.matchId } : {}),
    });
    s2.attach(r.world);
    playRound(r.world);
    expect(r.world.state.phase).toBe('won');
    expect(s2.summary).toMatchObject({ awarded: false, alreadyPaid: true });
    expect(meta2.profile.xp).toBe(paid.xp);
    expect(meta2.profile.shards).toBe(paid.shards);
    expect(meta2.matchSave).toBeNull();
    await meta2.flush();
    expect(ls.data.has(`${KV_LS_PREFIX}${MATCH_KEY}`)).toBe(false);
    expect(JSON.parse(ls.data.get(`${KV_LS_PREFIX}${PROFILE_KEY}`)!).xp).toBe(paid.xp);
  });

  it('a new match (Restart) gets a new id, so its own win is paid', async () => {
    const meta = await MetaService.open({ kv: createMemoryStore(), readSettings });
    const a = newMatch(meta);
    const b = newMatch(meta);
    expect(a.session.matchId).not.toBe(b.session.matchId);
    for (let i = 0; i < 3; i++) playRound(a.world);
    const xp1 = meta.profile.xp;
    for (let i = 0; i < 3; i++) playRound(b.world);
    expect(meta.profile.xp).toBeGreaterThan(xp1);
    expect(meta.profile.paidAwards).toHaveLength(2);
  });
});
