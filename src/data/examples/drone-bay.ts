/**
 * REFERENCE EXAMPLE: the Drone Bay on the `drone` behavior (src/sim/behaviors/drone.ts), 2 paths
 * × 4 tiers. Copy it for `src/data/towers/drone.ts`; numbers are placeholders.
 *
 * Patterns shown:
 * - base: ONE drone flying a `figure8` patrol around the tower (`patrolRadius`, `patrolPeriod`),
 *   shooting its own `projectile` at targets within `range` of the DRONE, preferring flying
 *   targets (`airPriority`). The tower's `range` is the hunt leash (A4) and is what the range
 *   circle shows; keep it larger than `patrolRadius`.
 * - A1 `set count`: more drones; they spread evenly around the path and launch from the tower.
 * - A2 `set projectile.homing`: darts steer to the unit they were fired at (and fly straight on
 *   once they have hit it, so spare pierce hits what is behind it).
 * - A3 `mul interval` + `set visualKey`: a faster gun and a new drone sprite (a string `set`).
 * - A4 `set patrol: 'hunt'`: the drones leave the patrol to chase the tower's target anywhere in
 *   the tower's range (`speed`, `turnRate` limit the chase), and return when it is gone.
 * - B1/B2: damage multipliers on the drone projectile (`vsBoss`, `vsFlying`) and a drone range
 *   `add`.
 * - B3: an optional `strafe` object created by `set`, plus an ability that sends the drones the
 *   `strafe` signal (`signalBehavior`): each drone hits a line ahead of it.
 * - B4: a point-targeted ability (`targeting: 'point'`) with a `strike` effect on a circle.
 *   The world executes `strike` effects with P2-01's ability runtime (src/sim/abilities.ts; the
 *   HUD enters pick-a-point mode). Behavior code that hits a line (the B3 `strafe` signal) uses
 *   `strikeLine` (src/sim/behaviors/strike.ts), which shares the beam / ability-line geometry.
 * - `allowPadZones`: the Drone Bay may be built on a map's pad-only zones.
 * Descriptions stay qualitative (no numbers in text).
 */
import { defineTower } from '../schemas';

export const exampleDroneBay = defineTower({
  id: 'drone-bay',
  name: 'Drone Bay',
  flavor: 'Launches a patrol drone that hunts anything with wings.',
  category: 'attack',
  cost: 850,
  footprint: 26,
  allowPadZones: true,
  visualKey: 'tower-drone',
  base: {
    range: 220,
    targets: 'both',
    behaviors: [
      {
        kind: 'drone',
        id: 'main',
        count: 1,
        patrol: 'figure8',
        patrolRadius: 90,
        patrolPeriod: 5,
        speed: 260,
        turnRate: 360,
        interval: 0.6,
        range: 150,
        airPriority: true,
        visualKey: 'drone-scout',
        projectile: {
          speed: 650,
          damage: { amount: 1, type: 'kinetic' },
          pierce: 2,
          lifetime: 0.5,
          visualKey: 'proj-drone-dart',
        },
      },
    ],
  },
  paths: [
    {
      name: 'Swarm',
      tiers: [
        {
          name: 'Twin Drones',
          description: 'Launches a second drone.',
          cost: 400,
          patch: { set: { 'behaviors.main.count': 2 } },
        },
        {
          name: 'Homing Darts',
          description: 'Darts seek their target and pierce one more unit.',
          cost: 500,
          patch: {
            set: { 'behaviors.main.projectile.homing': true },
            add: { 'behaviors.main.projectile.pierce': 1 },
          },
        },
        {
          name: 'Gunship',
          description: 'Heavier drones with much faster guns.',
          cost: 1800,
          xpRequired: 300,
          visualKey: 'tower-drone-a3',
          patch: {
            mul: { 'behaviors.main.interval': 0.5 },
            add: { 'behaviors.main.projectile.damage.amount': 1 },
            set: { 'behaviors.main.visualKey': 'drone-gunship' },
          },
        },
        {
          name: 'Spectre Swarm',
          description: 'A swarm of drones that chase targets anywhere in range.',
          cost: 6000,
          xpRequired: 900,
          visualKey: 'tower-drone-a4',
          patch: {
            set: { 'behaviors.main.count': 6, 'behaviors.main.patrol': 'hunt' },
            add: { 'behaviors.main.speed': 120 },
          },
        },
      ],
    },
    {
      name: 'Ordnance',
      tiers: [
        {
          name: 'Missile Pods',
          description: 'Darts deal much more damage to bosses.',
          cost: 450,
          patch: { set: { 'behaviors.main.projectile.damage.vsBoss': 3 } },
        },
        {
          name: 'Interceptor AI',
          description: 'Darts deal more damage to flying units; drones see further.',
          cost: 600,
          patch: {
            set: { 'behaviors.main.projectile.damage.vsFlying': 2 },
            add: { 'behaviors.main.range': 40 },
          },
        },
        {
          name: 'Strafing Run',
          description: 'Gains an ability: every drone strafes the ground ahead of it.',
          cost: 2200,
          xpRequired: 300,
          visualKey: 'tower-drone-b3',
          patch: {
            set: {
              'behaviors.main.strafe': {
                length: 260,
                halfWidth: 18,
                pierce: 40,
                damage: { amount: 3, type: 'kinetic' },
              },
            },
            addAbility: [
              {
                id: 'strafe',
                name: 'Strafing Run',
                description: 'Every drone strafes a line ahead of it.',
                cooldown: 30,
                iconKey: 'ability-strafing-run',
                effects: [{ effect: 'signalBehavior', behaviorId: 'main', signal: 'strafe' }],
              },
            ],
          },
        },
        {
          name: 'Orbital Carrier',
          description: 'Gains an ability: an orbital strike on a chosen point.',
          cost: 7000,
          xpRequired: 900,
          visualKey: 'tower-drone-b4',
          patch: {
            addAbility: [
              {
                id: 'orbital',
                name: 'Orbital Strike',
                description: 'Strikes everything around a chosen point.',
                cooldown: 50,
                targeting: 'point',
                iconKey: 'ability-orbital-strike',
                effects: [
                  {
                    effect: 'strike',
                    area: { area: 'point', radius: 90 },
                    damage: { amount: 40, type: 'blast', vsBoss: 2 },
                  },
                ],
              },
            ],
          },
        },
      ],
    },
  ],
});
