/** G8 F6: `collectInRange` (the neutral "in range" outlines of a support tower with no aura). */
import { describe, expect, it } from 'vitest';
import { collectInRange } from '@game/views/buffs/buffVizMath';

const T = (id: number, x: number, y: number) => ({ state: { id, x, y } });

describe('collectInRange', () => {
  it('centre to centre within r (inclusive), skipping itself, reusing `out`', () => {
    const towers = [T(1, 100, 100), T(2, 200, 100), T(3, 100, 250), T(4, 160, 180)];
    const out: { x: number; y: number }[] = [];
    expect(collectInRange(towers, 100, 100, 100, 1, out)).toBe(2);
    expect(out.slice(0, 2)).toEqual([
      { x: 200, y: 100 }, // exactly r: in (the sim's `>` rule)
      { x: 160, y: 180 },
    ]);
    const first = out[0];
    expect(collectInRange(towers, 100, 100, 160, -1, out)).toBe(4);
    expect(out[0]).toBe(first); // entries are reused, not reallocated
    expect(collectInRange(towers, 100, 100, 0, -1, out)).toBe(0);
  });
});
