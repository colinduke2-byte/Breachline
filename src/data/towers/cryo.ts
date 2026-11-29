/**
 * Cryo Emitter (PLAN §1.4): ground-only freeze field, 2 paths x 4 tiers, on the `burst` behavior.
 * Pattern copied from `../examples/cryo-emitter.ts`; numbers are first-pass (the balance runner
 * owns the final values). Re-checked after G2a F2 (whole splits inherit freeze, P2-41): no number
 * changed, one A2 or B2 Cryo plus 2 Pulse still leaks 69% / 50% of what 2 Pulse leak alone over
 * rounds 20-30 (tests/sim/p2-28-cryo.test.ts).
 * Descriptions are QUALITATIVE: numbers live only in the patches.
 *
 * - Path A (Deep Cold): longer freeze, two-layer pulses, post-thaw slow, Absolute Zero ability.
 * - Path B (Wide Field): range, Shatter (vulnerable: +1 damage, kinetic immunity removed),
 *   Cryo Lance (second attack), Glacier Core (freezes cryo-immune units too).
 * - Freeze duration stays below the pulse interval at every tier combination (A1 x1.5 = 1.5 s
 *   < 2.2 s), otherwise re-application would make a permanent freeze. Shatter's `vulnerable`
 *   duration equals that longest reachable freeze (1.5 s) because A1 does not scale it.
 * - TODO(assets): `fx-cryo-pulse` / `proj-cryo-lance` are not in the manifest; the pulse uses
 *   `proj-cryo` and the lance reuses it. Artists: add dedicated keys, then swap here.
 * - Unlocks at player level 3 (PLAN §1.7) via `unlockLevel`.
 */
import { defineTower } from '../schemas';

export const cryoEmitter = defineTower({
  id: 'cryo-emitter',
  name: 'Cryo Emitter',
  flavor: 'A hum, a shimmer, and the whole lane goes still.',
  category: 'attack',
  cost: 400,
  footprint: 24,
  unlockLevel: 3,
  visualKey: 'tower-cryo',
  base: {
    range: 110,
    targets: 'ground',
    behaviors: [
      {
        kind: 'burst',
        id: 'main',
        interval: 2.2,
        damage: { amount: 1, type: 'cryo' },
        status: { status: 'freeze', duration: 1 },
        visualKey: 'fx-cryo-pulse',
      },
    ],
  },
  paths: [
    {
      name: 'Deep Cold',
      tiers: [
        {
          name: 'Longer Freeze',
          description: 'Frozen units stay frozen longer.',
          cost: 250,
          patch: { mul: { 'behaviors.main.status.duration': 1.5 } },
        },
        {
          name: 'Deep Freeze',
          description: 'Each pulse pops two layers.',
          cost: 450,
          patch: { set: { 'behaviors.main.damage.amount': 2 } },
        },
        {
          name: 'Permafrost',
          description: 'Units stay slowed after they thaw.',
          cost: 1100,
          xpRequired: 100, // P5-56: support scale (PLAN §1.7)
          visualKey: 'tower-cryo-a3',
          patch: {
            append: {
              'behaviors.main.statuses': [{ status: 'slow', factor: 0.5, duration: 3 }],
            },
          },
        },
        {
          name: 'Absolute Zero',
          description: 'Gains an ability that freezes every ground unit on screen.',
          cost: 3500,
          xpRequired: 800, // P5-56
          visualKey: 'tower-cryo-a4',
          patch: {
            addAbility: [
              {
                id: 'absolute-zero',
                name: 'Absolute Zero',
                description: 'Freezes every ground unit on screen; bosses are only slowed.',
                cooldown: 60,
                iconKey: 'ability-absolute-zero',
                effects: [
                  {
                    effect: 'applyStatus',
                    area: { area: 'screen' },
                    status: {
                      status: 'freeze',
                      duration: 4,
                      bossSlowFactor: 0.5,
                      stackKey: 'absolute-zero',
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
      name: 'Wide Field',
      tiers: [
        {
          name: 'Wide Field',
          description: 'Increases range.',
          cost: 200,
          patch: { add: { range: 30 } },
        },
        {
          name: 'Shatter',
          description: 'Frozen units take extra damage from everything and lose their armor.',
          cost: 500,
          patch: {
            append: {
              'behaviors.main.statuses': [
                {
                  status: 'vulnerable',
                  duration: 1.5,
                  bonusDamage: 1,
                  removeImmunity: ['kinetic'],
                },
              ],
            },
          },
        },
        {
          name: 'Cryo Lance',
          description: 'Also fires slowing bolts at single targets.',
          cost: 1200,
          xpRequired: 100, // P5-56: support scale (PLAN §1.7)
          visualKey: 'tower-cryo-b3',
          patch: {
            addBehavior: [
              {
                kind: 'projectile',
                id: 'lance',
                interval: 1,
                range: 170,
                projectile: {
                  speed: 600,
                  damage: { amount: 2, type: 'cryo' },
                  pierce: 1,
                  lifetime: 0.5,
                  onHit: [{ status: 'slow', factor: 0.6, duration: 1.5 }],
                  visualKey: 'proj-cryo-lance',
                },
              },
            ],
          },
        },
        {
          name: 'Glacier Core',
          description: 'The field freezes cryo-immune units too.',
          cost: 3200,
          xpRequired: 800, // P5-56
          visualKey: 'tower-cryo-b4',
          patch: { set: { 'behaviors.main.status.bypassImmunity': true } },
        },
      ],
    },
  ],
});
