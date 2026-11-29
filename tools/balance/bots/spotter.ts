/**
 * P5-60 bot: the generalist's build with the Wave 5 support towers in place of Arc and Cryo. A
 * Radar Array is the camo answer (it reveals camo for every tower in its scan) and later buffs the
 * cluster (Fire Control, Weak-Point Scan); a Gravity Well slows the lane and, at B2, pulls flyers.
 * Radar and Juno are placed by the planner's support mode (next to the most valuable towers).
 * Default loadout: Juno and the `kinetic` research preset.
 */
import type { BotDef } from '../types';
import { G, L, M, P, R, RA, have, hero } from './dsl';

export const spotter: BotDef = {
  id: 'spotter',
  name: 'Radar + Gravity support',
  summary:
    'Pulse → Sniper → Missile; Radar for detection by r22, Missile for plated by r28, Radar auras + Gravity Well, Sniper A3 + Laser for bosses',
  hero: 'juno',
  research: 'kinetic',
  goals: [
    have(P, 2),
    have(P, 2, [1, 0]),
    have(R, 1),
    have(P, 2, [2, 0]),
    have(R, 1, [1, 0]),
    have(M, 1),
    hero(),
    have(RA, 1, [1, 0], { due: 22, tag: 'detection' }),
    have(M, 1, [2, 0], { due: 28, tag: 'plated' }),
    have(P, 3, [2, 0]),
    have(G, 1, [0, 0, 2]), // P6-60: Tidal Engine (C2) slows the crowd
    have(M, 1, [2, 2]),
    have(R, 2, [2, 1]),
    have(RA, 1, [1, 2]),
    have(R, 1, [3, 2], { due: 40, tag: 'boss' }),
    have(M, 2, [2, 2]),
    have(L, 1, [2, 1]),
    have(G, 1, [2, 2], { due: 45, tag: 'air' }),
    have(RA, 1, [2, 5, 0], { from: 1, minRound: 46, tag: 't5' }), // G6: right after the deadlines (banks from minRound)
    have(RA, 1, [3, 2]),
    have(M, 1, [3, 2]),
    have(R, 1, [4, 2]),
    have(RA, 2, [2, 2]),
    have(M, 1, [4, 2]),
    have(L, 1, [3, 2]),
    // P6-60: an Electronic Warfare Radar (C3), Command Grid (Radar B5) and Zero Point late
    have(RA, 1, [2, 0, 3], { from: 2 }),
    have(R, 1, [5, 2, 0], { minRound: 58, tag: 't5-2' }),
  ],
  repeat: [
    have(R, 2, [2, 2]),
    have(M, 2, [2, 2]),
    have(RA, 1, [2, 2]),
    have(L, 1, [3, 2]),
    have(G, 1, [2, 2]),
  ],
};
