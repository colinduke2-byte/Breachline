/**
 * Inferno Projector (Wave 5, P5-12): a short-range cone of plasma flame that melts swarms through
 * high pierce and a burn DoT. Ground only, no camo detection, weak against bosses (the instant hit
 * is tiny, the burn is the damage). 2 paths x 4 tiers. Pattern copied from
 * `../examples/inferno-cone.ts` (runtime: src/sim/behaviors/cone.ts).
 *
 * - Descriptions are QUALITATIVE: numbers live only in the patches (the UI derives deltas).
 * - Path A (Pyre): burn damage, reach, White Flame (burning units lose Cryo/blast immunity, so
 *   every other tower can hit them), then the Phoenix Furnace ability (8 s, 360 degree ring).
 * - Path B (Torch): arc width, Slag (burning units take +1 damage), Thermite (burn x2, which is
 *   what lets it chew through Plated and shields), then the Meltdown Lance (a long narrow jet,
 *   x3 against bosses).
 * - Decisions: no unit is energy-immune, so "burn ignores the Cryo unit's immunity" is a
 *   `vulnerable` with `removeImmunity` (stronger than a bypass: it opens the unit to the whole
 *   team). Thermite has no per-target multiplier primitive (docs/requests.md), so it doubles the
 *   burn against everything. The B4 jet uses add/mul so Long Nozzle (A2) still stacks on 2/4.
 * - Unlocks at player level 8 via `unlockLevel`. Numbers are first-pass; the balance runner owns
 *   the final values (guardrail: solo Inferno must not clear Medium r30,
 *   tests/sim/p5-12-inferno.test.ts).
 */
import { defineTower } from '../schemas';

export const infernoProjector = defineTower({
  id: 'inferno',
  name: 'Inferno Projector',
  flavor: 'A funnel of liquid sunlight. Stand close and nothing in the lane stays standing.',
  category: 'attack',
  cost: 550,
  footprint: 24,
  unlockLevel: 8,
  visualKey: 'tower-inferno',
  base: {
    range: 100,
    targets: 'ground',
    behaviors: [
      {
        kind: 'cone',
        id: 'main',
        interval: 0.5,
        angle: 45,
        length: 110,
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
      name: 'Pyre',
      tiers: [
        {
          name: 'Hotter Mix',
          description: 'Burns deal more damage.',
          cost: 350,
          patch: { add: { 'behaviors.main.status.damage.amount': 1 } },
        },
        {
          name: 'Long Nozzle',
          description: 'The cone reaches further.',
          cost: 600,
          patch: { add: { range: 25, 'behaviors.main.length': 30 } },
        },
        {
          name: 'White Flame',
          description: 'Burning units lose their Cryo and blast immunity, to every tower.',
          cost: 1800,
          xpRequired: 250, // P5-56: damage scale (PLAN §1.7)
          visualKey: 'tower-inferno-a3',
          patch: {
            append: {
              'behaviors.main.statuses': [
                {
                  status: 'vulnerable',
                  bonusDamage: 0,
                  removeImmunity: ['cryo', 'blast'],
                  duration: 2,
                  stackKey: 'white-flame',
                },
              ],
            },
          },
        },
        {
          name: 'Phoenix Furnace',
          description:
            'Gains an ability: an 8 second firestorm, a full ring of fire with a huge burn.',
          cost: 4800,
          xpRequired: 900, // P5-56
          visualKey: 'tower-inferno-a4',
          patch: {
            addAbility: [
              {
                id: 'phoenix-furnace',
                name: 'Phoenix Furnace',
                description: 'Erupts in a ring of fire for 8 seconds, searing everything nearby.',
                cooldown: 70,
                iconKey: 'ability-phoenix-furnace',
                effects: [
                  {
                    effect: 'addBehavior',
                    duration: 8,
                    behavior: {
                      kind: 'cone',
                      id: 'firestorm',
                      interval: 0.25,
                      angle: 360,
                      length: 170,
                      pierce: 60,
                      damage: { amount: 2, type: 'energy' },
                      status: {
                        status: 'burn',
                        duration: 4,
                        tickInterval: 0.25,
                        damage: { amount: 4, type: 'energy' },
                      },
                      visualKey: 'fx-inferno-ring',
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
      name: 'Torch',
      tiers: [
        {
          name: 'Wide Spray',
          description: 'A wider arc of fire.',
          cost: 280,
          patch: { add: { 'behaviors.main.angle': 25 } },
        },
        {
          name: 'Slag',
          description: 'Burning units take extra damage from every hit.',
          cost: 700,
          patch: {
            append: {
              'behaviors.main.statuses': [
                { status: 'vulnerable', bonusDamage: 1, duration: 2, stackKey: 'slag' },
              ],
            },
          },
        },
        {
          name: 'Thermite',
          description: 'Burns hit far harder, melting Plated units and shields.',
          cost: 1700,
          xpRequired: 250, // P5-56: damage scale (PLAN §1.7)
          visualKey: 'tower-inferno-b3',
          patch: { mul: { 'behaviors.main.status.damage.amount': 2 } },
        },
        {
          name: 'Meltdown Lance',
          description: 'The cone narrows into a long focused jet that devastates bosses.',
          cost: 5200,
          xpRequired: 900, // P5-56
          visualKey: 'tower-inferno-b4',
          patch: {
            mul: { 'behaviors.main.angle': 0.25 },
            add: { range: 110, 'behaviors.main.length': 120 },
            set: {
              'behaviors.main.damage.vsBoss': 3,
              'behaviors.main.status.damage.vsBoss': 3,
            },
          },
        },
      ],
    },
  ],
});
