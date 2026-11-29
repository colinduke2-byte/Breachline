/**
 * Scatter Node (PLAN §1.4): ground-only 360-degree burst of shards, 2 paths x 4 tiers.
 * Patterns copied from `../examples/projectile-patterns.ts` (ring), `status-patterns.ts`
 * (burn) and `ability-patterns.ts` (addBehavior).
 *
 * - Descriptions are QUALITATIVE: numbers live only in the data below.
 * - Path A (Fast Cycle): rate, 12 shards, Plasma Ring (energy damage, so it hits Plated), then
 *   the Supernova Ring (huge ring of heavier shards).
 * - Path B (Long Shards): range, Incendiary (burn on hit), Blade Disc (more pierce), then the
 *   Maelstrom ability (`addBehavior`, a fast blade storm for a while).
 * - Ground-only: the sim skips flying units for `targets: 'ground'` towers.
 * - Tuning numbers are first-pass; the balance runner (Phase 4) owns the final values.
 * - No dedicated blade/nova projectile art exists in the manifest: all shards use `proj-scatter`.
 */
import { defineTower } from '../schemas';

export const scatterNode = defineTower({
  id: 'scatter-node',
  name: 'Scatter Node',
  flavor: 'One pulse, every direction. Let the swarm come to you.',
  category: 'attack',
  cost: 300,
  footprint: 22,
  unlockLevel: 1,
  visualKey: 'tower-scatter',
  base: {
    range: 130,
    targets: 'ground',
    behaviors: [
      {
        kind: 'projectile',
        id: 'main',
        interval: 1.1,
        count: 8,
        spreadDeg: 360,
        projectile: {
          speed: 500,
          damage: { amount: 1, type: 'kinetic' },
          pierce: 1,
          lifetime: 0.3,
          visualKey: 'proj-scatter',
        },
      },
    ],
  },
  paths: [
    {
      name: 'Fast Cycle',
      tiers: [
        {
          name: 'Fast Cycle',
          description: 'Increases fire rate.',
          cost: 200,
          patch: { mul: { 'behaviors.main.interval': 0.8 } },
        },
        {
          name: 'Wide Burst',
          description: 'Fires more shards in every burst.',
          cost: 350,
          patch: { set: { 'behaviors.main.count': 12 } },
        },
        {
          name: 'Plasma Ring',
          description: 'Shards become energy and can hit Plated units.',
          cost: 1200,
          xpRequired: 250, // P5-56: live XP (PLAN §1.7)
          visualKey: 'tower-scatter-a3',
          patch: { set: { 'behaviors.main.projectile.damage.type': 'energy' } },
        },
        {
          name: 'Supernova Ring',
          description: 'A huge ring of heavier shards that pierce further.',
          cost: 4200,
          xpRequired: 900,
          visualKey: 'tower-scatter-a4',
          patch: {
            set: {
              'behaviors.main.count': 20,
              'behaviors.main.projectile.damage.amount': 2,
              'behaviors.main.projectile.visualKey': 'proj-scatter-nova',
            },
            add: { 'behaviors.main.projectile.pierce': 1 },
          },
        },
      ],
    },
    {
      name: 'Long Shards',
      tiers: [
        {
          name: 'Long Shards',
          description: 'Increases range.',
          cost: 150,
          patch: {
            add: { range: 30 },
            mul: { 'behaviors.main.projectile.lifetime': 1.25 },
          },
        },
        {
          name: 'Incendiary',
          description: 'Hit units burn for a while.',
          cost: 400,
          patch: {
            append: {
              'behaviors.main.projectile.onHit': [
                {
                  status: 'burn',
                  duration: 3,
                  tickInterval: 1,
                  damage: { amount: 1, type: 'energy' },
                },
              ],
            },
          },
        },
        {
          name: 'Blade Disc',
          description: 'Shards become blades that cut through many units.',
          cost: 1100,
          xpRequired: 250, // P5-56: live XP (PLAN §1.7)
          visualKey: 'tower-scatter-b3',
          patch: {
            set: { 'behaviors.main.projectile.visualKey': 'proj-scatter-blade' },
            add: { 'behaviors.main.projectile.pierce': 3 },
          },
        },
        {
          name: 'Maelstrom',
          description: 'Gains an ability: a storm of blades in every direction for a while.',
          cost: 3800,
          xpRequired: 900,
          visualKey: 'tower-scatter-b4',
          patch: {
            addAbility: [
              {
                id: 'maelstrom',
                name: 'Maelstrom',
                description: 'Fires a storm of blades in every direction for a while.',
                cooldown: 50,
                iconKey: 'ability-maelstrom',
                effects: [
                  {
                    effect: 'addBehavior',
                    duration: 8,
                    behavior: {
                      kind: 'projectile',
                      id: 'storm',
                      interval: 0.15,
                      count: 8,
                      spreadDeg: 360,
                      projectile: {
                        speed: 500,
                        damage: { amount: 1, type: 'kinetic' },
                        pierce: 4,
                        lifetime: 0.4,
                        visualKey: 'proj-scatter-blade',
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
  ],
});
