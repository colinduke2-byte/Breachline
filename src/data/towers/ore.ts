/**
 * Ore Extractor (PLAN §1.4): the economy tower, 2 paths × 4 tiers on the `economy` behavior.
 * Pattern copied from `../examples/ore-extractor.ts`. Descriptions are QUALITATIVE; numbers live
 * only in the patches.
 *
 * - Base: 4 pickups × $28 per round = $112/round, so $1000 pays back in ~9 rounds.
 * - Path A (Yield): more ore per pickup, more pickups, a round-end bonus, then double ore.
 * - Path B (Finance): Auto-Collect, a vault earning 5% interest per round (capacity-capped),
 *   a bigger vault at 10%, then the Central Reserve withdraw ability (+50% on the vault).
 * - Tuning numbers are first-pass; the balance runner (Phase 4) owns the final values.
 */
import { defineTower } from '../schemas';

export const oreExtractor = defineTower({
  id: 'ore-extractor',
  name: 'Ore Extractor',
  flavor: 'Digs up ore between the explosions.',
  category: 'economy',
  cost: 1000,
  footprint: 28,
  unlockLevel: 6,
  targetingModes: [],
  visualKey: 'tower-ore',
  base: {
    range: 60,
    targets: 'ground',
    behaviors: [
      { kind: 'economy', id: 'main', amount: 28, payouts: 4, interval: 3, delivery: 'pickup' },
    ],
  },
  paths: [
    {
      name: 'Yield',
      tiers: [
        {
          name: 'Rich Veins',
          description: 'Each pickup holds more ore.',
          cost: 400,
          patch: { add: { 'behaviors.main.amount': 7 } },
        },
        {
          name: 'Refinery',
          description: 'Produces more pickups per round.',
          cost: 700,
          patch: { add: { 'behaviors.main.payouts': 2 } },
        },
        {
          name: 'Ore Market',
          description: 'Sells surplus ore at the end of every round.',
          cost: 2500,
          xpRequired: 250, // P5-56: live XP (PLAN §1.7)
          visualKey: 'tower-ore-a3',
          patch: { set: { 'behaviors.main.roundEndBonus': 100 } },
        },
        {
          name: 'Credit Exchange',
          description: 'Greatly increases the value of every pickup.',
          cost: 9000,
          xpRequired: 900,
          visualKey: 'tower-ore-a4',
          patch: { mul: { 'behaviors.main.amount': 2 } },
        },
        {
          name: 'Core Tap',
          description:
            'Drills into the planet itself: far more ore per pickup, more pickups and a big round-end payout. Gains an ability: a mother-lode payout.',
          cost: 30000,
          xpRequired: 1800,
          visualKey: 'tower-ore-a5',
          patch: {
            add: { 'behaviors.main.amount': 30, 'behaviors.main.payouts': 4 },
            set: { 'behaviors.main.roundEndBonus': 500 },
            addAbility: [
              {
                id: 'mother-lode',
                name: 'Mother Lode',
                description: 'Strikes a rich seam and pays out cash at once.',
                cooldown: 75,
                iconKey: 'ability-mother-lode',
                effects: [{ effect: 'grantCash', amount: 1800 }],
              },
            ],
          },
        },
      ],
    },
    {
      name: 'Finance',
      tiers: [
        {
          name: 'Auto-Collect',
          description: 'Ore is collected automatically.',
          cost: 300,
          patch: { set: { 'behaviors.main.delivery': 'auto' } },
        },
        {
          name: 'Vault',
          description: 'Stores ore income in a vault that earns interest each round.',
          cost: 1200,
          patch: {
            set: { 'behaviors.main.vault': { capacity: 3000, interest: 0.05 } },
          },
        },
        {
          name: 'Investment Fund',
          description: 'A bigger vault with better interest.',
          cost: 3000,
          xpRequired: 250, // P5-56: live XP (PLAN §1.7)
          visualKey: 'tower-ore-b3',
          patch: {
            add: { 'behaviors.main.vault.interest': 0.05 },
            mul: { 'behaviors.main.vault.capacity': 2 },
          },
        },
        {
          name: 'Central Reserve',
          description: 'Gains an ability: withdraw the vault with a bonus.',
          cost: 6000,
          xpRequired: 900,
          visualKey: 'tower-ore-b4',
          patch: {
            set: { 'behaviors.main.vault.withdrawBonus': 0.5 },
            addAbility: [
              {
                id: 'withdraw',
                name: 'Central Reserve',
                description: 'Withdraws everything in the vault with a bonus.',
                cooldown: 60,
                iconKey: 'ability-central-reserve',
                effects: [{ effect: 'signalBehavior', behaviorId: 'main', signal: 'withdraw' }],
              },
            ],
          },
        },
        {
          name: 'Sovereign Fund',
          description:
            'A vast vault with better interest and a round-end dividend. Withdrawals pay double and recharge faster.',
          cost: 22000,
          xpRequired: 1800,
          visualKey: 'tower-ore-b5',
          patch: {
            add: {
              'behaviors.main.vault.interest': 0.04,
              'behaviors.main.roundEndBonus': 150,
            },
            mul: { 'behaviors.main.vault.capacity': 2, 'abilities.withdraw.cooldown': 0.5 },
            set: { 'behaviors.main.vault.withdrawBonus': 1 },
          },
        },
      ],
    },
    {
      // P6-12 path C: Blast Mining. A distinct role (the vault/interest side is path B): the
      // extractor defends itself with demolition charges and drill bolts, and pays cash in an
      // ability. Decision logged in the changelog.
      name: 'Blast Mining',
      tiers: [
        {
          name: 'Blasting Charges',
          description: 'Sets off charges that blast every ground unit close to the extractor.',
          cost: 500,
          patch: {
            addBehavior: [
              {
                kind: 'burst',
                id: 'blast',
                interval: 4,
                range: 90,
                damage: { amount: 1, type: 'blast' },
                pierce: 8,
                visualKey: 'fx-ore-blast',
              },
            ],
          },
        },
        {
          name: 'Shaped Charges',
          description: 'Bigger blasts, set off more often and from further away.',
          cost: 900,
          patch: {
            add: { 'behaviors.blast.damage.amount': 2, 'behaviors.blast.range': 20 },
            mul: { 'behaviors.blast.interval': 0.75 },
          },
        },
        {
          name: 'Seismic Hammer',
          description: 'Blasts hit harder and stun whatever they touch.',
          cost: 2200,
          xpRequired: 250,
          visualKey: 'tower-ore-c3',
          patch: {
            add: { 'behaviors.blast.damage.amount': 1 },
            append: { 'behaviors.blast.statuses': [{ status: 'stun', duration: 0.5 }] },
          },
        },
        {
          name: 'Drill Rig',
          description: 'Also fires piercing drill bolts at single targets.',
          cost: 5500,
          xpRequired: 900,
          visualKey: 'tower-ore-c4',
          patch: {
            addBehavior: [
              {
                kind: 'projectile',
                id: 'drill',
                interval: 1.1,
                range: 140,
                projectile: {
                  speed: 700,
                  damage: { amount: 3, type: 'blast' },
                  pierce: 6,
                  lifetime: 0.4,
                  visualKey: 'proj-ore-drill',
                },
              },
            ],
          },
        },
        {
          name: 'Core Breacher',
          description:
            'Colossal charges and drill bolts. Gains an ability: a screen-wide detonation that also salvages cash.',
          cost: 18000,
          xpRequired: 1800,
          visualKey: 'tower-ore-c5',
          patch: {
            add: {
              'behaviors.blast.damage.amount': 5,
              'behaviors.blast.range': 50,
              'behaviors.drill.projectile.pierce': 6,
              'behaviors.drill.projectile.damage.amount': 3,
            },
            mul: { 'behaviors.blast.interval': 0.6 },
            addAbility: [
              {
                id: 'detonate',
                name: 'Core Detonation',
                description:
                  'Detonates charges across the whole map and salvages cash from the wreckage.',
                cooldown: 80,
                iconKey: 'ability-detonate',
                effects: [
                  {
                    effect: 'strike',
                    area: { area: 'screen' },
                    damage: { amount: 15, type: 'blast', vsBoss: 2 },
                  },
                  { effect: 'grantCash', amount: 600 },
                ],
              },
            ],
          },
        },
      ],
    },
  ],
});
