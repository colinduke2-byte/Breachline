/**
 * Missile Battery (PLAN §1.4): slow, ground-only blast artillery, 2 paths x 4 tiers.
 * Patterns copied from `../examples/projectile-patterns.ts` (splash), `status-patterns.ts` (boss
 * stun) and `ability-patterns.ts` (Bunker Buster `strongest` strike). Numbers are first-pass; the
 * balance runner (Phase 4) owns the final values. Descriptions are QUALITATIVE: numbers live only
 * in the patches.
 *
 * - Blast damage: Void (blast-immune) takes nothing until B2 Fragmentation, which sets
 *   `bypassImmunity: ['blast']` on the direct hit AND the splash (so it also targets Void).
 * - Path A (Warheads): bigger blasts, Cluster Payload, Swarm Missiles, Bunker Buster (ability).
 * - Path B (Reach): range, Fragmentation, Stun Charge (direct hit stuns bosses), Shockwave.
 * - Splash damage is declared explicitly in the base so tiers can patch it.
 * - Unlocks at player level 2 (PLAN §1.7) via `unlockLevel`.
 * - TODO(G2a-F4 sub-munition): A2 Cluster Payload needs a sub-munition primitive (secondary
 *   blasts at the impact). Placeholder: a bigger, wider blast.
 * - TODO(G2a-F4 splash onHit): B4 Shockwave needs `splash.onHit` (stun every unit in the impact
 *   radius). Placeholder: a much larger blast radius; the B3 boss stun stays direct-hit only.
 * - Bunker Buster only reaches bosses inside the tower's own range (G2a notes).
 */
import { defineTower } from '../schemas';

export const missileBattery = defineTower({
  id: 'missile-battery',
  name: 'Missile Battery',
  flavor: 'Slow to reload, impossible to ignore. Heavy ordnance for crowded corridors.',
  category: 'attack',
  cost: 600,
  footprint: 26,
  unlockLevel: 2,
  visualKey: 'tower-missile',
  base: {
    range: 180,
    targets: 'ground',
    behaviors: [
      {
        kind: 'projectile',
        id: 'main',
        interval: 1.6,
        projectile: {
          speed: 420,
          damage: { amount: 1, type: 'blast' },
          pierce: 1,
          lifetime: 1.5,
          radius: 6,
          splash: {
            radius: 45,
            pierce: 8,
            damage: { amount: 1, type: 'blast' },
          },
          visualKey: 'proj-missile',
        },
      },
    ],
  },
  paths: [
    {
      name: 'Warheads',
      tiers: [
        {
          name: 'Bigger Warheads',
          description: 'Explosions cover a wider area.',
          cost: 250,
          patch: { add: { 'behaviors.main.projectile.splash.radius': 15 } },
        },
        {
          // TODO(G2a-F4 sub-munition): replace with a real cluster sub-munition.
          name: 'Cluster Payload',
          description: 'Missiles scatter their payload over a wider area, catching more units.',
          cost: 450,
          patch: {
            add: {
              'behaviors.main.projectile.splash.radius': 10,
              'behaviors.main.projectile.splash.pierce': 4,
            },
          },
        },
        {
          name: 'Swarm Missiles',
          description: 'Fires a pair of missiles in rapid succession.',
          cost: 1600,
          xpRequired: 300,
          visualKey: 'tower-missile-a3',
          patch: {
            set: { 'behaviors.main.count': 2, 'behaviors.main.spreadDeg': 12 },
            mul: { 'behaviors.main.interval': 0.85 },
          },
        },
        {
          name: 'Bunker Buster',
          description: 'Reloads faster. Gains an ability: a huge hit on the strongest boss in range.',
          cost: 5500,
          xpRequired: 900,
          visualKey: 'tower-missile-a4',
          patch: {
            mul: { 'behaviors.main.interval': 0.8 },
            addAbility: [
              {
                id: 'bunker',
                name: 'Bunker Buster',
                description: 'A huge hit on the strongest boss in range.',
                cooldown: 60,
                iconKey: 'ability-bunker-buster',
                effects: [
                  {
                    effect: 'strike',
                    area: { area: 'strongest', count: 1, bossOnly: true },
                    damage: { amount: 200, type: 'blast' },
                  },
                ],
              },
            ],
          },
        },
      ],
    },
    {
      name: 'Reach',
      tiers: [
        {
          name: 'Long Range',
          description: 'Increases range.',
          cost: 200,
          patch: { add: { range: 50 } },
        },
        {
          name: 'Fragmentation',
          description: 'Adds shrapnel to every blast, so it can hurt Void units.',
          cost: 500,
          patch: {
            set: {
              'behaviors.main.projectile.damage.bypassImmunity': ['blast'],
              'behaviors.main.projectile.splash.damage.bypassImmunity': ['blast'],
            },
          },
        },
        {
          name: 'Stun Charge',
          description: 'Direct hits briefly stun bosses.',
          cost: 1500,
          xpRequired: 300,
          visualKey: 'tower-missile-b3',
          patch: {
            append: {
              'behaviors.main.projectile.onHit': [
                { status: 'stun', duration: 0.8, appliesTo: 'boss' },
              ],
            },
          },
        },
        {
          // TODO(G2a-F4 splash onHit): add splash.onHit stun for everything in the radius.
          name: 'Shockwave',
          description: 'Massive blasts that engulf a huge area.',
          cost: 4800,
          xpRequired: 900,
          visualKey: 'tower-missile-b4',
          patch: {
            add: {
              'behaviors.main.projectile.splash.radius': 30,
              'behaviors.main.projectile.splash.pierce': 6,
            },
          },
        },
      ],
    },
  ],
});
