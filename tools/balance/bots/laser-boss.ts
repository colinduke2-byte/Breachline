/** Boss killer: Laser Lances (Focus path, Melt by r40; Thermal Optics for camo) behind Pulses. */
import type { BotDef } from '../types';
import { L, P, have, hero } from './dsl';

export const laserBoss: BotDef = {
  id: 'laser-boss',
  name: 'Laser boss-killer',
  summary:
    'Two Pulses, then Laser Lances: Laser #2 Thermal Optics (B3) by r22, Laser #1 Melt (A3) by r40',
  hero: 'vega',
  research: 'tech',
  goals: [
    have(P, 2),
    have(P, 2, [1, 0]),
    have(L, 1),
    hero(),
    have(L, 1, [1, 0]),
    have(L, 2, [1, 0]),
    have(L, 1, [1, 3], { from: 1, due: 22, tag: 'detection' }),
    have(L, 1, [2, 2]),
    have(L, 1, [0, 1, 2], { from: 2 }), // P6-60: Scatter Optics (C) for the swarm
    have(L, 1, [3, 2], { due: 40, tag: 'boss' }),
    have(L, 1, [5, 2, 0], { minRound: 46, tag: 't5' }), // G6: right after the deadlines (banks from minRound)
    have(L, 1, [2, 3], { from: 1 }),
    have(L, 1, [0, 2, 4], { from: 2 }),
    have(L, 1, [2, 2], { from: 3 }),
    have(L, 1, [4, 2]),
  ],
  // Copies from the fourth on: Focus path (A); the first Laser is the boss killer (T5 late), the
  // third the Scatter Optics swarm beam (0-2-4).
  repeat: [have(L, 2, [2, 2], { from: 3 }), have(L, 1, [3, 2], { from: 3 })],
};
