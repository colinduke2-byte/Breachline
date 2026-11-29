/** Air defense: Drone Bays (Twin Drones, Interceptor AI) behind three Pulses, with one Sniper and one Arc for camo. */
import type { BotDef } from '../types';
import { A, D, P, R, have, hero } from './dsl';

export const droneAir: BotDef = {
  id: 'drone-air',
  name: 'Drone air-defense',
  summary: '3 Pulses, then Drone Bays (A path + Interceptor AI), Sniper A2 by r22, Arc B1 by r26',
  hero: 'commander-rook',
  research: 'ordnance',
  goals: [
    have(P, 3),
    have(P, 3, [1, 0]),
    have(D, 1),
    hero(),
    have(D, 1, [1, 0]),
    have(D, 2, [1, 0]),
    have(R, 1, [2, 0], { due: 22, tag: 'detection' }),
    have(D, 2, [2, 0]),
    have(D, 3, [2, 1]),
    have(A, 1, [0, 2], { due: 26, tag: 'detection-2' }),
    have(D, 2, [2, 2]),
    have(D, 1, [3, 2], { due: 40, tag: 'boss' }),
    have(D, 1, [5, 2, 0], { minRound: 48, tag: 't5' }), // G6: right after the deadlines (banks from minRound)
    have(D, 4, [2, 2]),
    have(D, 1, [4, 2]),
    // P6-60: Hive Sovereign (A5) late. No Recon Drone here: its painter lifted the drones-only
    // build over 80% Drone damage; the generalist carries Drone path C instead.
  ],
  repeat: [have(D, 2, [2, 2]), have(D, 1, [3, 2]), have(R, 1, [2, 1])],
};
