/**
 * REFERENCE EXAMPLE: a map with TWO ground lanes (Rimeholm Colony style) and the air lane.
 * Copy it for multi-lane maps; real maps are JSON in `src/data/maps/`.
 *
 * Patterns shown:
 * - lane ids `ground-0`, `ground-1` (kind `ground`, `halfWidth` > 0) and exactly one `air` lane;
 *   every lane runs spawn → Core. Lanes may share the Core (here both end at x = 1280, y = 450).
 * - `laneAlternation: 'group'`: with `lane: 'auto'`, each spawn GROUP picks one ground lane, and
 *   groups alternate: group g of round r uses ground lane (r - 1 + g) mod 2. The default,
 *   `'unit'`, alternates every single spawn instead (A, B, A, B, ...), and the lane that leads
 *   rotates per group, round and match seed (P4-04), so neither lane is always one spacing ahead.
 *   Rounds can still pin a group with `lane: 'ground-0'` / `'ground-1'`; flying groups always use
 *   the air lane.
 * - `roundPressure` (P4-04, optional): per-difficulty multiplier on every group's spawn count for
 *   THIS map only (max(1, round(count × p))). Use it to ease or harden a map without touching
 *   the shared rounds. Missing key = 1. Not set here (it would move the golden
 *   content hash); see `"roundPressure"` in src/data/maps/rimeholm-colony.json.
 * - Leaks report their lane (`unitLeaked.lane`, `x`/`y` = that lane's exit).
 */
import { defineMap } from '../schemas';

export const exampleTwinLaneMap = defineMap({
  id: 'example-twin-lanes',
  name: 'Example Twin Lanes',
  flavor: 'Two roads, one Core, no sleep.',
  tier: 'advanced',
  size: { w: 1280, h: 900 },
  backgroundKey: 'bg-example-twin',
  laneAlternation: 'group',
  lanes: [
    {
      id: 'ground-0',
      kind: 'ground',
      halfWidth: 22,
      points: [
        [0, 200],
        [700, 200],
        [1280, 450],
      ],
    },
    {
      id: 'ground-1',
      kind: 'ground',
      halfWidth: 22,
      points: [
        [0, 700],
        [700, 700],
        [1280, 450],
      ],
    },
    {
      id: 'air',
      kind: 'air',
      points: [
        [0, 450],
        [1280, 450],
      ],
    },
  ],
});
