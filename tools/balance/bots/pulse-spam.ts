/** Single-tower strategy: Pulse Turrets only (Overclock to T4, AP Rounds for Plated). No camo. */
import type { BotDef } from '../types';
import { P, have, hero } from './dsl';

export const pulseSpam: BotDef = {
  id: 'pulse-spam',
  name: 'Pulse spam',
  summary: 'Pulse Turrets only: copies, Overclock path, AP Rounds by r28; no camo detection',
  hero: null,
  research: 'kinetic',
  singleTower: true,
  goals: [
    have(P, 2),
    have(P, 2, [1, 0]),
    have(P, 3),
    hero(),
    have(P, 3, [2, 0]),
    have(P, 5, [2, 0]),
    have(P, 3, [2, 2], { due: 28, tag: 'plated' }),
    have(P, 6, [2, 2]),
    have(P, 2, [3, 2]),
    have(P, 8, [2, 2]),
    have(P, 1, [4, 2], { due: 40, tag: 'boss' }),
    have(P, 1, [5, 2, 0], { minRound: 46, tag: 't5' }), // G6: right after the deadlines (banks from minRound)
    // P6-60: a Support Uplink pulse (C3) buffs the cluster; Tempest Cannon (A5) late
    have(P, 1, [2, 0, 3], { from: 8 }),
  ],
  repeat: [have(P, 3, [2, 2]), have(P, 2, [3, 2]), have(P, 1, [4, 2])],
};
