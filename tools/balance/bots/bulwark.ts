/**
 * Challenge bot (P4-24): a "no leak" defence for Zero Tolerance (and a fair try at the other
 * Challenges). Only towers that hit air AND ground (Pulse, Sniper, Arc, Laser, Drone Bay): no
 * ground-only Missile / Cryo / Scatter, no economy. Wide Pulse cover with rate upgrades before the
 * first flying round (~r15), detection by r20, then Laser / Sniper / Arc and an air wall of Drone
 * Bays by r55 so the late air rounds do not leak a single unit.
 */
import type { BotDef } from '../types';
import { A, D, L, P, R, have, hero } from './dsl';

export const bulwark: BotDef = {
  id: 'bulwark',
  name: 'Bulwark (no-leak defence)',
  summary:
    'Air-capable towers only: 5 Pulses by r10, Sniper A2 + Arc B1 by r20, Laser by r35, Drone wall by r55',
  hero: 'commander-rook',
  research: 'kinetic',
  goals: [
    have(P, 3),
    have(P, 3, [1, 0]),
    have(P, 4, [1, 0]),
    hero(),
    have(R, 1),
    have(P, 5, [2, 0], { due: 12, tag: 'pulse-wall' }),
    have(R, 1, [2, 0], { due: 20, tag: 'detection' }),
    have(A, 1, [0, 1], { due: 20, tag: 'detection-2' }),
    have(D, 1, [1, 0]),
    have(R, 1, [3, 1]),
    have(L, 1, [2, 1], { due: 35, tag: 'laser' }),
    have(A, 1, [2, 1]),
    have(D, 2, [2, 1]),
    have(R, 2, [3, 1]),
    have(L, 2, [3, 1], { due: 50, tag: 'boss' }),
    have(D, 4, [2, 2], { due: 55, tag: 'air' }),
    have(R, 2, [4, 2]),
    have(A, 2, [3, 2]),
    // P6-60: an Uplink Pulse (C3) in the wall, Star Piercer (Laser A5) late
    have(P, 1, [2, 0, 3], { from: 5 }),
    have(L, 1, [5, 2, 0], { minRound: 48, tag: 't5' }), // G6: kept last (earlier cost this bot its Medium/Hard wins)
  ],
  repeat: [have(D, 2, [2, 2]), have(L, 1, [3, 2]), have(R, 1, [3, 2]), have(A, 1, [3, 2])],
};
