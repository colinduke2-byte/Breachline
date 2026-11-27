/**
 * REFERENCE EXAMPLE: a round set. Unit i of a group spawns at `delay + i × spacing` seconds.
 * `lane: 'auto'` (default) round-robins ground lanes; flying units always use the air lane.
 */
import { defineRoundSet } from '../schemas';

export const exampleRoundSet = defineRoundSet({
  id: 'standard',
  rounds: [
    { round: 1, groups: [{ unit: 'spark', count: 12, spacing: 0.8 }] },
    {
      round: 2,
      groups: [
        { unit: 'spark', count: 10, spacing: 0.6 },
        { unit: 'drone', count: 4, spacing: 1, delay: 4 },
      ],
    },
    {
      round: 3,
      groups: [
        { unit: 'striker', count: 3, spacing: 1.5, lane: 'ground-0' },
        { unit: 'drone', count: 4, spacing: 1, delay: 2, modifiers: ['flying'] },
      ],
    },
  ],
});
