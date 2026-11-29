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
 * - P6-13 (paths v2): T5 for both paths (A5 Collapse Core + Black Hole ability, B5 Dying Star) and a third
 *   path C, Tidal Engine (a separate `tide` burst: slow, drain, Tsunami ability). 3 paths x 5 tiers.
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
        // P6-13
        {
          name: 'Collapse Core',
          description:
            'The well drags and crushes harder and cycles faster. Gains an ability: a black hole that drags everything nearby back along the road and crushes it.',
          cost: 22000,
          xpRequired: 1200,
          visualKey: 'tower-gravity-a5',
          patch: {
            add: { 'behaviors.main.distance': 25, 'behaviors.main.damage.amount': 2 },
            mul: { 'behaviors.main.interval': 0.75 },
            addAbility: [
              {
                id: 'black-hole',
                name: 'Black Hole',
                description:
                  'Opens a black hole that repeatedly drags every unit in a huge radius back along the road, crushing them. Bosses are dragged less.',
                cooldown: 90,
                iconKey: 'ability-black-hole',
                effects: [
                  {
                    effect: 'addBehavior',
                    duration: 6,
                    behavior: {
                      kind: 'pull',
                      id: 'black-hole-pull',
                      interval: 0.5,
                      range: 320,
                      distance: 28,
                      bossMul: 0.25,
                      regrabCooldown: 0.5,
                      damage: { amount: 4, type: 'energy' },
                      visualKey: 'fx-gravity-pulse',
                    },
                  },
                ],
              },
            ],
          },
        },
        // end P6-13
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
        // P6-13
        {
          name: 'Dying Star',
          description:
            'The implosion is far wider, far more frequent and devastating, and leaves survivors badly exposed.',
          cost: 24000,
          xpRequired: 1200,
          visualKey: 'tower-gravity-b5',
          patch: {
            mul: { 'behaviors.singularity.interval': 0.5 },
            add: {
              'behaviors.singularity.range': 55,
              'behaviors.singularity.damage.amount': 10,
              range: 40,
            },
            append: {
              'behaviors.singularity.statuses': [
                { status: 'vulnerable', bonusDamage: 2, duration: 6, stackKey: 'dying-star' },
              ],
            },
          },
        },
        // end P6-13
      ],
    },
    // P6-13: path C, Tidal Engine. A second behavior (`tide`, an instant field pulse) that slows
    // and drains everything in range. It never touches `main` (the pull), so paths A and B
    // combine freely with it. The tide's slow lasts 2.5 s+ and uses its own stackKey; it is
    // independent of the pull's regrab immunity (it does not move units).
    {
      name: 'Tidal Engine',
      tiers: [
        {
          name: 'Tidal Pulse',
          description: 'Adds a field pulse that slows every enemy in range.',
          cost: 350,
          patch: {
            addBehavior: [
              {
                kind: 'burst',
                id: 'tide',
                interval: 2.5,
                status: { status: 'slow', factor: 0.8, duration: 3, stackKey: 'tidal-current' },
                visualKey: 'fx-gravity-pulse',
              },
            ],
          },
        },
        {
          name: 'Undertow',
          description: 'The tide slows enemies much more.',
          cost: 650,
          patch: { mul: { 'behaviors.tide.status.factor': 0.8 } },
        },
        {
          name: 'Riptide',
          description: 'The tide also drains enemies over time.',
          cost: 1600,
          xpRequired: 100,
          visualKey: 'tower-gravity-c3',
          patch: {
            append: {
              'behaviors.tide.statuses': [
                {
                  status: 'burn',
                  duration: 3,
                  tickInterval: 0.5,
                  damage: { amount: 1, type: 'energy' },
                  stackKey: 'tidal-drain',
                },
              ],
            },
          },
        },
        {
          name: 'Maelstrom Current',
          description: 'The tide strikes harder, pulses faster and reaches further.',
          cost: 4500,
          xpRequired: 600,
          visualKey: 'tower-gravity-c4',
          patch: {
            set: { 'behaviors.tide.damage': { amount: 1, type: 'energy' } },
            mul: { 'behaviors.tide.interval': 0.6 },
            add: { range: 30 },
          },
        },
        {
          name: 'Tsunami Engine',
          description:
            'The tide hits much harder. Gains an ability: a tsunami that slows and drains every enemy on the map.',
          cost: 20000,
          xpRequired: 1200,
          visualKey: 'tower-gravity-c5',
          patch: {
            add: { 'behaviors.tide.damage.amount': 2 },
            mul: { 'behaviors.tide.interval': 0.7 },
            addAbility: [
              {
                id: 'tsunami',
                name: 'Tsunami',
                description:
                  'A wave of tidal force slows and drains every enemy on the map for a while.',
                cooldown: 60,
                iconKey: 'ability-tsunami',
                effects: [
                  {
                    effect: 'applyStatus',
                    area: { area: 'screen' },
                    status: { status: 'slow', factor: 0.4, duration: 6, stackKey: 'tsunami' },
                  },
                  {
                    effect: 'applyStatus',
                    area: { area: 'screen' },
                    status: {
                      status: 'burn',
                      duration: 6,
                      tickInterval: 0.5,
                      damage: { amount: 4, type: 'energy' },
                      stackKey: 'tsunami',
                    },
                  },
                ],
              },
            ],
          },
        },
      ],
    },
    // end P6-13
  ],
});
