/**
 * Drone Bay (PLAN §1.4): the anti-air tower, 2 paths x 4 tiers, on the `drone` behavior.
 * Pattern copied from `../examples/drone-bay.ts`; numbers are first-pass (the balance runner owns
 * the final values). Descriptions are QUALITATIVE: numbers live only in the patches.
 *
 * - Path A (Swarm): more drones, homing darts, Gunship, Spectre Swarm (hunt patrol).
 * - Path B (Ordnance): x3 vs bosses, x2 vs flying, Strafing Run (signalBehavior ability), Orbital
 *   Carrier (point-targeted `strike` ability).
 * - Unlocks at player level 5 (PLAN §1.7) via `unlockLevel`.
 */
import { defineTower } from '../schemas';

export const droneBay = defineTower({
  id: 'drone-bay',
  name: 'Drone Bay',
  flavor: 'Launches a patrol drone that hunts anything with wings. Nothing flies unseen.',
  category: 'attack',
  cost: 700,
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
        patrolRadius: 130,
        patrolPeriod: 5,
        speed: 300,
        turnRate: 360,
        interval: 0.55,
        range: 170,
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
          cost: 350,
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
          xpRequired: 100, // P5-56: support scale (PLAN §1.7)
          visualKey: 'tower-drone-a3',
          patch: {
            set: { 'behaviors.main.visualKey': 'tower-drone-gunship' },
            mul: { 'behaviors.main.interval': 0.85 },
            add: { 'behaviors.main.projectile.damage.amount': 1 },
          },
        },
        {
          name: 'Spectre Swarm',
          description: 'A swarm of drones that chase targets anywhere in range.',
          cost: 8000,
          xpRequired: 600, // P5-56
          visualKey: 'tower-drone-a4',
          patch: {
            set: { 'behaviors.main.count': 3, 'behaviors.main.patrol': 'hunt' },
            add: { 'behaviors.main.speed': 60 },
          },
        },
        {
          name: 'Hive Sovereign',
          description:
            'A huge hunting swarm with heavier darts and faster guns. Gains an ability that sends every drone into a frenzy.',
          cost: 28000,
          xpRequired: 1200,
          visualKey: 'tower-drone-a5',
          patch: {
            // P6-60: was 6 drones / x0.75 interval / x2.5 Frenzy (drone-air won at 85% Drone)
            set: { 'behaviors.main.count': 5 },
            add: {
              'behaviors.main.projectile.damage.amount': 1,
              'behaviors.main.projectile.pierce': 2,
            },
            mul: { 'behaviors.main.interval': 0.85 },
            addAbility: [
              {
                id: 'hive-frenzy',
                name: 'Hive Frenzy',
                description: 'Every drone fires much faster for a while.',
                cooldown: 60,
                iconKey: 'ability-hive-frenzy',
                effects: [
                  {
                    effect: 'buffTowers',
                    selector: { scope: 'self' },
                    buff: { stackKey: 'hive-frenzy', priority: 5, mul: { rate: 2 } },
                    duration: 10,
                  },
                ],
              },
            ],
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
          xpRequired: 100, // P5-56: support scale (PLAN §1.7)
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
                cooldown: 40,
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
          xpRequired: 600, // P5-56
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
                    area: { area: 'point', radius: 110 },
                    damage: { amount: 40, type: 'blast', vsBoss: 2 },
                  },
                ],
              },
            ],
          },
        },
        {
          name: 'Kill Satellite',
          description:
            'Strafing runs are far longer and deadlier, and Orbital Strike recharges quicker. Gains an ability: a lance of light across the map.',
          cost: 26000,
          xpRequired: 1200,
          visualKey: 'tower-drone-b5',
          patch: {
            set: {
              'behaviors.main.strafe': {
                length: 420,
                halfWidth: 28,
                pierce: 80,
                damage: { amount: 5, type: 'kinetic' },
              },
            },
            mul: { 'abilities.orbital.cooldown': 0.6 },
            addAbility: [
              {
                id: 'ion-lance',
                name: 'Ion Lance',
                description:
                  'A beam of light cuts through everything between the tower and a chosen point.',
                cooldown: 75,
                targeting: 'point',
                iconKey: 'ability-ion-lance',
                effects: [
                  {
                    effect: 'strike',
                    area: { area: 'line', width: 70, length: 1000 },
                    damage: { amount: 100, type: 'energy', vsBoss: 2 },
                  },
                ],
              },
            ],
          },
        },
      ],
    },
    {
      // P6-12 path C: Recon. Camo sight for everyone nearby, painted targets, spotter strikes.
      name: 'Recon',
      tiers: [
        {
          name: 'Recon Optics',
          description: 'Drones detect camo units and see further.',
          cost: 350,
          patch: { set: { camoDetection: true }, add: { 'behaviors.main.range': 30 } },
        },
        {
          name: 'Survey Net',
          description: 'Camo units near the tower are revealed to every tower.',
          cost: 650,
          patch: {
            addBehavior: [{ kind: 'reveal', id: 'recon', radius: 200, strip: false }],
          },
        },
        {
          name: 'Target Painter',
          description: 'Marks units in range so every source of damage hurts them more.',
          cost: 1500,
          xpRequired: 100,
          visualKey: 'tower-drone-c3',
          patch: {
            addBehavior: [
              {
                kind: 'burst',
                id: 'painter',
                interval: 3,
                range: 220,
                status: {
                  status: 'vulnerable',
                  duration: 3.5,
                  bonusDamage: 1,
                  stackKey: 'painter',
                },
                visualKey: 'fx-recon-ping',
              },
            ],
          },
        },
        {
          name: 'Spotter Satellite',
          description:
            'The survey net strips camo from units for good and reaches further. Gains an ability: a spotter strike on a chosen point.',
          cost: 3800,
          xpRequired: 600,
          visualKey: 'tower-drone-c4',
          patch: {
            set: { 'behaviors.recon.strip': true },
            add: { 'behaviors.recon.radius': 80 },
            addAbility: [
              {
                id: 'recon-strike',
                name: 'Spotter Strike',
                description: 'Calls a strike on everything around a chosen point.',
                cooldown: 50,
                targeting: 'point',
                iconKey: 'ability-recon-strike',
                effects: [
                  {
                    effect: 'strike',
                    area: { area: 'point', radius: 100 },
                    damage: { amount: 30, type: 'blast', vsBoss: 2 },
                  },
                ],
              },
            ],
          },
        },
        {
          name: 'Overwatch Eye',
          description:
            'Sees the whole lane, paints targets harder and lets nearby towers see camo and shoot further. Gains an ability: a barrage on the whole screen.',
          cost: 17000,
          xpRequired: 1200,
          visualKey: 'tower-drone-c5',
          patch: {
            add: { 'behaviors.recon.radius': 150, 'behaviors.painter.status.bonusDamage': 1 },
            mul: { 'behaviors.painter.interval': 0.6 },
            addBehavior: [
              {
                kind: 'aura',
                id: 'overwatch',
                selector: {
                  scope: 'radius',
                  radius: 320,
                  categories: ['attack'],
                  includeSelf: true,
                },
                buff: {
                  stackKey: 'overwatch-eye',
                  priority: 5,
                  mul: { range: 1.15 },
                  grantCamo: true,
                },
              },
            ],
            addAbility: [
              {
                id: 'overwatch-barrage',
                name: 'Overwatch Barrage',
                description: 'Marks every unit on screen, then bombards them.',
                cooldown: 80,
                iconKey: 'ability-overwatch-eye',
                effects: [
                  {
                    effect: 'applyStatus',
                    area: { area: 'screen' },
                    status: {
                      status: 'vulnerable',
                      duration: 8,
                      bonusDamage: 2,
                      stackKey: 'barrage-mark',
                    },
                  },
                  {
                    effect: 'strike',
                    area: { area: 'screen' },
                    damage: { amount: 8, type: 'blast', vsBoss: 1.5 },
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
