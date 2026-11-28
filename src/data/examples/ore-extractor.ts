/**
 * REFERENCE EXAMPLE: the Ore Extractor on the `economy` behavior (src/sim/behaviors/economy.ts),
 * 2 paths × 4 tiers. Copy it for `src/data/towers/ore.ts`; numbers are placeholders.
 *
 * Patterns shown:
 * - base: `payouts` × `amount` per round, one every `interval` s of round time, as ore PICKUPS
 *   (`delivery: 'pickup'`) the player collects with the Collect button (`collectTower`). Payouts
 *   not made when the round ends are made at the round end; nothing accrues between rounds.
 *   An economy tower has `category: 'economy'` (Austerity bans it) and no targeting
 *   (`targetingModes: []`). `range` is only drawn; `targets` is required by the loadout.
 * - A1/A2/A4: `add`/`mul` on `amount` and `payouts`; A3 `set roundEndBonus` (paid directly).
 * - B1 `set delivery: 'auto'`: Auto-Collect, cash goes straight to the player (with a floating
 *   "+$N" from the `towerCash` event).
 * - B2 `set vault` (creating an optional object): payouts go into the vault instead, which
 *   earns `interest` at each round end up to `capacity`; Collect empties it.
 * - B3 `add`/`mul` on fields inside the vault (`behaviors.main.vault.interest`); legal because
 *   B3 can only be bought after B2.
 * - B4 `set vault.withdrawBonus` + an ability sending the `withdraw` signal (Central Reserve):
 *   the vault pays out with a bonus.
 * Selling an extractor collects whatever it holds first.
 * Descriptions stay qualitative (no numbers in text).
 */
import { defineTower } from '../schemas';

export const exampleOreExtractor = defineTower({
  id: 'ore-extractor',
  name: 'Ore Extractor',
  flavor: 'Digs up ore between the explosions.',
  category: 'economy',
  cost: 1000,
  footprint: 28,
  targetingModes: [],
  visualKey: 'tower-ore',
  base: {
    range: 60,
    targets: 'ground',
    behaviors: [
      { kind: 'economy', id: 'main', amount: 20, payouts: 4, interval: 3, delivery: 'pickup' },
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
          patch: { add: { 'behaviors.main.amount': 5 } },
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
          xpRequired: 300,
          visualKey: 'tower-ore-a3',
          patch: { set: { 'behaviors.main.roundEndBonus': 150 } },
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
          xpRequired: 300,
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
