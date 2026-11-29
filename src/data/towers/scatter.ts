/**
 * Scatter Node (PLAN §1.4): ground-only 360-degree burst of shards, 3 paths x 5 tiers (P6-11).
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
 *
 * P6-11 (paths v2): T5 for A (Nova Singularity, 32-shard ring + nova storm ability) and B (Cyclone
 *   Engine, blades with more pierce, burn and a faster Maelstrom), and path C "Shrapnel":
 *   `onImpact` / `onExpire` fragment sub-munitions (energy, so they hit Plated). Only path C touches
 *   `onImpact`/`onExpire`; fragments are credited to the Scatter Node like its own shots.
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
        {
          name: 'Nova Singularity',
          description:
            'An enormous, faster ring of powerful shards. Gains an ability: a nova storm in every direction.',
          cost: 17000,
          xpRequired: 1800,
          visualKey: 'tower-scatter-a5',
          patch: {
            set: { 'behaviors.main.count': 32, 'behaviors.main.projectile.damage.amount': 3 },
            add: { 'behaviors.main.projectile.pierce': 2 },
            mul: { 'behaviors.main.interval': 0.7 },
            addAbility: [
              {
                id: 'nova-storm',
                name: 'Nova Storm',
                description: 'Floods the area with piercing nova shards for a while.',
                cooldown: 55,
                iconKey: 'ability-maelstrom',
                effects: [
                  {
                    effect: 'addBehavior',
                    duration: 6,
                    behavior: {
                      kind: 'projectile',
                      id: 'nova-storm',
                      interval: 0.2,
                      count: 24,
                      spreadDeg: 360,
                      projectile: {
                        speed: 600,
                        damage: { amount: 2, type: 'energy' },
                        pierce: 6,
                        lifetime: 0.4,
                        visualKey: 'proj-scatter-nova',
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
        {
          name: 'Cyclone Engine',
          description:
            'Whirling blades reach far and set everything ablaze. Maelstrom recharges much faster.',
          cost: 16000,
          xpRequired: 1800,
          visualKey: 'tower-scatter-b5',
          patch: {
            add: { range: 40, 'behaviors.main.projectile.pierce': 8 },
            mul: { 'abilities.maelstrom.cooldown': 0.6 },
            append: {
              'behaviors.main.projectile.onHit': [
                {
                  status: 'burn',
                  stackKey: 'cyclone-burn',
                  duration: 4,
                  tickInterval: 0.5,
                  damage: { amount: 2, type: 'energy' },
                },
              ],
            },
          },
        },
      ],
    },
    {
      name: 'Shrapnel',
      tiers: [
        {
          name: 'Frag Casing',
          description: 'Shards that hit split into fragments.',
          cost: 350,
          patch: {
            set: {
              'behaviors.main.projectile.onImpact': {
                count: 2,
                spreadDeg: 60,
                projectile: {
                  speed: 420,
                  damage: { amount: 1, type: 'energy' },
                  pierce: 1,
                  lifetime: 0.25,
                  visualKey: 'proj-scatter',
                  onHit: [],
                },
              },
            },
          },
        },
        {
          name: 'Wide Fragments',
          description: 'More fragments in a wider spray.',
          cost: 650,
          patch: {
            set: {
              'behaviors.main.projectile.onImpact.count': 4,
              'behaviors.main.projectile.onImpact.spreadDeg': 140,
            },
          },
        },
        {
          name: 'Flechette Bloom',
          description: 'Shards also burst into a ring of fragments where they run out.',
          cost: 1300,
          xpRequired: 250,
          visualKey: 'tower-scatter-c3',
          patch: {
            set: {
              'behaviors.main.projectile.onExpire': {
                count: 6,
                spreadDeg: 360,
                projectile: {
                  speed: 300,
                  damage: { amount: 1, type: 'energy' },
                  pierce: 1,
                  lifetime: 0.3,
                  visualKey: 'proj-scatter',
                  onHit: [],
                },
              },
            },
          },
        },
        {
          name: 'Razor Cascade',
          description: 'Fragments hit harder, fly in every direction and burn.',
          cost: 3900,
          xpRequired: 900,
          visualKey: 'tower-scatter-c4',
          patch: {
            set: {
              'behaviors.main.projectile.onImpact.count': 6,
              'behaviors.main.projectile.onImpact.spreadDeg': 360,
              'behaviors.main.projectile.onExpire.count': 8,
            },
            add: { 'behaviors.main.projectile.onImpact.projectile.damage.amount': 1 },
            append: {
              'behaviors.main.projectile.onImpact.projectile.onHit': [
                {
                  status: 'burn',
                  stackKey: 'razor-burn',
                  duration: 3,
                  tickInterval: 0.5,
                  damage: { amount: 1, type: 'energy' },
                },
              ],
            },
          },
        },
        {
          name: 'Fractal Detonation',
          description: 'Every hit erupts into a storm of powerful, burning fragments.',
          cost: 16000,
          xpRequired: 1800,
          visualKey: 'tower-scatter-c5',
          patch: {
            set: {
              'behaviors.main.projectile.onImpact.count': 10,
              'behaviors.main.projectile.onExpire.count': 14,
            },
            add: {
              'behaviors.main.projectile.onImpact.projectile.damage.amount': 2,
              'behaviors.main.projectile.onImpact.projectile.pierce': 1,
            },
          },
        },
      ],
    },
  ],
});
