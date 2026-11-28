/**
 * REFERENCE EXAMPLE: `beam` (instant line pierce) and a KIND SWAP from `projectile` to `beam`
 * at T3 (Rail Conversion shape). Numbers are placeholders. Runtime: src/sim/behaviors/beam.ts.
 *
 * Patterns shown:
 * - `beam`: aim at the tower's target, then hit every unit the line touches (`length` px from the
 *   tower, `width` px wide), nearest first, up to `pierce` (pierce buffs apply). Immune units are
 *   skipped without using pierce. No travel time.
 * - B3 kind swap: `removeBehavior: ['main']` + `addBehavior` of a `beam` with the SAME id. The
 *   swap discards path B's earlier ops on `behaviors.main.…` (B2's projectile pierce), and the
 *   T4 `set`s then address the beam's own fields (`behaviors.main.pierce`).
 * - The other path keeps applying on top: A1's `mul` on `behaviors.main.interval` works on both
 *   kinds (both have `interval`); A2 addresses a projectile-only field, so it lists that path in
 *   `optional` (skipped in combinations where `main` is a beam).
 */
import { defineTower } from '../schemas';

export const exampleRailBeam = defineTower({
  id: 'rail-example',
  name: 'Rail Example',
  flavor: 'Shows the line beam and a projectile-to-beam swap.',
  category: 'attack',
  cost: 350,
  footprint: 22,
  visualKey: 'tower-rail-example',
  base: {
    range: 200,
    targets: 'both',
    behaviors: [
      {
        kind: 'projectile',
        id: 'main',
        interval: 1,
        projectile: {
          speed: 1200,
          damage: { amount: 2, type: 'kinetic' },
          pierce: 2,
          lifetime: 0.4,
          visualKey: 'proj-rail',
        },
      },
    ],
  },
  paths: [
    {
      name: 'Cycle',
      tiers: [
        {
          name: 'Fast Cycle',
          description: 'Increases fire rate.',
          cost: 150,
          patch: { mul: { 'behaviors.main.interval': 0.8 } },
        },
        {
          name: 'Heavy Slugs',
          description: 'Shots pierce one more unit.',
          cost: 300,
          patch: {
            add: { 'behaviors.main.projectile.pierce': 1 },
            optional: ['behaviors.main.projectile.pierce'],
          },
        },
        {
          name: 'Overclock',
          description: 'Greatly increases fire rate.',
          cost: 900,
          patch: { mul: { 'behaviors.main.interval': 0.6 } },
        },
        {
          name: 'Overdrive',
          description: 'Fires much faster.',
          cost: 2500,
          patch: { mul: { 'behaviors.main.interval': 0.6 } },
        },
      ],
    },
    {
      name: 'Rail',
      tiers: [
        {
          name: 'Long Barrel',
          description: 'Increases range.',
          cost: 100,
          patch: { add: { range: 40 } },
        },
        {
          name: 'AP Slugs',
          description: 'Shots pierce more units.',
          cost: 250,
          patch: { add: { 'behaviors.main.projectile.pierce': 2 } },
        },
        {
          name: 'Rail Conversion',
          description: 'Fires an instant piercing line.',
          cost: 1100,
          patch: {
            removeBehavior: ['main'],
            addBehavior: [
              {
                kind: 'beam',
                id: 'main',
                interval: 1,
                length: 600,
                width: 12,
                pierce: 8,
                damage: { amount: 2, type: 'kinetic', bypassImmunity: ['kinetic'] },
                visualKey: 'fx-rail-line',
              },
            ],
          },
        },
        {
          name: 'Hyperrail',
          description: 'The line pierces nearly everything and hits harder.',
          cost: 4000,
          patch: {
            set: { 'behaviors.main.pierce': 100, 'behaviors.main.damage.amount': 4 },
          },
        },
      ],
    },
  ],
});
