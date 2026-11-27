/**
 * REFERENCE EXAMPLE: a minimal Pulse Turret with 2 paths × 4 tiers.
 * Copy this pattern for every tower. Numbers are placeholders; real tuning lives in
 * `src/data/towers/pulse.ts` (Phase 1) and is set by the balance runner.
 *
 * Patterns shown:
 * - `mul` on interval (rate up), `add` on range/pierce, `set` on ints and string arrays
 * - `set` of a string array (`bypassImmunity`) to let kinetic hit Plated
 * - `set` at T4 overriding the same path's earlier `add`s (Hyperrail: pierce is exactly 100 on
 *   path B, whatever B2/B3 add; path A's ops would still stack on top)
 * - an ability gained at T4 (`addAbility`) that buffs only its own tower (`scope: 'self'`) with
 *   a GENERIC buff stat (`mul: { rate: 3 }`), not a stat path
 * - `xpRequired` gating on T3/T4
 * More patch patterns (append, optional, set creating a field/object): `./patch-patterns.ts`.
 */
import { defineTower } from '../schemas';

export const examplePulseTurret = defineTower({
  id: 'pulse-turret',
  name: 'Pulse Turret',
  flavor: 'Cheap, reliable, and never stops talking.',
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
        interval: 0.8,
        projectile: {
          speed: 900,
          damage: { amount: 1, type: 'kinetic' },
          pierce: 1,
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
          description: 'Fires 25% faster.',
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
          description: 'Doubles fire rate.',
          cost: 900,
          xpRequired: 300,
          visualKey: 'tower-pulse-a3',
          patch: { mul: { 'behaviors.main.interval': 0.5 } },
        },
        {
          name: 'Storm Gatling',
          description: 'Ability: triple fire rate for 10 seconds.',
          cost: 3200,
          xpRequired: 900,
          visualKey: 'tower-pulse-a4',
          patch: {
            mul: { 'behaviors.main.interval': 0.8 },
            addAbility: [
              {
                id: 'storm',
                name: 'Storm Gatling',
                description: 'Triple fire rate for 10 seconds.',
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
          description: '+40 range.',
          cost: 100,
          patch: { add: { range: 40 } },
        },
        {
          name: 'AP Rounds',
          description: '+1 pierce; shots can hit Plated units.',
          cost: 250,
          patch: {
            add: { 'behaviors.main.projectile.pierce': 1 },
            set: { 'behaviors.main.projectile.damage.bypassImmunity': ['kinetic'] },
          },
        },
        {
          name: 'Rail Conversion',
          description: 'Shots pierce in a line.',
          cost: 1100,
          xpRequired: 300,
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
          description: 'Pierce 100, 4 damage.',
          cost: 4000,
          xpRequired: 900,
          visualKey: 'tower-pulse-b4',
          patch: {
            set: {
              'behaviors.main.projectile.pierce': 100,
              'behaviors.main.projectile.damage.amount': 4,
            },
          },
        },
      ],
    },
  ],
});
