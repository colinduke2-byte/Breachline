/**
 * REFERENCE EXAMPLE: a map with one ground lane, the air lane, a blocked zone and a pad zone.
 * Real maps are JSON in `src/data/maps/` made with the map editor (Phase 2).
 */
import { defineMap } from '../schemas';

export const exampleMap = defineMap({
  id: 'example-outpost',
  name: 'Example Outpost',
  flavor: 'A test range nobody remembers building.',
  tier: 'beginner',
  size: { w: 1280, h: 900 },
  backgroundKey: 'bg-example',
  lanes: [
    {
      id: 'ground-0',
      kind: 'ground',
      halfWidth: 22,
      points: [
        [0, 450],
        [640, 450],
        [640, 200],
        [1280, 200],
      ],
    },
    {
      id: 'air',
      kind: 'air',
      points: [
        [0, 850],
        [1280, 100],
      ],
    },
  ],
  blocked: [
    [
      [900, 500],
      [1100, 500],
      [1100, 700],
      [900, 700],
    ],
  ],
  padZones: [
    [
      [100, 600],
      [250, 600],
      [250, 750],
      [100, 750],
    ],
  ],
});
