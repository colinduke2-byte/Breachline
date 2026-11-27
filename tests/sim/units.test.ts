/** G0 F2: UnitRefs stay valid for the whole tick; removal is deferred and stable. */
import { describe, expect, it } from 'vitest';
import { UnitStore } from '@sim/units';

const fill = (n: number): UnitStore => {
  const s = new UnitStore(4);
  for (let i = 0; i < n; i++) s.add(100 + i, 0, 0, 0, i, 1, 1, 0);
  return s;
};

describe('UnitStore deferred removal', () => {
  it('killing a unit mid-loop does not move any other unit (was: swap-remove)', () => {
    const s = fill(5);
    const refs = [0, 1, 2, 3, 4];
    s.kill(0); // the first kill of a query-then-damage loop
    for (const r of refs.slice(1)) expect(s.id[r]).toBe(100 + r);
    expect(s.isAlive(0)).toBe(false);
    expect(s.indexOf(100)).toBe(-1);
    expect(s.indexOf(104)).toBe(4);
  });

  it('appended units go to the end; compaction is stable', () => {
    const s = fill(5); // grows past the initial capacity of 4
    s.kill(1);
    s.kill(3);
    s.add(200, 0, 0, 0, 0, 1, 1, 0);
    s.compact();
    expect(Array.from(s.id.subarray(0, s.count))).toEqual([100, 102, 104, 200]);
    expect(Array.from(s.distance.subarray(0, s.count))).toEqual([0, 2, 4, 0]);
    expect(s.deadCount).toBe(0);
  });

  it('kill is idempotent and snapshots are only legal after compaction', () => {
    const s = fill(3);
    s.kill(2);
    s.kill(2);
    expect(s.deadCount).toBe(1);
    expect(() => s.snapshot()).toThrow(/mid-tick/);
    s.compact();
    const r = new UnitStore(1);
    r.restore(s.snapshot());
    expect(r.count).toBe(2);
    expect(r.isAlive(1)).toBe(true);
  });
});
