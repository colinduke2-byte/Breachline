/**
 * The four v1.0 Support Drops (plus the three P5-65 ones at the end) (PLAN §1.6). Runtime: `useSupportDrop` (src/sim/world.ts), effect
 * rules in src/sim/abilities.ts, Spike Strip in src/sim/hazards.ts. Max 3 of each per match.
 * Shard costs are tuned so a typical Medium win (about 135 shards, 195 with the first-win bonus)
 * buys 1-2 drops; Easy (about 70) buys one.
 */
import { defineSupportDrops } from './schemas';

export const supportDrops = defineSupportDrops([
  {
    id: 'spike-strip',
    name: 'Spike Strip',
    description: 'Lay spikes on the track that pop 20 layers.',
    shardCost: 60,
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
    shardCost: 90,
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
    shardCost: 70,
    maxPerMatch: 3,
    iconKey: 'drop-shield-patch',
    effects: [{ effect: 'grantLives', amount: 25 }],
  },
  {
    id: 'cash-crate',
    name: 'Cash Crate',
    description: '+$500 now. Not allowed in Challenges.',
    shardCost: 80,
    maxPerMatch: 3,
    allowedInChallenges: false,
    iconKey: 'drop-cash-crate',
    effects: [{ effect: 'grantCash', amount: 500 }],
  },
  // P5-65 (BTD5 "special agents" style). Costs stay at or above 45 so a typical Medium win (about
  // 135 shards) still buys at most two of the cheapest drop.
  {
    id: 'turret-pod',
    name: 'Turret Pod',
    description: 'A pod rakes a chosen area: 4 damage to up to 30 units.',
    shardCost: 70,
    maxPerMatch: 3,
    targeting: 'point',
    iconKey: 'drop-turret-pod',
    // TODO(P5-65, docs/requests.md "Support Drop primitives"): the card wants a temporary pulse turret
    // that fights for one round. No effect spawns a tower, so this is a one-shot strike stand-in.
    // Swap the effect (and the description) when a `spawnTower` effect exists.
    effects: [
      {
        effect: 'strike',
        area: { area: 'point', radius: 150 },
        damage: { amount: 4, type: 'kinetic' },
        pierce: 30,
      },
    ],
  },
  {
    id: 'emp-burst',
    name: 'EMP Burst',
    description: 'Stuns every non-boss unit on screen for 2 seconds.',
    shardCost: 75,
    maxPerMatch: 3,
    iconKey: 'drop-emp-burst',
    effects: [
      {
        effect: 'applyStatus',
        area: { area: 'screen' },
        status: { status: 'stun', duration: 2, appliesTo: 'nonBoss', stackKey: 'emp-burst' },
      },
    ],
  },
  {
    id: 'bounty-beacon',
    name: 'Bounty Beacon',
    description: 'Posts a bounty on the swarm: +$250 now.',
    shardCost: 55,
    maxPerMatch: 3,
    allowedInChallenges: false,
    iconKey: 'drop-bounty-beacon',
    // TODO(P5-65, docs/requests.md "Support Drop primitives"): the card wants +50% pop cash for one
    // round. No effect scales pop cash for a timed window, so this pays a flat sum (like Cash Crate,
    // hence barred from Challenges). Swap for a timed `popCashMul` effect when it exists.
    effects: [{ effect: 'grantCash', amount: 250 }],
  },
]);
