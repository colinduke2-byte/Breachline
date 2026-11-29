/**
 * Gravity Well (P5-10, PLAN wave 5): a control tower on the P5-00 `pull` behavior. Pattern copied
 * from `../examples/gravity-well.ts`; numbers are first-pass (the balance runner owns the final
 * values). Descriptions are QUALITATIVE: numbers live only in the patches.
 *
 * - Base: ground only, no camo, no damage. Every `interval` s it drags up to `pierce` units back
 *   along their lane by `distance` px.
 * - Path A (Event Horizon): stronger pull, crush damage (energy), post-pull slow, and the
 *   Event Horizon ability (4 s hold, bosses pulled at `bossMul` and slowed).
 * - Path B (Lensing): range, air targeting, Graviton Lens (`vulnerable`: +1 damage from every
 *   source on pulled units) and Singularity (a second behavior: a periodic implosion that pops
 *   several layers on everything in a small radius).
 *
 * Guardrails (pinned in tests/sim/p5-10-gravity.test.ts):
 * - `regrabCooldown` (6 s) >= `interval` (4 s), and pull immunity is shared by every pull (also
 *   other Gravity Wells and the Event Horizon pulse), so a unit loses about `distance` px per
 *   6 s however many wells cover it.
 * - Tidal Lock's slow (3 s) is shorter than the regrab cooldown, so slow + pull never chain.
 * - Event Horizon holds non-boss units with `stun` for 4 s and has a 75 s cooldown; bosses get a
 *   slow instead (stun does not hold them). Its pulse only re-grabs units whose immunity expired.
 * - TODO(assets): `fx-gravity-pulse` / `fx-gravity-implosion` render keys exist in the manifest;
 *   TowerFx draws 'pull' fx with a generic ring until P5-50's follow-up reads them.
 * - TODO(audio): src/audio/soundMap.ts guesses `gravity:burst`; the pull behavior's fx kind is
 *   'pull' (P5-60 integration to confirm the key).
 * - Unlocks at player level 7 (with Laser Lance): tests/ui/p3-22-profile.test.ts requires every tower
 *   to be unlocked by level 7, so a later unlock needs that test raised first (P5-60).
 */
import { defineTower } from '../schemas';

export const gravityWell = defineTower({
  id: 'gravity-well',
  name: 'Gravity Well',
  flavor: 'It does not hit hard. It simply makes the road longer.',
  category: 'support',
  cost: 700,
  footprint: 24,
  unlockLevel: 7,
  visualKey: 'tower-gravity',
  targetingModes: [],
  base: {
    range: 130,
    targets: 'ground',
    behaviors: [
      {
        kind: 'pull',
        id: 'main',
        interval: 4,
        distance: 70,
        bossMul: 0.25,
        regrabCooldown: 6,
        pierce: 6,
        visualKey: 'fx-gravity-pulse',
      },
    ],
  },
  paths: [
    {
      name: 'Event Horizon',
      tiers: [
        {
          name: 'Dense Core',
          description: 'A stronger pull drags units much further back.',
          cost: 350,
          patch: { add: { 'behaviors.main.distance': 35 } },
        },
        {
          name: 'Crush Field',
          description: 'Pulled units are crushed by tidal energy.',
          cost: 600,
          patch: {
            set: { 'behaviors.main.damage': { amount: 1, type: 'energy' } },
            optional: ['behaviors.main.damage'],
          },
        },
        {
          name: 'Tidal Lock',
          description: 'Pulled units are slowed for a while afterwards.',
          cost: 1500,
          xpRequired: 100, // P5-56: support scale (PLAN §1.7)
          visualKey: 'tower-gravity-a3',
          patch: {
            append: {
              'behaviors.main.statuses': [
                { status: 'slow', factor: 0.5, duration: 3, stackKey: 'tidal-lock' },
              ],
            },
          },
        },
        {
          name: 'Event Horizon',
          description:
            'Gains an ability that holds every nearby unit in place. Bosses are only dragged a little and slowed.',
          cost: 5000,
          xpRequired: 600, // P5-56
          visualKey: 'tower-gravity-a4',
          patch: {
            addAbility: [
              {
                id: 'event-horizon',
                name: 'Event Horizon',
                description:
                  'Holds every unit in a large radius for 4 s. Bosses are pulled at a quarter strength and slowed.',
                cooldown: 75,
                iconKey: 'ability-event-horizon',
                effects: [
                  {
                    effect: 'applyStatus',
                    area: { area: 'self', radius: 260 },
                    status: {
                      status: 'stun',
                      duration: 4,
                      appliesTo: 'nonBoss',
                      stackKey: 'event-horizon',
                    },
                  },
                  {
                    effect: 'applyStatus',
                    area: { area: 'self', radius: 260 },
                    status: {
                      status: 'slow',
                      factor: 0.4,
                      duration: 4,
                      appliesTo: 'boss',
                      stackKey: 'event-horizon',
                    },
                  },
                  {
                    effect: 'addBehavior',
                    duration: 4,
                    behavior: {
                      kind: 'pull',
                      id: 'horizon-pull',
                      interval: 1.5,
                      range: 260,
                      distance: 40,
                      bossMul: 0.25,
                      regrabCooldown: 6,
                      visualKey: 'fx-gravity-pulse',
                    },
                  },
                ],
              },
            ],
          },
        },
      ],
    },
    {
      name: 'Lensing',
      tiers: [
        {
          name: 'Wide Field',
          description: 'Increases range.',
          cost: 300,
          patch: { add: { range: 35 } },
        },
        {
          name: 'Orbital Sweep',
          description: 'The field reaches flying units too.',
          cost: 550,
          patch: { set: { targets: 'both' } },
        },
        {
          name: 'Graviton Lens',
          description: 'Pulled units take extra damage from every source for a while.',
          cost: 1500,
          xpRequired: 100, // P5-56: support scale (PLAN §1.7)
          visualKey: 'tower-gravity-b3',
          patch: {
            append: {
              'behaviors.main.statuses': [
                {
                  status: 'vulnerable',
                  duration: 5,
                  bonusDamage: 1,
                  stackKey: 'graviton-lens',
                },
              ],
            },
          },
        },
        {
          name: 'Singularity',
          description: 'Periodically implodes, popping several layers on everything close by.',
          cost: 5500,
          xpRequired: 600, // P5-56
          visualKey: 'tower-gravity-b4',
          patch: {
            addBehavior: [
              {
                kind: 'burst',
                id: 'singularity',
                interval: 10,
                range: 95,
                damage: { amount: 5, type: 'energy', vsBoss: 0.4 },
                visualKey: 'fx-gravity-implosion',
              },
            ],
          },
        },
      ],
    },
  ],
});
