/**
 * REFERENCE EXAMPLE: the four v1.0 Support Drops (PLAN §1.6). Copy to `src/data/supportDrops.ts`
 * and tune. Runtime: the `useSupportDrop { dropId, x?, y? }` command (src/sim/world.ts) and the
 * effect rules in src/sim/abilities.ts; Spike Strip: src/sim/hazards.ts.
 *
 * Rules a drop must follow:
 * - `maxPerMatch: 3` (PLAN: max 3 of each per match). The match gets the player's inventory from
 *   `WorldConfig.supportDropInventory`; uses = min(owned, maxPerMatch).
 * - No source tower: effects that need one (`signalBehavior`, `addBehavior`, `buffTowers` scope
 *   self/range, areas self/strongest/line) are rejected by `validateAll` or pick nothing. A
 *   `buffTowers` drop must use scope `global`.
 * - A drop with a point effect (`trackHazard`, area `point`) needs `targeting: 'point'`; the
 *   HUD then reuses the pick-a-point flow (`useSupportDrop` without x/y enters aiming).
 * - Pops from drops are credited to no tower (-1). Strikes hit air and ground, camo included.
 * - `allowedInChallenges: false` for anything that trivializes a challenge (Cash Crate).
 * - Visual keys (P3-10 manifest): `iconKey` = `drop-<id>`, the hazard / world sprite
 *   `world-<id>`.
 */
import { defineSupportDrops } from '../schemas';

export const exampleSupportDrops = defineSupportDrops([
  {
    id: 'spike-strip',
    name: 'Spike Strip',
    description: 'Lay spikes on the track that pop 20 layers.',
    shardCost: 15,
    maxPerMatch: 3,
    targeting: 'point',
    iconKey: 'drop-spike-strip',
    effects: [
      {
        effect: 'trackHazard',
        pops: 20,
        damage: { amount: 1, type: 'kinetic' },
        visualKey: 'world-spike-strip',
      },
    ],
  },
  {
    id: 'orbital-strike',
    name: 'Orbital Strike',
    description: 'Blast a chosen spot from orbit.',
    shardCost: 25,
    maxPerMatch: 3,
    targeting: 'point',
    iconKey: 'drop-orbital-strike',
    effects: [
      {
        effect: 'strike',
        area: { area: 'point', radius: 110 },
        damage: { amount: 20, type: 'blast', vsBoss: 2 },
        pierce: 60,
      },
    ],
  },
  {
    id: 'shield-patch',
    name: 'Shield Patch',
    description: 'Restore 25 lives.',
    shardCost: 20,
    maxPerMatch: 3,
    iconKey: 'drop-shield-patch',
    effects: [{ effect: 'grantLives', amount: 25 }],
  },
  {
    id: 'cash-crate',
    name: 'Cash Crate',
    description: '+$500 now. Not allowed in Challenges.',
    shardCost: 20,
    maxPerMatch: 3,
    allowedInChallenges: false,
    iconKey: 'drop-cash-crate',
    effects: [{ effect: 'grantCash', amount: 500 }],
  },
]);
