/**
 * Rail Sniper (PLAN §1.4): infinite range, high damage per shot, 3 paths x 5 tiers (P6-11).
 * Pattern copied from `../examples/arc-coil.ts` (chain), `aura-patterns.ts` (Overwatch) and
 * `ability-patterns.ts` (Supply Drop). Descriptions are QUALITATIVE: numbers live in patches.
 *
 * - The attack is a HITSCAN: `chain` with `jumps: 0, jumpRadius: 0` hits exactly the targeted
 *   unit (so First/Last/Strong at any range hits the unit chosen), per docs/reviews/G2a.md.
 *   Pierce buffs would add jumps; none are applied to this tower today.
 * - Infinite range: no global-range flag exists, so `range` is larger than the 1600x900 logical
 *   playfield (every point on every map is in range from any placement).
 * - Path A (Marksman): Full Metal (kinetic bypasses Plated), Thermal Scope (camo detection),
 *   Penetrator, Deadeye (x2 vs bosses).
 * - Path B (Tempo): Quick Bolt, Burst Fire, Supply Drop (ability), Overwatch (global snipers rate).
 * - Burst Fire (B2) is a `volley` on the chain: 2 shots per interval, re-picking the target each
 *   shot (G2b F6: was 3 shots for $400, which tripled all of path A). (shots - 1) x spacing must stay under the fastest interval (validateAll checks it).
 * - Unlocks at player level 1 (PLAN §1.7: start with Pulse, Scatter, Sniper).
 * - Tuning numbers are first-pass; the balance runner (Phase 4) owns the final values.
 *
 * P6-11 (paths v2): T5 for A (Zero Point, huge shots + boss strike) and B (Strike Command, 4-shot
 *   bursts, stronger Overwatch, screen volley), and path C "Marksman Corps": ricochet. The chain
 *   `jumps`/`jumpRadius`/`falloff` are `set` by path C only; C also `add`s damage, which stacks with
 *   path A's `set` (a set resolves before adds) and appends a `vulnerable` mark at C4.
 */
import { defineTower } from '../schemas';

