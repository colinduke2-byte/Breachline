/**
 * REFERENCE EXAMPLE: statuses carried by ordinary attacks (`onHit` on a projectile; chain, beam
 * and rampBeam have the same `onHit` list). The full runtime rules are in the src/sim/status.ts
 * header. Numbers are placeholders.
 *
 * Patterns shown:
 * - A1 burn (Incendiary): `damage` every `tickInterval` s for `duration` s, credited to this
 *   tower (pops + cash), with the tower's damage buffs as they were when the burn was applied.
 *   A burn whose damage type the unit is immune to is not applied.
 * - A2 a second burn with its OWN `stackKey`: different keys stack (two burns tick side by side).
 *   Same key: the higher damage-per-second burn replaces, otherwise the time is refreshed.
 * - B1 slow (`factor` 0.6 = 60% speed). Several slows with different keys multiply.
 * - B2 stun on bosses only (`appliesTo: 'boss'`; Stun Charge). Stun stops bosses too.
 * - B3 vulnerable (+`bonusDamage` from all sources while it lasts).
 * Statuses stay on the unit id when a layer pops (the first child keeps them). G2a F2: extra
 * children INHERIT freeze / stun / slow / vulnerable with the time left (re-checked per child:
 * appliesTo, boss freeze, cryo immunity), never burn; and every attack applies its post-hit
 * statuses to the children its hit spawned. All status timers pause in the build phase.
 */
import { defineTower } from '../schemas';

export const exampleStatusPatterns = defineTower({
  id: 'status-example',
  name: 'Status Example',
  flavor: 'Shows statuses on hit.',
  category: 'attack',
  cost: 400,
  footprint: 22,
  visualKey: 'tower-status-example',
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
          damage: { amount: 1, type: 'blast' },
          pierce: 1,
          lifetime: 0.6,
          visualKey: 'proj-status-example',
        },
      },
    ],
  },
  paths: [
    {
      name: 'Fire',
      tiers: [
        {
          name: 'Incendiary',
          description: 'Hit units burn for a while.',
          cost: 250,
          patch: {
            append: {
              'behaviors.main.projectile.onHit': [
                {
                  status: 'burn',
                  duration: 3,
                  tickInterval: 1,
                  damage: { amount: 1, type: 'blast' },
                },
              ],
            },
          },
        },
        {
          name: 'Napalm',
          description: 'Adds a second, stacking burn.',
          cost: 500,
          patch: {
            append: {
              'behaviors.main.projectile.onHit': [
                {
                  status: 'burn',
                  stackKey: 'napalm',
                  duration: 2,
                  tickInterval: 0.5,
                  damage: { amount: 1, type: 'energy' },
                },
              ],
            },
          },
        },
        { name: 'A3', description: 'Placeholder.', cost: 100, patch: {} },
        { name: 'A4', description: 'Placeholder.', cost: 100, patch: {} },
      ],
    },
    {
      name: 'Control',
      tiers: [
        {
          name: 'Glue Shells',
          description: 'Hit units are slowed.',
          cost: 200,
          patch: {
            append: {
              'behaviors.main.projectile.onHit': [{ status: 'slow', factor: 0.6, duration: 2 }],
            },
          },
        },
        {
          name: 'Stun Charge',
          description: 'Briefly stuns bosses.',
          cost: 400,
          patch: {
            append: {
              'behaviors.main.projectile.onHit': [
                { status: 'stun', duration: 0.5, appliesTo: 'boss' },
              ],
            },
          },
        },
        {
          name: 'Marking Rounds',
          description: 'Hit units take extra damage from everything.',
          cost: 900,
          patch: {
            append: {
              'behaviors.main.projectile.onHit': [
                { status: 'vulnerable', duration: 3, bonusDamage: 1 },
              ],
            },
          },
        },
        { name: 'B4', description: 'Placeholder.', cost: 100, patch: {} },
      ],
    },
  ],
});
