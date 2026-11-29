/**
 * Pulse Turret (PLAN §1.4): cheap, reliable single-target tower, 3 paths × 5 tiers (P6-11).
 * Pattern copied from `../examples/pulse-turret.ts` and `../examples/patch-patterns.ts`.
 *
 * - Descriptions are QUALITATIVE: numbers live only in the patches (the UI derives deltas).
 * - Path A (Overclock): fire rate, then a second barrel, then a rotary cannon, then the Storm
 *   Gatling ability (temporary self fire-rate boost).
 * - Path B (Long Barrel): range, AP rounds (kinetic bypasses Plated), rail pierce, Hyperrail.
 *   B4 `set`s pierce, discarding B2/B3's earlier pierce adds on that path.
 * - Tuning numbers are first-pass; the balance runner (Phase 4) owns the final values.
 *
 * P6-11 (paths v2): T5 for A (Tempest Cannon, triple barrels + ring ability) and B (Singularity
 *   Rail, near-infinite pierce + screen barrage), and path C "Support Uplink": an `aura` that
 *   buffs nearby attack towers (rate, then camo, then damage/range, then Command Nexus which also
 *   adds a small global rate aura). Only path C touches the `uplink`/`nexus` behaviors.
 */
import { defineTower } from '../schemas';

export const pulseTurret = defineTower({
  id: 'pulse-turret',
  name: 'Pulse Turret',
  flavor: 'Cheap, reliable, everywhere. The backbone of every colony defense.',
  category: 'attack',
  cost: 200,
  footprint: 20,
  visualKey: 'tower-pulse',
  base: {
    range: 160,
    targets: 'both',
    behaviors: [
      {
        kind: 'projectile',
        id: 'main',
        interval: 0.95,
        projectile: {
          speed: 900,
          damage: { amount: 1, type: 'kinetic' },
          pierce: 2,
          lifetime: 0.4,
          visualKey: 'proj-pulse',
        },
      },
    ],
  },
  paths: [
    {
      name: 'Overclock',
      tiers: [
        {
          name: 'Overclock',
          description: 'Increases fire rate.',
          cost: 150,
          patch: { mul: { 'behaviors.main.interval': 0.8 } },
        },
        {
          name: 'Twin Barrels',
          description: 'Two shots per volley.',
          cost: 300,
          patch: { set: { 'behaviors.main.count': 2, 'behaviors.main.spreadDeg': 8 } },
        },
        {
          name: 'Rotary Cannon',
          description: 'Greatly increases fire rate.',
          cost: 900,
          xpRequired: 250, // P5-56: live XP (PLAN §1.7)
          visualKey: 'tower-pulse-a3',
          patch: { mul: { 'behaviors.main.interval': 0.55 } },
        },
        {
          name: 'Storm Gatling',
          description: 'Increases fire rate. Gains a temporary fire-rate boost ability.',
          cost: 3200,
          xpRequired: 900,
          visualKey: 'tower-pulse-a4',
          patch: {
            mul: { 'behaviors.main.interval': 0.8 },
            addAbility: [
              {
                id: 'storm',
                name: 'Storm Gatling',
                description: "Temporarily boosts this tower's fire rate.",
                cooldown: 45,
                iconKey: 'ability-storm',
                effects: [
                  {
                    effect: 'buffTowers',
                    selector: { scope: 'self' },
                    duration: 10,
                    buff: { stackKey: 'storm-gatling', mul: { rate: 3 } },
                  },
                ],
              },
            ],
          },
        },
        {
          name: 'Tempest Cannon',
          description:
            'Triple barrels at a blistering rate. Gains an ability: a ring of bolts in every direction.',
          cost: 14000,
          xpRequired: 1800,
          visualKey: 'tower-pulse-a5',
          patch: {
            set: { 'behaviors.main.count': 3, 'behaviors.main.spreadDeg': 14 },
            mul: { 'behaviors.main.interval': 0.6 },
            addAbility: [
              {
                id: 'bullet-tempest',
                name: 'Bullet Tempest',
                description: 'Sprays bolts in every direction for a while.',
                cooldown: 60,
                iconKey: 'ability-storm',
                effects: [
                  {
                    effect: 'addBehavior',
                    duration: 8,
                    behavior: {
                      kind: 'projectile',
                      id: 'tempest-ring',
                      interval: 0.12,
                      count: 12,
                      spreadDeg: 360,
                      projectile: {
                        speed: 800,
                        damage: { amount: 1, type: 'kinetic' },
                        pierce: 3,
                        lifetime: 0.45,
                        visualKey: 'proj-pulse',
                      },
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
      name: 'Long Barrel',
      tiers: [
        {
          name: 'Long Barrel',
          description: 'Increases range.',
          cost: 100,
          patch: { add: { range: 40 } },
        },
        {
          name: 'AP Rounds',
          description: 'Shots pierce more units and can hit Plated units.',
          cost: 250,
          patch: {
            add: { 'behaviors.main.projectile.pierce': 1 },
            set: { 'behaviors.main.projectile.damage.bypassImmunity': ['kinetic'] },
          },
        },
        {
          name: 'Rail Conversion',
          description: 'Shots pierce in a line and fly faster and farther.',
          cost: 1100,
          xpRequired: 250, // P5-56: live XP (PLAN §1.7)
          visualKey: 'tower-pulse-b3',
          patch: {
            add: { 'behaviors.main.projectile.pierce': 4 },
            mul: {
              'behaviors.main.projectile.speed': 1.5,
              'behaviors.main.projectile.lifetime': 1.5,
            },
          },
        },
        {
          name: 'Hyperrail',
          description: 'Shots pierce nearly everything and hit harder.',
          cost: 4000,
          xpRequired: 900,
          visualKey: 'tower-pulse-b4',
          patch: {
            set: {
              'behaviors.main.projectile.pierce': 100,
              'behaviors.main.projectile.damage.amount': 2,
            },
          },
        },
        {
          name: 'Singularity Rail',
          description:
            'Shots pierce everything and hit very hard. Gains an ability: a rail barrage on every unit on screen.',
          cost: 15000,
          xpRequired: 1800,
          visualKey: 'tower-pulse-b5',
          patch: {
            add: { range: 60 },
            set: {
              'behaviors.main.projectile.pierce': 300,
              'behaviors.main.projectile.damage.amount': 5,
            },
            addAbility: [
              {
                id: 'rail-barrage',
                name: 'Rail Barrage',
                description: 'Lances every unit on screen with a rail slug.',
                cooldown: 70,
                iconKey: 'ability-storm',
                effects: [
                  {
                    effect: 'strike',
                    area: { area: 'screen' },
                    damage: { amount: 12, type: 'kinetic' },
                    pierce: 30,
                  },
                ],
              },
            ],
          },
        },
      ],
    },
    {
      name: 'Support Uplink',
      tiers: [
        {
          name: 'Uplink Relay',
          description: 'Nearby attack towers fire a little faster.',
          cost: 150,
          patch: {
            addBehavior: [
              {
                kind: 'aura',
                id: 'uplink',
                selector: { scope: 'range', categories: ['attack'] },
                buff: {
                  stackKey: 'pulse-uplink',
                  priority: 1,
                  mul: { rate: 1.08, damage: 1, pierce: 1, range: 1 },
                },
              },
            ],
          },
        },
        {
          name: 'Wide Beacon',
          description: 'A larger uplink that boosts fire rate more.',
          cost: 300,
          patch: {
            add: { range: 30 },
            set: { 'behaviors.uplink.buff.mul.rate': 1.14, 'behaviors.uplink.buff.priority': 2 },
          },
        },
        {
          name: 'Targeting Data',
          description: 'Linked towers share sensor data and detect camo units.',
          cost: 1100,
          xpRequired: 250,
          visualKey: 'tower-pulse-c3',
          patch: {
            set: { 'behaviors.uplink.buff.grantCamo': true, 'behaviors.uplink.buff.priority': 3 },
          },
        },
        {
          name: 'Battle Network',
          description: 'Linked towers fire faster, hit harder and reach farther.',
          cost: 3400,
          xpRequired: 900,
          visualKey: 'tower-pulse-c4',
          patch: {
            set: {
              'behaviors.uplink.buff.mul.rate': 1.25,
              'behaviors.uplink.buff.mul.damage': 1.2,
              'behaviors.uplink.buff.mul.range': 1.1,
              'behaviors.uplink.buff.priority': 4,
            },
          },
        },
        {
          name: 'Command Nexus',
          description:
            'Linked towers surge in speed, power and pierce, and every attack tower on the map gets a lift.',
          cost: 16000,
          xpRequired: 1800,
          visualKey: 'tower-pulse-c5',
          patch: {
            set: {
              'behaviors.uplink.buff.mul.rate': 1.4,
              'behaviors.uplink.buff.mul.damage': 1.35,
              'behaviors.uplink.buff.mul.pierce': 1.5,
              'behaviors.uplink.buff.mul.range': 1.15,
              'behaviors.uplink.buff.priority': 5,
            },
            addBehavior: [
              {
                kind: 'aura',
                id: 'nexus',
                selector: { scope: 'global', categories: ['attack'] },
                buff: { stackKey: 'pulse-nexus', priority: 5, mul: { rate: 1.1 } },
              },
            ],
          },
        },
      ],
    },
  ],
});
