/**
 * Juno (support/engineer hero, unlocks at player level 7; P5-40). Pattern copied from
 * `../examples/hero-patterns.ts` (Rook's aura + buffTowers ability) and `../examples/drone-bay.ts`
 * (the drone behavior). She makes nearby towers pierce further instead of fire faster, so she
 * complements Rook rather than replacing him. All numbers first-pass; kept deliberately below
 * Rook's own damage so she cannot out-carry him.
 * P5-58: Overclock is point-targeted at ONE attack tower (`buffTowers` scope `point`).
 */
import { defineHero } from '../schemas';

export const juno = defineHero({
  id: 'juno',
  name: 'Juno',
  flavor: 'Field engineer. Everything within reach of her toolkit hits harder and goes further.',
  cost: 600,
  footprint: 22,
  unlockLevel: 7,
  visualKey: 'hero-juno',
  portraitKey: 'hero-juno-portrait',
  targetingModes: ['first', 'last', 'strong', 'close'],
  defaultTargeting: 'first',
  base: {
    range: 140,
    targets: 'both',
    behaviors: [
      {
        kind: 'projectile',
        id: 'main',
        interval: 1.1,
        projectile: {
          speed: 700,
          damage: { amount: 1, type: 'kinetic' },
          pierce: 1,
          lifetime: 0.4,
          visualKey: 'proj-pulse',
        },
      },
      {
        kind: 'aura',
        id: 'rig',
        selector: { scope: 'range', categories: ['attack'] },
        buff: { stackKey: 'hero-juno-rig', priority: 1, add: { pierce: 1 } },
      },
    ],
  },
  levels: [
    {
      xp: 180,
      description: 'Faster own attack.',
      patch: { mul: { 'behaviors.main.interval': 0.9 } },
    },
    {
      xp: 460,
      description: 'Overclock: one chosen tower fires at double rate for 10 seconds.',
      patch: {
        addAbility: [
          {
            id: 'overclock',
            name: 'Overclock',
            description: 'Tap an attack tower: it fires at double rate for 10 seconds.',
            // P5-58: one tower instead of every tower in reach, so a shorter cooldown (was 75)
            cooldown: 50,
            iconKey: 'ability-overclock',
            targeting: 'point',
            effects: [
              {
                effect: 'buffTowers',
                // P5-58: the attack tower nearest the tap, within 60 px of it (anywhere on the map)
                selector: { scope: 'point', radius: 60, categories: ['attack'] },
                duration: 10,
                buff: { stackKey: 'overclock', priority: 1, mul: { rate: 2 } },
              },
            ],
          },
        ],
      },
    },
    {
      xp: 900,
      description: 'Heavier own rounds.',
      patch: { add: { 'behaviors.main.projectile.damage.amount': 1 } },
    },
    {
      xp: 1500,
      description: 'Reach upgrade: the rig aura also extends tower range.',
      patch: {
        addBehavior: [
          {
            kind: 'aura',
            id: 'reach',
            selector: { scope: 'range', categories: ['attack'] },
            buff: { stackKey: 'hero-juno-reach', mul: { range: 1.1 } },
          },
        ],
      },
    },
    {
      xp: 2300,
      description: 'Overclock recharges faster.',
      patch: { mul: { 'abilities.overclock.cooldown': 0.8 } },
    },
    {
      xp: 3300,
      description: 'Deploy Sentry: a squad of drones fights beside her.',
      patch: {
        addAbility: [
          {
            id: 'deploy-sentry',
            name: 'Deploy Sentry',
            description: 'Three sentry drones circle Juno and shoot for 20 seconds.',
            cooldown: 70,
            iconKey: 'ability-deploy-sentry',
            effects: [
              {
                effect: 'addBehavior',
                duration: 20,
                behavior: {
                  kind: 'drone',
                  id: 'sentry',
                  count: 3,
                  patrol: 'orbit',
                  patrolRadius: 70,
                  patrolPeriod: 3,
                  speed: 300,
                  turnRate: 420,
                  interval: 0.5,
                  range: 150,
                  visualKey: 'tower-drone-craft',
                  projectile: {
                    speed: 700,
                    damage: { amount: 1, type: 'kinetic' },
                    pierce: 2,
                    lifetime: 0.5,
                    visualKey: 'proj-drone-dart',
                  },
                },
              },
            ],
          },
        ],
      },
    },
    {
      xp: 4600,
      description: 'More range.',
      patch: { add: { range: 20 } },
    },
    {
      xp: 6200,
      description: 'Sentry recharges faster.',
      patch: { mul: { 'abilities.deploy-sentry.cooldown': 0.8 } },
    },
    {
      xp: 8200,
      description: 'Field sensors: her aura grants camo detection to nearby towers.',
      patch: {
        addBehavior: [
          {
            kind: 'aura',
            id: 'sensors',
            selector: { scope: 'range', includeSelf: true },
            buff: { stackKey: 'hero-juno-sensors', grantCamo: true },
          },
        ],
      },
    },
  ],
});
