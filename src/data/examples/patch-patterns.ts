/**
 * REFERENCE EXAMPLE: upgrade patch patterns beyond the basics in `./pulse-turret.ts`.
 * Copy the pattern you need; numbers are placeholders.
 *
 * Patterns shown:
 * - A2 `append`: add an on-hit status to an existing array (order-independent across paths;
 *   B2 appends a second status and both apply at [2,2]). Never restate the base behavior.
 * - B1 `set` CREATING an optional field the base lacks (`behaviors.main.range`).
 * - A3 `set` creating a whole optional OBJECT (`projectile.splash`).
 * - B2 `optional`: its splash-radius bonus only applies where A3 created splash ([3,2], [4,2]);
 *   elsewhere it is skipped instead of failing validation. Typos still fail: an `optional` entry
 *   must be used by its patch and must apply in at least one combination.
 * - A4 `addBehavior`: a second attack behavior with its own id. Only ONE path may add/remove a
 *   given behavior id; to change the other path's behavior, use set/add/mul/append.
 */
import { defineTower } from '../schemas';

export const examplePatchPatterns = defineTower({
  id: 'pattern-turret',
  name: 'Pattern Turret',
  flavor: 'Exists to show builders how patches compose.',
  category: 'attack',
  cost: 300,
  footprint: 22,
  visualKey: 'tower-pattern',
  base: {
    range: 150,
    targets: 'ground',
    behaviors: [
      {
        kind: 'projectile',
        id: 'main',
        interval: 1,
        projectile: {
          speed: 600,
          damage: { amount: 1, type: 'cryo' },
          pierce: 2,
          lifetime: 0.5,
          visualKey: 'proj-pattern',
        },
      },
    ],
  },
  paths: [
    {
      name: 'Frost',
      tiers: [
        {
          name: 'Cold Rounds',
          description: 'Shots hit harder.',
          cost: 100,
          patch: { add: { 'behaviors.main.projectile.damage.amount': 1 } },
        },
        {
          name: 'Chill',
          description: 'Hits slow units.',
          cost: 200,
          patch: {
            append: {
              'behaviors.main.projectile.onHit': [{ status: 'slow', factor: 0.7, duration: 1 }],
            },
          },
        },
        {
          name: 'Frost Burst',
          description: 'Shots burst on impact.',
          cost: 800,
          patch: {
            set: { 'behaviors.main.projectile.splash': { radius: 40, pierce: 6 } },
          },
        },
        {
          name: 'Flak Array',
          description: 'Adds a fast secondary gun.',
          cost: 2500,
          patch: {
            addBehavior: [
              {
                kind: 'projectile',
                id: 'flak',
                interval: 0.3,
                projectile: {
                  speed: 900,
                  damage: { amount: 1, type: 'kinetic' },
                  pierce: 1,
                  lifetime: 0.3,
                  visualKey: 'proj-flak',
                },
              },
            ],
          },
        },
      ],
    },
    {
      name: 'Optics',
      tiers: [
        {
          name: 'Long Sight',
          description: 'The main gun outranges the tower.',
          cost: 100,
          patch: { set: { 'behaviors.main.range': 220 } },
        },
        {
          name: 'Brittle',
          description: 'Hit units take extra damage; bigger bursts.',
          cost: 250,
          patch: {
            append: {
              'behaviors.main.projectile.onHit': [
                { status: 'vulnerable', bonusDamage: 1, duration: 2, stackKey: 'brittle' },
              ],
            },
            add: { 'behaviors.main.projectile.splash.radius': 10 },
            optional: ['behaviors.main.projectile.splash.radius'],
          },
        },
        {
          name: 'Spotter',
          description: 'Sees camo.',
          cost: 600,
          patch: { set: { camoDetection: true } },
        },
        {
          name: 'Overwatch Optics',
          description: 'Much longer range.',
          cost: 2000,
          patch: { mul: { range: 1.5, 'behaviors.main.range': 1.5 } },
        },
      ],
    },
  ],
});
