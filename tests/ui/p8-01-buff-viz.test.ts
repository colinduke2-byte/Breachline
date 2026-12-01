/** P8-01: map-side buff visuals, the pure parts (ring tag, dashes, icon row, sources, preview cache). */
import { describe, expect, it } from 'vitest';
import {
  collectMapSources,
  forEachArcDash,
  forEachLineDash,
  iconRowCenter,
  iconRowWidth,
  iconSlots,
  isRangeBuffed,
  mixKey,
  pulse01,
  rangePct,
  rangeTagPos,
  rangeTagText,
  type MapSource,
} from '../../src/game/views/buffs/buffVizMath';
import { PreviewCache } from '../../src/game/views/buffs/PreviewCache';
import { highlightSource, highlightedSource } from '../../src/game/views/buffs/highlight';
import type { BuffChipVM, PlacementPreviewVM } from '../../src/game/views/buffs/contract';

const AREA = { x: 0, y: 0, w: 1280, h: 900 };

function chip(p: Partial<BuffChipVM>): BuffChipVM {
  return {
    stat: 'range',
    label: '+10% range',
    sourceId: 1,
    sourceKind: 'tower',
    sourceName: 'Radar Array',
    color: 0x5effc2,
    ...p,
  };
}

describe('P8-01 range ring', () => {
  it('tags the rounded percent change, nothing when unbuffed', () => {
    expect(rangeTagText(180, 252)).toBe('+40%');
    expect(rangeTagText(130, 143)).toBe('+10%');
    expect(rangeTagText(200, 180)).toBe('-10%');
    expect(rangeTagText(200, 200.4)).toBeNull();
    expect(rangePct(0, 50)).toBe(0);
    expect(isRangeBuffed(180, 180, 0.5)).toBe(false);
    expect(isRangeBuffed(180, 198, 0.5)).toBe(true);
    expect(isRangeBuffed(0, 40, 0.5)).toBe(false);
  });

  it('puts the tag at the top-right of the ring, inside the play area', () => {
    const p = rangeTagPos(400, 450, 200, AREA, 60, 26);
    expect(p.x).toBeGreaterThan(400 + 200 * 0.7 - 1);
    expect(p.y + 26).toBeLessThan(450 - 200 * 0.7 + 1);
    const edge = rangeTagPos(1250, 20, 300, AREA, 60, 26);
    expect(edge.x + 60).toBeLessThanOrEqual(1280 - 4);
    expect(edge.y).toBeGreaterThanOrEqual(4);
  });

  it('dashes the base circle evenly and the link lines clear of the art', () => {
    let n = 0;
    let lastEnd = 0;
    const count = forEachArcDash(150, 14, 10, (a0, a1) => {
      expect(a1).toBeGreaterThan(a0);
      expect(a0).toBeGreaterThanOrEqual(lastEnd - 1e-9);
      lastEnd = a1;
      n++;
    });
    expect(count).toBe(n);
    expect(n).toBe(Math.round((2 * Math.PI * 150) / 24));
    expect(lastEnd).toBeLessThanOrEqual(2 * Math.PI + 1e-9);

    const seg: number[][] = [];
    forEachLineDash(0, 0, 200, 0, 12, 9, 30, 30, (ax, ay, bx, by) => seg.push([ax, ay, bx, by]));
    expect(seg[0]![0]).toBe(30);
    expect(Math.max(...seg.map((s) => s[2]!))).toBeLessThanOrEqual(170);
    expect(forEachLineDash(0, 0, 50, 0, 12, 9, 30, 30, () => undefined)).toBe(0);
    // Graphics Low: one solid segment
    expect(forEachLineDash(0, 0, 200, 0, 1e9, 0, 30, 30, () => undefined)).toBe(1);
  });
});

describe('P8-01 ghost icon row', () => {
  it('shows at most 5 icons plus "+N"', () => {
    expect(iconSlots(3, 5)).toEqual({ shown: 3, extra: 0 });
    expect(iconSlots(5, 5)).toEqual({ shown: 5, extra: 0 });
    expect(iconSlots(8, 5)).toEqual({ shown: 5, extra: 3 });
    expect(iconRowWidth(0, 0, 30, 4, 0)).toBe(0);
    expect(iconRowWidth(3, 0, 30, 4, 20)).toBe(98);
    expect(iconRowWidth(5, 2, 30, 4, 20)).toBe(5 * 30 + 4 * 4 + 4 + 20);
  });

  const opts = { labelH: 0, artR: 40, rowW: 98, size: 30, margin: 6, area: AREA };
  it('PC: above the ghost (above the reject label when it shows)', () => {
    const c = iconRowCenter({ x: 600, y: 400 }, { ...opts, touch: false });
    expect(c.y).toBe(400 - 40 - 6 - 15);
    const l = iconRowCenter({ x: 600, y: 400 }, { ...opts, touch: false, labelH: 28 });
    expect(l.y).toBe(c.y - 28);
    // no room above: below
    expect(iconRowCenter({ x: 600, y: 50 }, { ...opts, touch: false }).y).toBe(50 + 40 + 6 + 15);
  });

  it('touch: below the ghost (the ✓ / ✕ pair goes above), above when no room below', () => {
    expect(iconRowCenter({ x: 600, y: 400 }, { ...opts, touch: true }).y).toBe(400 + 40 + 6 + 15);
    expect(iconRowCenter({ x: 600, y: 880 }, { ...opts, touch: true }).y).toBe(880 - 40 - 6 - 15);
    // ... and above the ✓ / ✕ pair when it is given
    expect(iconRowCenter({ x: 600, y: 880 }, { ...opts, touch: true, confirmClear: 100 }).y).toBe(
      880 - 100 - 6 - 15,
    );
    // PC ignores it
    expect(iconRowCenter({ x: 600, y: 400 }, { ...opts, touch: false, confirmClear: 100 }).y).toBe(
      400 - 40 - 6 - 15,
    );
  });

  it('keeps the whole row inside the play area', () => {
    const c = iconRowCenter({ x: 5, y: 400 }, { ...opts, touch: false });
    expect(c.x - 49).toBeGreaterThanOrEqual(0);
    const r = iconRowCenter({ x: 1279, y: 400 }, { ...opts, touch: false });
    expect(r.x + 49).toBeLessThanOrEqual(1280);
  });
});

