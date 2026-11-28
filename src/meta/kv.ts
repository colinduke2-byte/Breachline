/**
 * Tiny async key-value store for saves (PLAN §2.6), with three backends tried in order:
 * IndexedDB → localStorage → in-memory. Values are JSON strings in every backend.
 *
 * Every operation is wrapped in try/catch and NEVER throws or rejects: a read failure returns
 * `undefined`, a write failure returns `false` (private mode, quota, disabled storage, a Safari
 * IndexedDB that never opens). The environment (`indexedDB`, `localStorage`) is injected so
 * tests run in Node (tests/meta use `fake-indexeddb`).
 */
export type KvKind = 'indexeddb' | 'localstorage' | 'memory';

export interface KvStore {
  readonly kind: KvKind;
  /** The stored string, or undefined (missing or unreadable). */
  get(key: string): Promise<string | undefined>;
  /** true if persisted. */
  set(key: string, value: string): Promise<boolean>;
  delete(key: string): Promise<boolean>;
}

export interface LocalStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const KV_DB_NAME = 'breachline';
export const KV_STORE_NAME = 'kv';
/** localStorage key prefix of the fallback backend. */
export const KV_LS_PREFIX = 'breachline.kv.';
/** A Safari private-mode IndexedDB can hang on open: give up after this many ms. */
export const IDB_OPEN_TIMEOUT_MS = 2000;

export function createMemoryStore(): KvStore & { readonly data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    kind: 'memory',
    data,
    get: (k) => Promise.resolve(data.get(k)),
    set: (k, v) => (data.set(k, v), Promise.resolve(true)),
    delete: (k) => Promise.resolve(data.delete(k) || true),
  };
}

export function createLocalStorageStore(ls: LocalStorageLike, prefix = KV_LS_PREFIX): KvStore {
  return {
    kind: 'localstorage',
    get: (k) => {
      try {
        return Promise.resolve(ls.getItem(prefix + k) ?? undefined);
      } catch {
        return Promise.resolve(undefined);
      }
    },
    set: (k, v) => {
      try {
        ls.setItem(prefix + k, v);
        return Promise.resolve(true);
      } catch {
        return Promise.resolve(false);
      }
    },
    delete: (k) => {
      try {
        ls.removeItem(prefix + k);
        return Promise.resolve(true);
      } catch {
        return Promise.resolve(false);
      }
    },
  };
}

function request<T>(make: () => IDBRequest<T>): Promise<T | undefined> {
  return new Promise((resolve) => {
    try {
      const r = make();
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

/** Write through a transaction and resolve on COMPLETE (durable), false on error/abort. */
function write(db: IDBDatabase, op: (s: IDBObjectStore) => void): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(KV_STORE_NAME, 'readwrite');
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
      op(tx.objectStore(KV_STORE_NAME));
    } catch {
      resolve(false);
    }
  });
}

/** Open (creating if needed) the IndexedDB backend, or null if it can't be opened. */
export function openIdbStore(
  factory: IDBFactory,
  dbName = KV_DB_NAME,
  timeoutMs = IDB_OPEN_TIMEOUT_MS,
): Promise<KvStore | null> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (v: KvStore | null): void => {
      if (settled) return;
      settled = true;
      resolve(v);
    };
    const timer = setTimeout(() => done(null), timeoutMs);
    try {
      const req = factory.open(dbName, 1);
      req.onupgradeneeded = () => {
        try {
          if (!req.result.objectStoreNames.contains(KV_STORE_NAME))
            req.result.createObjectStore(KV_STORE_NAME);
        } catch {
          /* onerror follows */
        }
      };
      req.onerror = () => {
        clearTimeout(timer);
        done(null);
      };
      req.onblocked = () => {
        clearTimeout(timer);
        done(null);
      };
      req.onsuccess = () => {
        clearTimeout(timer);
        const db = req.result;
        if (settled) {
          db.close();
          return;
        }
        done({
          kind: 'indexeddb',
          get: async (k) => {
            const v = await request(() =>
              db.transaction(KV_STORE_NAME, 'readonly').objectStore(KV_STORE_NAME).get(k),
            );
            return typeof v === 'string' ? v : undefined;
          },
          set: (k, v) => write(db, (s) => s.put(v, k)),
          delete: (k) => write(db, (s) => s.delete(k)),
        });
      };
    } catch {
      clearTimeout(timer);
      done(null);
    }
  });
}

export interface KvEnvironment {
  indexedDB?: IDBFactory | null;
  localStorage?: LocalStorageLike | null;
}

function probeLocalStorage(ls: LocalStorageLike): boolean {
  try {
    const k = `${KV_LS_PREFIX}__probe`;
    ls.setItem(k, '1');
    ls.removeItem(k);
    return true;
  } catch {
    return false;
  }
}

/** The browser's globals, each guarded (accessing `localStorage` can itself throw). */
export function browserKvEnvironment(): KvEnvironment {
  const env: KvEnvironment = {};
  try {
    if (typeof indexedDB !== 'undefined') env.indexedDB = indexedDB;
  } catch {
    /* none */
  }
  try {
    if (typeof localStorage !== 'undefined') env.localStorage = localStorage;
  } catch {
    /* none */
  }
  return env;
}

/** The best available backend: IndexedDB, else localStorage, else memory (never fails). */
export async function openKvStore(env: KvEnvironment = browserKvEnvironment()): Promise<KvStore> {
  if (env.indexedDB) {
    const idb = await openIdbStore(env.indexedDB);
    if (idb) return idb;
  }
  if (env.localStorage && probeLocalStorage(env.localStorage))
    return createLocalStorageStore(env.localStorage);
  return createMemoryStore();
}
