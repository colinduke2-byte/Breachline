/**
 * REFERENCE EXAMPLE (P5-00): the `pull` behavior (Gravity Well shape). Copy it for the `gravity`
 * tower (P5-10). Numbers are placeholders. Runtime: src/sim/behaviors/pull.ts; schema:
 * `PullBehaviorSchema`. Tests: tests/sim/p5-00-towers.test.ts.
 *
 * Patterns shown:
 * - `targetingModes: []`: the well doesn't aim; every pulse grabs what is in range, store order.
 * - `targets: 'ground'`: flyers are never pulled (use 'both' for a T4 that also drags air).
 * - `distance` px back along the lane per grab, `bossMul` on boss layers (0.25 = a quarter),
 *   `regrabCooldown`: a grabbed unit is immune to EVERY pull for that long (round time), so two
 *   wells can't chain-hold a unit. Keep `regrabCooldown` >= `interval` or one well re-grabs the
 *   same unit every pulse.
 * - `pierce`: most units grabbed per pulse (immune units are skipped and don't use it up).
 * - A2 `set`s an optional crush `damage` (`optional: [...]` because the base has none);
 *   A3 `append`s a slow to `statuses` (applied to every grabbed unit).
 * - B path: `add` range, `mul` interval (faster pulses), `set` bossMul.
 */
import { defineTower } from '../schemas';

export const exampleGravityWell = defineTower({
  id: 'gravity-example',
  name: 'Gravity Example',
  flavor: 'Drags units back along the track.',
  category: 'support',
  cost: 500,
  footprint: 24,
  visualKey: 'tower-gravity-example',
  targetingModes: [],
  base: {
    range: 120,
    targets: 'ground',
    behaviors: [
      {
        kind: 'pull',
        id: 'main',
        interval: 3,
        distance: 60,
        bossMul: 0.25,
        regrabCooldown: 4,
        pierce: 6,
        visualKey: 'fx-gravity-pulse',
      },
    ],
  },
  paths: [
    {
      name: 'Singularity',
      tiers: [
        {
          name: 'Deeper Well',
          description: 'Pulls units further back.',
          cost: 250,
          patch: { add: { 'behaviors.main.distance': 30 } },
        },
        {
          name: 'Crush',
          description: 'Pulled units take damage.',
          cost: 400,
          patch: {
            set: { 'behaviors.main.damage': { amount: 1, type: 'blast' } },
            optional: ['behaviors.main.damage'],
          },
        },
        {
          name: 'Drag Field',
          description: 'Pulled units are slowed.',
          cost: 900,
          patch: {
            append: {
              'behaviors.main.statuses': [{ status: 'slow', factor: 0.6, duration: 2 }],
            },
          },
        },
        {
          name: 'Event Horizon',
          description: 'Grabs twice as many units, flyers too.',
          cost: 3500,
          patch: { mul: { 'behaviors.main.pierce': 2 }, set: { targets: 'both' } },
        },
      ],
    },
    {
      name: 'Field Coils',
      tiers: [
        {
          name: 'Wide Well',
          description: 'Increases range.',
          cost: 200,
          patch: { add: { range: 30 } },
        },
        {
          name: 'Fast Pulse',
          description: 'Pulses more often.',
          cost: 350,
          patch: { mul: { 'behaviors.main.interval': 0.75 } },
        },
        {
          name: 'Titan Grip',
          description: 'Bosses are pulled half as far as other units.',
          cost: 1200,
          patch: { set: { 'behaviors.main.bossMul': 0.5 } },
        },
        {
          name: 'Collapse',
          description: 'Much longer pulls.',
          cost: 4000,
          patch: { mul: { 'behaviors.main.distance': 2 } },
        },
      ],
    },
  ],
});
