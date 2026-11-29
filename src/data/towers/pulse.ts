/**
 * Pulse Turret (PLAN §1.4): cheap, reliable single-target tower, 2 paths × 4 tiers.
 * Pattern copied from `../examples/pulse-turret.ts` and `../examples/patch-patterns.ts`.
 *
 * - Descriptions are QUALITATIVE: numbers live only in the patches (the UI derives deltas).
 * - Path A (Overclock): fire rate, then a second barrel, then a rotary cannon, then the Storm
 *   Gatling ability (temporary self fire-rate boost).
 * - Path B (Long Barrel): range, AP rounds (kinetic bypasses Plated), rail pierce, Hyperrail.
 *   B4 `set`s pierce, discarding B2/B3's earlier pierce adds on that path.
 * - Tuning numbers are first-pass; the balance runner (Phase 4) owns the final values.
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
      ],
    },
  ],
});