export const railSniper = defineTower({
  id: 'rail-sniper',
  name: 'Rail Sniper',
  flavor: 'One shot, one hole. Distance is just a number to the rail.',
  category: 'attack',
  cost: 350,
  footprint: 20,
  unlockLevel: 1,
  visualKey: 'tower-sniper',
  base: {
    range: 3000,
    targets: 'both',
    behaviors: [
      {
        kind: 'chain',
        id: 'main',
        interval: 1.8,
        damage: { amount: 1, type: 'kinetic' },
        jumps: 0,
        jumpRadius: 0,
        visualKey: 'proj-sniper',
      },
    ],
  },
  paths: [
    {
      name: 'Marksman',
      tiers: [
        {
          name: 'Full Metal',
          description: 'Heavier slugs hit harder and can hit Plated units.',
          cost: 300,
          patch: {
            set: {
              'behaviors.main.damage.amount': 2,
              'behaviors.main.damage.bypassImmunity': ['kinetic'],
            },
          },
        },
        {
          name: 'Thermal Scope',
          description: 'Detects camo units.',
          cost: 350,
          patch: { set: { camoDetection: true } },
        },
        {
          name: 'Penetrator',
          description: 'Shots hit much harder.',
          cost: 1800,
          xpRequired: 250, // P5-56: live XP (PLAN §1.7)
          visualKey: 'tower-sniper-a3',
          patch: { set: { 'behaviors.main.damage.amount': 7 } },
        },
        {
          name: 'Deadeye',
          description: 'Devastating shots that do double damage to bosses.',
          cost: 5500,
          xpRequired: 900,
          visualKey: 'tower-sniper-a4',
          patch: {
            set: {
              'behaviors.main.damage.amount': 18,
              'behaviors.main.damage.vsBoss': 2,
            },
          },
        },
        {
          name: 'Zero Point',
          description:
            'Shots obliterate anything. Gains an ability: a colossal strike on the strongest boss.',
          cost: 22000,
          xpRequired: 1800,
          visualKey: 'tower-sniper-a5',
          patch: {
            set: {
              'behaviors.main.damage.amount': 60,
              'behaviors.main.damage.vsBoss': 3,
            },
            addAbility: [
              {
                id: 'zero-point',
                name: 'Zero Point Strike',
                description: 'A colossal strike on the strongest boss.',
                cooldown: 60,
                iconKey: 'ability-bunker-buster',
                effects: [
                  {
                    effect: 'strike',
                    area: { area: 'strongest', count: 1, bossOnly: true },
                    damage: { amount: 3000, type: 'energy' },
                  },
                ],
              },
            ],
          },
        },
      ],
    },
    {
      name: 'Tempo',
      tiers: [
        {
          name: 'Quick Bolt',
          description: 'Increases fire rate.',
          cost: 250,
          patch: { mul: { 'behaviors.main.interval': 0.75 } },
        },
        {
          name: 'Burst Fire',
          description: 'Fires a quick burst of shots every reload.',
          cost: 550,
          patch: { set: { 'behaviors.main.volley': { shots: 2, spacing: 0.15 } } },
        },
        {
          name: 'Supply Drop',
          description: 'Gains an ability that drops a cash crate.',
          cost: 1500,
          xpRequired: 250, // P5-56: live XP (PLAN §1.7)
          visualKey: 'tower-sniper-b3',
          patch: {
            addAbility: [
              {
                id: 'supply-drop',
                name: 'Supply Drop',
                description: 'Calls in a crate of cash.',
                cooldown: 60,
                iconKey: 'ability-supply-drop',
                effects: [{ effect: 'grantCash', amount: 400 }],
              },
            ],
          },
        },
        {
          name: 'Overwatch',
          description: 'Every Rail Sniper on the map fires faster.',
          cost: 4200,
          xpRequired: 900,
          visualKey: 'tower-sniper-b4',
          patch: {
            addBehavior: [
              {
                kind: 'aura',
                id: 'overwatch',
                selector: { scope: 'global', towerIds: ['rail-sniper'], includeSelf: true },
                buff: { stackKey: 'overwatch', priority: 4, mul: { rate: 1.3 } },
              },
            ],
          },
        },
        {
          name: 'Strike Command',
          description:
            'Longer bursts and a far stronger Overwatch. Gains an ability: an orbital volley on many units.',
          cost: 19000,
          xpRequired: 1800,
          visualKey: 'tower-sniper-b5',
          patch: {
            set: {
              'behaviors.main.volley.shots': 4,
              'behaviors.overwatch.buff.mul.rate': 1.5,
            },
            addAbility: [
              {
                id: 'orbital-volley',
                name: 'Orbital Volley',
                description: 'Rails a dozen units anywhere on screen.',
                cooldown: 55,
                iconKey: 'ability-supply-drop',
                effects: [
                  {
                    effect: 'strike',
                    area: { area: 'screen' },
                    damage: { amount: 25, type: 'kinetic' },
                    pierce: 12,
                  },
                ],
              },
            ],
          },
        },
      ],
    },
    {
      name: 'Marksman Corps',
      tiers: [
        {
          name: 'Ricochet Rounds',
          description: 'Shots ricochet to one more unit nearby.',
          cost: 400,
          patch: {
            set: {
              'behaviors.main.jumps': 1,
              'behaviors.main.jumpRadius': 140,
              'behaviors.main.falloff': 0.8,
            },
          },
        },
        {
          name: 'Skip Shot',
          description: 'Shots ricochet further and farther.',
          cost: 650,
          patch: { set: { 'behaviors.main.jumps': 3, 'behaviors.main.jumpRadius': 180 } },
        },
        {
          name: 'Bank Shot',
          description: 'Ricochets hit harder and travel much farther.',
          cost: 1900,
          xpRequired: 250,
          visualKey: 'tower-sniper-c3',
          patch: {
            // P6-60: was 5 jumps, falloff 0.88, +1 damage (the uplink bot won Hard at ~90% Sniper)
            set: {
              'behaviors.main.jumps': 4,
              'behaviors.main.jumpRadius': 230,
              'behaviors.main.falloff': 0.8,
            },
          },
        },
        {
          name: 'Corps Volley',
          description: 'Long ricochet chains that leave units vulnerable.',
          cost: 5800,
          xpRequired: 900,
          visualKey: 'tower-sniper-c4',
          patch: {
            set: { 'behaviors.main.jumps': 6, 'behaviors.main.jumpRadius': 250 }, // P6-60: was 8 / 260
            add: { 'behaviors.main.damage.amount': 1 },
            append: {
              'behaviors.main.onHit': [
                { status: 'vulnerable', duration: 4, bonusDamage: 1, stackKey: 'corps-mark' },
              ],
            },
          },
        },
        {
          name: 'Ricochet Storm',
          description: 'Each shot cascades through a huge swarm of units.',
          cost: 21000,
          xpRequired: 1800,
          visualKey: 'tower-sniper-c5',
          patch: {
            set: {
              'behaviors.main.jumps': 10, // P6-60: was 12
              'behaviors.main.jumpRadius': 300,
              'behaviors.main.falloff': 0.9,
            },
            add: { 'behaviors.main.damage.amount': 2 },
          },
        },
      ],
    },
  ],
});
