/**
 * REFERENCE EXAMPLE (P5-00): the `cone` behavior and the `cone` ability area (Inferno Projector
 * shape). Copy it for the `inferno` tower (P5-12). Numbers are placeholders. Runtime:
 * src/sim/behaviors/cone.ts; schema: `ConeBehaviorSchema`, `AreaSelectorSchema` 'cone'. Tests:
 * tests/sim/p5-00-towers.test.ts.
 *
 * Patterns shown:
 * - `cone` aims at the tower's target (targeting modes apply) and hits every unit in an arc of
 *   `angle` degrees and `length` px, nearest first, at most `pierce`. Keep the tower `range` <=
 *   `length` so the target is always inside the flame.
 * - Damage over time is a MAIN `status` burn (addressable: `behaviors.main.status.damage.amount`,
 *   `.duration`); the instant `damage` is small. Burn on a shielded unit hits the shield first.
 * - A2 widens the arc (`add` angle), A3 adds a `vulnerable` with `append`.
 * - A4 ability: `strike` on `area: { area: 'cone', angle, length }`, aimed along the tower's
 *   current aim (or at a point with `targeting: 'point'`).
 * - B path: `mul` interval, `set` the burn's `bypassImmunity` style fields, range.
 */
import { defineTower } from '../schemas';

export const exampleInfernoCone = defineTower({
  id: 'inferno-example',
  name: 'Inferno Example',
  flavor: 'Sprays a short-range arc of fire.',
  category: 'attack',
  cost: 550,
  footprint: 24,
  visualKey: 'tower-inferno-example',
  base: {
    range: 110,
    targets: 'ground',
    behaviors: [
      {
        kind: 'cone',
        id: 'main',
        interval: 0.5,
        angle: 50,
        length: 120,
        pierce: 8,
        damage: { amount: 1, type: 'energy' },
        status: {
          status: 'burn',
          duration: 2,
          tickInterval: 0.5,
          damage: { amount: 1, type: 'energy' },
        },
        visualKey: 'fx-inferno-cone',
      },
    ],
  },
  paths: [
    {
      name: 'Firestorm',
      tiers: [
        {
          name: 'Hotter Fuel',
          description: 'Burns deal more damage.',
          cost: 300,
          patch: { add: { 'behaviors.main.status.damage.amount': 1 } },
        },
        {
          name: 'Wide Nozzle',
          description: 'A wider arc of fire.',
          cost: 450,
          patch: { add: { 'behaviors.main.angle': 30 } },
        },
        {
          name: 'Melt Armor',
          description: 'Burned units take extra damage from everything.',
          cost: 1100,
          patch: {
            append: {
              'behaviors.main.statuses': [
                { status: 'vulnerable', bonusDamage: 1, duration: 2, stackKey: 'melt' },
              ],
            },
          },
        },
        {
          name: 'Firewall',
          description: 'Gains an ability that blasts a huge arc of fire.',
          cost: 3800,
          patch: {
            addAbility: [
              {
                id: 'firewall',
                name: 'Firewall',
                description: 'Blasts everything in a wide arc ahead of the tower.',
                cooldown: 40,
                iconKey: 'ability-firewall',
                effects: [
                  {
                    effect: 'strike',
                    area: { area: 'cone', angle: 120, length: 300 },
                    damage: { amount: 20, type: 'energy' },
                  },
                ],
              },
            ],
          },
        },
      ],
    },
    {
      name: 'Pressure',
      tiers: [
        {
          name: 'Longer Hose',
          description: 'Increases range and reach.',
          cost: 200,
          patch: { add: { range: 20, 'behaviors.main.length': 20 } },
        },
        {
          name: 'Pump',
          description: 'Fires faster.',
          cost: 400,
          patch: { mul: { 'behaviors.main.interval': 0.7 } },
        },
        {
          name: 'Long Burn',
          description: 'Burns last longer.',
          cost: 1000,
          patch: { mul: { 'behaviors.main.status.duration': 2 } },
        },
        {
          name: 'Plasma Jet',
          description: 'Hits many more units.',
          cost: 4200,
          patch: { mul: { 'behaviors.main.pierce': 3 } },
        },
      ],
    },
  ],
});
