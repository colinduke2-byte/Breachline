import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import {
  KV_LS_PREFIX,
  createLocalStorageStore,
  openIdbStore,
  openKvStore,
  type LocalStorageLike,
} from '@meta/kv';

const memLs = (): LocalStorageLike & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
};

const throwingLs: LocalStorageLike = {
  getItem: () => {
    throw new Error('denied');
  },
  setItem: () => {
    throw new Error('quota');
  },
  removeItem: () => {
    throw new Error('denied');
  },
};

describe('kv backends', () => {
  it('IndexedDB: set/get/delete round-trip and survives reopening', async () => {
    const factory = new IDBFactory();
    const a = await openIdbStore(factory);
    expect(a?.kind).toBe('indexeddb');
    expect(await a!.set('k', 'v1')).toBe(true);
    expect(await a!.get('k')).toBe('v1');
    const b = await openIdbStore(factory);
    expect(await b!.get('k')).toBe('v1');
    expect(await b!.delete('k')).toBe(true);
    expect(await b!.get('k')).toBeUndefined();
  });

  it('openKvStore prefers IndexedDB, then localStorage, then memory', async () => {
    expect((await openKvStore({ indexedDB: new IDBFactory(), localStorage: memLs() })).kind).toBe(
      'indexeddb',
    );
    const ls = memLs();
    const s = await openKvStore({ indexedDB: null, localStorage: ls });
    expect(s.kind).toBe('localstorage');
    await s.set('profile', 'x');
    expect(ls.data.get(`${KV_LS_PREFIX}profile`)).toBe('x');
    expect((await openKvStore({ localStorage: throwingLs })).kind).toBe('memory');
    expect((await openKvStore({})).kind).toBe('memory');
  });

  it('falls back when IndexedDB throws on open or never answers', async () => {
    const broken = {
      open: () => {
        throw new Error('SecurityError');
      },
    } as unknown as IDBFactory;
    expect((await openKvStore({ indexedDB: broken, localStorage: memLs() })).kind).toBe(
      'localstorage',
    );
    const hanging = { open: () => ({}) } as unknown as IDBFactory;
    expect(await openIdbStore(hanging, 'x', 20)).toBeNull();
  });

  it('a failing localStorage never throws: reads undefined, writes false', async () => {
    const s = createLocalStorageStore(throwingLs);
    expect(await s.get('a')).toBeUndefined();
    expect(await s.set('a', 'b')).toBe(false);
    expect(await s.delete('a')).toBe(false);
  });
});
