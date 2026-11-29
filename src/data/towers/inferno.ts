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
 * - P6-13 (paths v2): T5 for both paths (A5 Sunforge Heart: permanent flame halo, B5 Starbeam Cannon) and a third
 *   path C, Napalm Spray (a separate `napalm` lobbed-canister behavior with long burns; C5 ember ring). 3 x 5 tiers.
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
        // P6-13
        {
          name: 'Sunforge Heart',
          description:
            'An ever-burning ring of fire surrounds the projector, and every burn is hotter. Reaches further too.',
          cost: 12000,
          xpRequired: 1350,
          visualKey: 'tower-inferno-a5',
          patch: {
            addBehavior: [
              {
                kind: 'cone',
                id: 'halo',
                interval: 0.4,
                angle: 360,
                length: 100,
                pierce: 40,
                damage: { amount: 1, type: 'energy' },
                status: {
                  status: 'burn',
                  duration: 3,
                  tickInterval: 0.4,
                  damage: { amount: 3, type: 'energy' },
                  stackKey: 'sunforge',
                },
                visualKey: 'fx-inferno-ring',
              },
            ],
            add: {
              'behaviors.main.status.damage.amount': 2,
              'behaviors.main.length': 30,
              range: 30,
            },
          },
        },
        // end P6-13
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
        // P6-13
        {
          name: 'Starbeam Cannon',
          description:
            'A blinding, terrifying jet that reaches very far, melts anything it touches and obliterates bosses.',
          cost: 13000,
          xpRequired: 1350,
          visualKey: 'tower-inferno-b5',
          patch: {
            add: { range: 80, 'behaviors.main.length': 90, 'behaviors.main.damage.amount': 3 },
            mul: { 'behaviors.main.status.damage.amount': 1.5, 'behaviors.main.interval': 0.7 },
            set: {
              'behaviors.main.damage.vsBoss': 6,
              'behaviors.main.status.damage.vsBoss': 6,
              'behaviors.main.pierce': 30,
            },
          },
        },
        // end P6-13
      ],
    },
    // P6-13: path C, Napalm Spray. A second behavior (`napalm`, lobbed canisters) with long-lasting
    // sticky burns and splash: lingering fire at range. There is no ground-zone primitive, so
    // "lingering" is the long burn duration (and the C5 ember ring). Only touches `napalm`.
    {
      name: 'Napalm Spray',
      tiers: [
        {
          name: 'Napalm Canister',
          description: 'Lobs canisters of sticky fire that splash and burn for a long time.',
          cost: 300,
          patch: {
            addBehavior: [
              {
                kind: 'projectile',
                id: 'napalm',
                interval: 2.5,
                range: 160,
                projectile: {
                  speed: 420,
                  damage: { amount: 1, type: 'energy' },
                  pierce: 1,
                  lifetime: 0.6,
                  radius: 8,
                  splash: {
                    radius: 36,
                    pierce: 6,
                    onHit: [
                      {
                        status: 'burn',
                        duration: 5,
                        tickInterval: 0.5,
                        damage: { amount: 1, type: 'energy' },
                        stackKey: 'napalm',
                      },
                    ],
                  },
                  onHit: [
                    {
                      status: 'burn',
                      duration: 5,
                      tickInterval: 0.5,
                      damage: { amount: 1, type: 'energy' },
                      stackKey: 'napalm',
                    },
                  ],
                  visualKey: 'proj-missile',
                },
              },
            ],
          },
        },
        {
          name: 'Sticky Mix',
          description: 'Canisters splash wider and are lobbed more often.',
          cost: 600,
          patch: {
            add: {
              'behaviors.napalm.projectile.splash.radius': 20,
              'behaviors.napalm.projectile.splash.pierce': 6,
            },
            mul: { 'behaviors.napalm.interval': 0.8 },
          },
        },
        {
          name: 'Firebomb Rack',
          description: 'Lobs a spread of three canisters at once.',
          cost: 1600,
          xpRequired: 250,
          visualKey: 'tower-inferno-c3',
          patch: { set: { 'behaviors.napalm.count': 3, 'behaviors.napalm.spreadDeg': 30 } },
        },
        {
          name: 'Slow-Burn Resin',
          description: 'Canisters hit harder and coat enemies in resin that slows them.',
          cost: 4600,
          xpRequired: 900,
          visualKey: 'tower-inferno-c4',
          patch: {
            add: { 'behaviors.napalm.projectile.damage.amount': 2 },
            append: {
              'behaviors.napalm.projectile.splash.onHit': [
                { status: 'slow', factor: 0.6, duration: 3, stackKey: 'resin' },
              ],
              'behaviors.napalm.projectile.onHit': [
                { status: 'slow', factor: 0.6, duration: 3, stackKey: 'resin' },
              ],
            },
          },
        },
        {
          name: 'Hellfield',
          description:
            'Each canister bursts into a ring of burning embers, blanketing the lane in fire.',
          cost: 11500,
          xpRequired: 1350,
          visualKey: 'tower-inferno-c5',
          patch: {
            set: {
              'behaviors.napalm.projectile.onImpact': {
                count: 8,
                spreadDeg: 360,
                projectile: {
                  speed: 220,
                  damage: { amount: 2, type: 'energy' },
                  pierce: 4,
                  lifetime: 0.8,
                  radius: 10,
                  onHit: [
                    {
                      status: 'burn',
                      duration: 6,
                      tickInterval: 0.5,
                      damage: { amount: 3, type: 'energy' },
                      stackKey: 'napalm-ember',
                    },
                  ],
                  visualKey: 'proj-missile',
                },
              },
            },
            mul: { 'behaviors.napalm.interval': 0.6 },
          },
        },
      ],
    },
    // end P6-13
  ],
});
