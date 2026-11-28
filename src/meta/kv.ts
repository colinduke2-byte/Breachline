/**
 * Tiny async key-value store for saves (PLAN §2.6), with three backends tried in order:
 * IndexedDB → localStorage → in-memory. Values are JSON strings in every backend.
 *
 * Every operation is wrapped in try/catch and NEVER throws or rejects (private mode, quota,
 * disabled storage, a Safari IndexedDB that never opens or loses its connection):
 * - `read` is three-state (G3 F1): `found` / `missing` / `error`. A caller must never treat
 *   `error` as "first run": the data may be there and readable on the next try.
 * - `set` / `delete` / `setMany` return false when nothing durable was written.
 * - IndexedDB reopens its connection once and retries when an operation fails (a connection
 *   closed while the tab was in the background), then reports the failure.
 * - `setMany` (G3 F4) writes several keys in ONE IndexedDB transaction: all or nothing.
 * - Every IndexedDB read and write has a timeout (`IDB_OP_TIMEOUT_MS`, P4-02), like `open`: a
 *   request that never answers (a wedged Safari connection) reports `error` / false instead of
 *   stalling the save chain forever. A timed-out write is aborted, so it can't land later.
 *
 * The environment (`indexedDB`, `localStorage`) is injected so tests run in Node
 * (tests/meta use `fake-indexeddb`).
 */
export type KvKind = 'indexeddb' | 'localstorage' | 'memory';

/** Result of `KvStore.read`. */
export type KvRead =
  { status: 'found'; value: string } | { status: 'missing' } | { status: 'error' };

/** One entry of `KvStore.setMany`: `value` null deletes the key. */
export interface KvEntry {
  key: string;
  value: string | null;
}

export interface KvStore {
  readonly kind: KvKind;
  /** Three-state read (see the header). */
  read(key: string): Promise<KvRead>;
  /** Convenience: the stored string, or undefined (missing OR unreadable: use `read` to tell). */
  get(key: string): Promise<string | undefined>;
  /** true if persisted. */
  set(key: string, value: string): Promise<boolean>;
  delete(key: string): Promise<boolean>;
  /**
   * Write / delete several keys, in order. IndexedDB: one transaction, all or nothing.
   * localStorage / memory: applied in order, stops at the first failure (best effort: callers
   * put the most valuable entry first). true if every entry was persisted.
   */
  setMany(entries: readonly KvEntry[]): Promise<boolean>;
}

const FOUND = (value: string): KvRead => ({ status: 'found', value });
const MISSING: KvRead = { status: 'missing' };
const ERROR: KvRead = { status: 'error' };

/** `get` on top of `read`. */
const getOf =
  (read: (k: string) => Promise<KvRead>) =>
  async (k: string): Promise<string | undefined> => {
    const r = await read(k);
    return r.status === 'found' ? r.value : undefined;
  };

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
/** P4-02: a read or write transaction that has not finished after this many ms has failed. */
export const IDB_OP_TIMEOUT_MS = 4000;

export function createMemoryStore(): KvStore & { readonly data: Map<string, string> } {
  const data = new Map<string, string>();
  const read = (k: string): Promise<KvRead> => {
    const v = data.get(k);
    return Promise.resolve(v === undefined ? MISSING : FOUND(v));
  };
  return {
    kind: 'memory',
    data,
    read,
    get: getOf(read),
    set: (k, v) => (data.set(k, v), Promise.resolve(true)),
    delete: (k) => Promise.resolve(data.delete(k) || true),
    setMany: (entries) => {
      for (const e of entries) {
        if (e.value === null) data.delete(e.key);
        else data.set(e.key, e.value);
      }
      return Promise.resolve(true);
    },
  };
}

