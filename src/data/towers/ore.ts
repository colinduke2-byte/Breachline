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
      ],
    },
  ],
});
