/**
 * Standard round set, rounds 1-10 (Phase 1 slice; only Spark/Drone/Striker).
 * Unit i of a group spawns at `delay + i × spacing` seconds. Authored RBE per round:
 * r1 20, r2 25, r3 32, r4 40, r5 52, r6 54, r7 74, r8 80, r9 84, r10 110.
 * A gentle ramp: every round is beatable by 2-3 unupgraded Pulse Turrets (verified by sim in
 * tests/sim/content-standard.test.ts). Rounds 11+ arrive in Phase 2.
 */
import { defineRoundSet } from '../schemas';

export const standardRounds = defineRoundSet({
  id: 'standard',
  rounds: [
    { round: 1, groups: [{ unit: 'spark', count: 20, spacing: 1 }] },
    { round: 2, groups: [{ unit: 'spark', count: 25, spacing: 0.7 }] },
    {
      round: 3,
      groups: [
        { unit: 'spark', count: 20, spacing: 0.6 },
        { unit: 'drone', count: 6, spacing: 1, delay: 4 },
      ],
    },
    {
      round: 4,
      groups: [
        { unit: 'drone', count: 15, spacing: 0.8 },
        { unit: 'spark', count: 10, spacing: 0.5, delay: 13 },
      ],
    },
    {
      round: 5,
      groups: [
        { unit: 'drone', count: 22, spacing: 0.7 },
        { unit: 'spark', count: 8, spacing: 0.4, delay: 10 },
      ],
    },
    {
      round: 6,
      groups: [
        { unit: 'striker', count: 6, spacing: 1.4 },
        { unit: 'drone', count: 18, spacing: 0.6, delay: 3 },
      ],
    },
    {
      round: 7,
      groups: [
        { unit: 'striker', count: 8, spacing: 1.2 },
        { unit: 'drone', count: 20, spacing: 0.5, delay: 2 },
        { unit: 'spark', count: 10, spacing: 0.5, delay: 14 },
      ],
    },
    {
      round: 8,
      groups: [
        { unit: 'striker', count: 10, spacing: 1 },
        { unit: 'drone', count: 25, spacing: 0.55, delay: 1 },
      ],
    },
    {
      round: 9,
      groups: [
        { unit: 'striker', count: 8, spacing: 0.9 },
        { unit: 'drone', count: 30, spacing: 0.45, delay: 3 },
      ],
    },
    {
      round: 10,
      groups: [
        { unit: 'drone', count: 30, spacing: 0.45 },
        { unit: 'striker', count: 10, spacing: 0.9, delay: 6 },
        { unit: 'spark', count: 20, spacing: 0.4, delay: 16 },
      ],
    },
  ],
});