describe('P8-01 link sources', () => {
  it('one link per on-map source; research / drops are icons only; reuses the buffer', () => {
    const out: MapSource[] = [];
    const chips = [
      chip({ sourceId: 4, sourceX: 100, sourceY: 200, stat: 'range' }),
      chip({ sourceId: 4, sourceX: 100, sourceY: 200, stat: 'rate' }),
      chip({ sourceId: -1, sourceKind: 'research', stat: 'damage', color: 0xffd54a }),
      chip({ sourceId: 9, sourceX: 300, sourceY: 50, color: 0x6fd0ff, sourceKind: 'hero' }),
      chip({ sourceId: 12, sourceKind: 'drop' }), // no position
    ];
    expect(collectMapSources(chips, out)).toBe(2);
    expect(out[0]).toEqual({ id: 4, x: 100, y: 200, color: 0x5effc2 });
    expect(out[1]).toEqual({ id: 9, x: 300, y: 50, color: 0x6fd0ff });
    const first = out[0];
    expect(collectMapSources([chips[3]!], out)).toBe(1);
    expect(out[0]).toBe(first); // same object, overwritten
    expect(out[0]!.id).toBe(9);
  });
});

describe('P8-01 preview cache', () => {
  const opts = { movePx: 4, settleMs: 120, refreshMs: 500 };
  function make(): { cache: PreviewCache; calls: [string, number, number][] } {
    const calls: [string, number, number][] = [];
    const cache = new PreviewCache((type, x, y) => {
      calls.push([type, x, y]);
      return {
        type,
        x,
        y,
        baseRange: 100,
        effectiveRange: 110,
        buffs: [],
        recipients: [],
      } as PlacementPreviewVM;
    }, opts);
    return { cache, calls };
  }

  it('re-queries on a > 4 px move, not on small jitter', () => {
    const { cache, calls } = make();
    cache.get('pulse-turret', 100, 100, 0, 0);
    cache.get('pulse-turret', 102, 101, 0, 16);
    cache.get('pulse-turret', 103, 102, 0, 32);
    expect(calls.length).toBe(1);
    cache.get('pulse-turret', 106, 100, 0, 48);
    expect(calls.length).toBe(2);
  });

  it('re-queries when the type or the tower set changes', () => {
    const { cache, calls } = make();
    cache.get('pulse-turret', 100, 100, 0, 0);
    cache.get('radar', 100, 100, 0, 16);
    cache.get('radar', 100, 100, 1, 32);
    expect(calls.map((c) => c[0])).toEqual(['pulse-turret', 'radar', 'radar']);
  });

  it('settles on the exact resting spot, and refreshes slowly while idle', () => {
    const { cache, calls } = make();
    cache.get('pulse-turret', 100, 100, 0, 0);
    cache.get('pulse-turret', 102, 100, 0, 16); // small move: cached
    cache.get('pulse-turret', 102, 100, 0, 100); // still settling
    expect(calls.length).toBe(1);
    cache.get('pulse-turret', 102, 100, 0, 140); // rested 124 ms off the queried spot
    expect(calls[1]).toEqual(['pulse-turret', 102, 100]);
    cache.get('pulse-turret', 102, 100, 0, 400);
    expect(calls.length).toBe(2);
    cache.get('pulse-turret', 102, 100, 0, 650); // refresh
    expect(calls.length).toBe(3);
    expect(cache.queries).toBe(3);
  });

  it('reset forgets the preview', () => {
    const { cache, calls } = make();
    cache.get('pulse-turret', 100, 100, 0, 0);
    cache.reset();
    cache.get('pulse-turret', 100, 100, 0, 10);
    expect(calls.length).toBe(2);
  });
});

describe('P8-01 highlight hook and helpers', () => {
  it('highlightSource sets / clears; research (-1) highlights nothing', () => {
    highlightSource(7);
    expect(highlightedSource()).toBe(7);
    highlightSource(-1);
    expect(highlightedSource()).toBeNull();
    highlightSource(3);
    highlightSource(null);
    expect(highlightedSource()).toBeNull();
  });

  it('pulse is steady with Reduce motion; keys differ for different inputs', () => {
    expect(pulse01(1.234, 7, true)).toBe(1);
    const k = pulse01(0.3, 7, false);
    expect(k).toBeGreaterThanOrEqual(0);
    expect(k).toBeLessThanOrEqual(1);
    expect(mixKey(mixKey(17, 100), 200)).not.toBe(mixKey(mixKey(17, 200), 100));
    expect(mixKey(17, 100)).toBe(mixKey(17, 100));
  });
});
