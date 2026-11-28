/**
 * The four v1.0 Support Drops (PLAN §1.6). Runtime: `useSupportDrop` (src/sim/world.ts), effect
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
]);
