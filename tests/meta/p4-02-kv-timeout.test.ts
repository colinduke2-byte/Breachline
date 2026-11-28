/** P4-02: IndexedDB reads and writes time out like `open` does (never stall the save chain). */
import { describe, expect, it } from 'vitest';
import { openIdbStore } from '@meta/kv';

/** An IndexedDB stand-in that opens fine but whose transactions never answer. */
function hangingFactory(): { factory: IDBFactory; aborted: () => number } {
  let aborts = 0;
  const tx = {
    objectStore: () => ({ get: () => ({}), put: () => undefined, delete: () => undefined }),
    abort: () => void aborts++,
  };
  const db = { transaction: () => tx, close: () => undefined };
  const factory = {
    open: () => {
      const req: Record<string, unknown> = { result: db };
      setTimeout(() => (req.onsuccess as () => void)(), 0);
      return req;
    },
  };
  return { factory: factory as unknown as IDBFactory, aborted: () => aborts };
}

describe('IndexedDB operation timeouts', () => {
  it('a read that never answers reports error (after one reopen + retry)', async () => {
    const { factory } = hangingFactory();
    const kv = (await openIdbStore(factory, 'x', 50, 20))!;
    const t0 = Date.now();
    expect(await kv.read('profile')).toEqual({ status: 'error' });
    expect(Date.now() - t0).toBeLessThan(1000);
  });

  it('a write that never completes reports false and is aborted', async () => {
    const h = hangingFactory();
    const kv = (await openIdbStore(h.factory, 'x', 50, 20))!;
    expect(await kv.set('profile', '{}')).toBe(false);
    expect(await kv.setMany([{ key: 'a', value: '1' }])).toBe(false);
    expect(h.aborted()).toBe(4); // two attempts per call
  });
});
