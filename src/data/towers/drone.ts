/**
 * Drone Bay (PLAN §1.4): the anti-air tower, 2 paths x 4 tiers, on the `drone` behavior.
 * Pattern copied from `../examples/drone-bay.ts`; numbers are first-pass (the balance runner owns
 * the final values). Descriptions are QUALITATIVE: numbers live only in the patches.
 *
 * - Path A (Swarm): more drones, homing darts, Gunship, Spectre Swarm (hunt patrol).
 * - Path B (Ordnance): x3 vs bosses, x2 vs flying, Strafing Run (signalBehavior ability), Orbital
 *   Carrier (point-targeted `strike` ability).
 * - TODO(P2-01 ability runtime): the Orbital Strike ability validates and builds, but the world
 *   answers `notImplemented` to `useAbility` until the `strike` effect runtime lands
 *   (see docs/requests.md).
 * - Unlocks at player level 5 (PLAN §1.7) via `unlockLevel`.
 */
import { defineTower } from '../schemas';

export const droneBay = defineTower({
  id: 'drone-bay',
  name: 'Drone Bay',
  flavor: 'Launches a patrol drone that hunts anything with wings. Nothing flies unseen.',
  category: 'attack',
  cost: 850,
  footprint: 26,
  unlockLevel: 5,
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
        visualKey: 'tower-drone-craft',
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
