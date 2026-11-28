/** G3-delta N2 (P4-02): read-failure recovery ADDS the session's gains to the stored profile. */
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  MetaService,
  PROFILE_KEY,
  createMemoryStore,
  defaultProfile,
  type KvRead,
  type KvStore,
  type Profile,
} from '@meta/index';
import { addSessionGains } from '@meta/profile';

const readSettings = () => DEFAULT_SETTINGS;

const p = (o: Partial<Profile>): Profile => ({ ...defaultProfile(0), ...o });

describe('addSessionGains', () => {
  const base = p({
    xp: 100,
    shards: 50,
    towerXp: { pulse: 10 },
    supportDrops: { crate: 2 },
    research: ['a', 'b'],
    unlocks: ['x'],
    stats: { ...defaultProfile(0).stats, matches: 3, pops: 100, bestRound: 12 },
  });
  // The session: +40 XP, spent 30 shards on node 'c', reset node 'b', used one crate, +5 pulse XP.
  const current = p({
    ...base,
    xp: 140,
    shards: 20,
    towerXp: { pulse: 15, scatter: 3 },
    supportDrops: { crate: 1 },
    research: ['a', 'c'],
    unlocks: ['x', 'y'],
    stats: { ...base.stats, matches: 4, pops: 180, bestRound: 20 },
    medals: { m1: { wins: 1, bestRound: 20 } },
    paidAwards: ['t1'],
  });
  const anchor = p({
    xp: 5000,
    shards: 400,
    towerXp: { pulse: 900 },
    supportDrops: { crate: 5 },
    research: ['a', 'b', 'z'],
    unlocks: ['x', 'w'],
    stats: { ...defaultProfile(0).stats, matches: 50, pops: 9000, bestRound: 40 },
    medals: { m1: { wins: 3, bestRound: 10 } },
    paidAwards: ['t0'],
  });

  it('adds earnings and subtracts spending on top of the profile just read', () => {
    const r = addSessionGains(anchor, base, current, 777);
    expect(r.xp).toBe(5040);
    expect(r.shards).toBe(370);
    expect(r.towerXp).toEqual({ pulse: 905, scatter: 3 });
    expect(r.supportDrops).toEqual({ crate: 4 });
    expect(r.research).toEqual(['a', 'z', 'c']);
    expect(r.unlocks.sort()).toEqual(['w', 'x', 'y']);
    expect(r.stats).toMatchObject({ matches: 51, pops: 9080, bestRound: 40 });
    expect(r.medals.m1).toEqual({ wins: 3, bestRound: 20 });
    expect(r.paidAwards!.sort()).toEqual(['t0', 't1']);
    expect(r.updatedAt).toBe(777);
  });

  it('never goes below zero and is a no-op for a session that did nothing', () => {
    const poor = p({ shards: 5, supportDrops: {} });
    const r = addSessionGains(poor, base, current, 1);
    expect(r.shards).toBe(0);
    expect(r.supportDrops.crate ?? 0).toBe(0);
    const same = addSessionGains(anchor, base, base, 1);
    expect({ ...same, updatedAt: 0 }).toEqual({ ...anchor, updatedAt: 0, level: same.level });
  });
});

/** A memory store whose first `n` reads fail. */
function flakyStore(n: number): KvStore & { data: Map<string, string> } {
  const inner = createMemoryStore();
  let fails = n;
  return {
    kind: 'indexeddb',
    data: inner.data,
    read: (k): Promise<KvRead> =>
      fails-- > 0 ? Promise.resolve({ status: 'error' }) : inner.read(k),
    get: (k) => inner.get(k),
    set: (k, v) => inner.set(k, v),
    delete: (k) => inner.delete(k),
    setMany: (e) => inner.setMany(e),
  };
}

describe('MetaService recovery (N2)', () => {
  it('shards spent on a placeholder session are not refunded by the recovery', async () => {
    const kv = flakyStore(1);
    kv.data.set(PROFILE_KEY, JSON.stringify(p({ xp: 5000, shards: 400, updatedAt: 10 })));
    const m = await MetaService.open({ kv, readSettings, now: () => 100 });
    const start = m.profile;
    // Earned 60 shards, then spent 50 of them (still on the placeholder: the read failed).
    m.commit({ ...start, shards: start.shards + 10, xp: start.xp + 30 });
    await m.flush(); // retry succeeds here
    const saved = JSON.parse(kv.data.get(PROFILE_KEY)!) as Profile;
    expect(saved.shards).toBe(410);
    expect(saved.xp).toBe(5030);
    expect(m.profile.shards).toBe(410);
    // Later commits are plain (no second application of the gains).
    m.commit({ ...m.profile, shards: m.profile.shards + 1 });
    await m.flush();
    expect((JSON.parse(kv.data.get(PROFILE_KEY)!) as Profile).shards).toBe(411);
  });

  it('a session on a NEWER mirror keeps the mirror progress when the primary comes back', async () => {
    const kv = flakyStore(1);
    const mirror = createMemoryStore();
    kv.data.set(PROFILE_KEY, JSON.stringify(p({ xp: 1000, shards: 10, updatedAt: 10 })));
    mirror.data.set(PROFILE_KEY, JSON.stringify(p({ xp: 2000, shards: 90, updatedAt: 20 })));
    const m = await MetaService.open({ kv, mirror, readSettings, now: () => 100 });
    expect(m.profile.xp).toBe(2000);
    m.commit({ ...m.profile, xp: 2050, shards: 80 });
    await m.flush();
    expect(JSON.parse(kv.data.get(PROFILE_KEY)!)).toMatchObject({ xp: 2050, shards: 80 });
  });
});