export function createLocalStorageStore(ls: LocalStorageLike, prefix = KV_LS_PREFIX): KvStore {
  const read = (k: string): Promise<KvRead> => {
    try {
      const v = ls.getItem(prefix + k);
      return Promise.resolve(v === null ? MISSING : FOUND(v));
    } catch {
      return Promise.resolve(ERROR);
    }
  };
  return {
    kind: 'localstorage',
    read,
    get: getOf(read),
    setMany: (entries) => {
      try {
        for (const e of entries) {
          if (e.value === null) ls.removeItem(prefix + e.key);
          else ls.setItem(prefix + e.key, e.value);
        }
        return Promise.resolve(true);
      } catch {
        return Promise.resolve(false);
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

/**
 * One IndexedDB request; `error` on onerror, a throw (e.g. InvalidStateError: closed) or no answer
 * within `timeoutMs`.
 */
function readRequest(db: IDBDatabase, key: string, timeoutMs: number): Promise<KvRead> {
  return new Promise((resolveRaw) => {
    let settled = false;
    const timer = setTimeout(() => resolve(ERROR), timeoutMs);
    function resolve(v: KvRead): void {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolveRaw(v);
    }
    try {
      const r = db.transaction(KV_STORE_NAME, 'readonly').objectStore(KV_STORE_NAME).get(key);
      r.onsuccess = () => {
        const v: unknown = r.result;
        if (v === undefined) resolve(MISSING);
        else if (typeof v === 'string') resolve(FOUND(v));
        else {
          // Not written by us: hand it over as text so the caller backs it up, never drops it.
          let text: string;
          try {
            text = JSON.stringify(v) ?? String(v);
          } catch {
            text = String(v);
          }
          resolve(FOUND(text));
        }
      };
      r.onerror = () => resolve(ERROR);
    } catch {
      resolve(ERROR);
    }
  });
}

/**
 * Write through ONE transaction and resolve on COMPLETE (durable), false on error / abort / no
 * answer within `timeoutMs` (the transaction is then aborted, so it never lands late).
 */
function write(db: IDBDatabase, entries: readonly KvEntry[], timeoutMs: number): Promise<boolean> {
  return new Promise((resolveRaw) => {
    let tx: IDBTransaction | null = null;
    let settled = false;
    const timer = setTimeout(() => {
      try {
        tx?.abort();
      } catch {
        /* already finished */
      }
      resolve(false);
    }, timeoutMs);
    function resolve(v: boolean): void {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolveRaw(v);
    }
    try {
      tx = db.transaction(KV_STORE_NAME, 'readwrite');
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
      const store = tx.objectStore(KV_STORE_NAME);
      for (const e of entries) {
        if (e.value === null) store.delete(e.key);
        else store.put(e.value, e.key);
      }
    } catch {
      // A put that throws (DataError, closed connection) must not commit the earlier ones.
      try {
        tx?.abort();
      } catch {
        /* already finished */
      }
      resolve(false);
    }
  });
}

/** Open the database (creating the store), or null on error / blocked / timeout. */
function openDb(
  factory: IDBFactory,
  dbName: string,
  timeoutMs: number,
): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (v: IDBDatabase | null): void => {
      if (settled) {
        v?.close();
        return;
      }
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
        done(req.result);
      };
    } catch {
      clearTimeout(timer);
      done(null);
    }
  });
}

/**
 * Open (creating if needed) the IndexedDB backend, or null if it can't be opened.
 * A failed (or timed-out) read or write closes the connection, reopens it once and retries.
 */
export async function openIdbStore(
  factory: IDBFactory,
  dbName = KV_DB_NAME,
  timeoutMs = IDB_OPEN_TIMEOUT_MS,
  opTimeoutMs = IDB_OP_TIMEOUT_MS,
): Promise<KvStore | null> {
  const first = await openDb(factory, dbName, timeoutMs);
  if (!first) return null;
  let db: IDBDatabase | null = first;
  const watch = (d: IDBDatabase): void => {
    // The browser closed it (storage cleared, backgrounded tab) or another tab upgrades.
    d.onclose = () => {
      if (db === d) db = null;
    };
    d.onversionchange = () => {
      d.close();
      if (db === d) db = null;
    };
  };
  watch(first);
  const reopen = async (): Promise<IDBDatabase | null> => {
    try {
      db?.close();
    } catch {
      /* already closed */
    }
    db = await openDb(factory, dbName, timeoutMs);
    if (db) watch(db);
    return db;
  };
  /** Run `op`; on failure reopen once and retry. */
  const withRetry = async <T>(op: (d: IDBDatabase) => Promise<T>, failed: (r: T) => boolean) => {
    const d = db ?? (await reopen());
    if (d) {
      const r = await op(d);
      if (!failed(r)) return r;
    }
    const d2 = await reopen();
    return d2 ? op(d2) : null;
  };
  const read = async (k: string): Promise<KvRead> =>
    (await withRetry(
      (d) => readRequest(d, k, opTimeoutMs),
      (r) => r.status === 'error',
    )) ?? ERROR;
  const setMany = async (entries: readonly KvEntry[]): Promise<boolean> =>
    entries.length === 0 ||
    ((await withRetry(
      (d) => write(d, entries, opTimeoutMs),
      (ok) => !ok,
    )) ??
      false);
  return {
    kind: 'indexeddb',
    read,
    get: getOf(read),
    set: (k, v) => setMany([{ key: k, value: v }]),
    delete: (k) => setMany([{ key: k, value: null }]),
    setMany,
  };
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

/**
 * G3 F1: the second copy of the profile for a `primary` store: localStorage under the SAME keys
 * as the localStorage backend, so a session that ran on the localStorage fallback (IndexedDB
 * failed to open that boot) is found and reconciled the next time IndexedDB opens. null when the
 * primary already is localStorage (or memory), or localStorage is unusable.
 */
export function openMirrorStore(
  primary: KvStore,
  env: KvEnvironment = browserKvEnvironment(),
): KvStore | null {
  if (primary.kind !== 'indexeddb') return null;
  if (!env.localStorage || !probeLocalStorage(env.localStorage)) return null;
  return createLocalStorageStore(env.localStorage);
}
