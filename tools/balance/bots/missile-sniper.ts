/** Missile Battery for crowds and Plated, Rail Sniper for camo, air and bosses. */
import type { BotDef } from '../types';
import { M, R, have, hero } from './dsl';

export const missileSniper: BotDef = {
  id: 'missile-sniper',
  name: 'Missile + Sniper',
  summary: 'Snipers (Marksman path, Thermal Scope by r22) + Missiles (Frag for Void), Deadeye late',
  hero: 'vega',
  research: 'ordnance',
  goals: [
    have(R, 1),
    have(R, 2),
    have(R, 2, [0, 1]),
    have(M, 1),
    hero(),
    have(R, 2, [1, 1]),
    have(M, 1, [1, 0]),
    have(R, 3, [1, 1]),
    have(R, 1, [2, 0], { due: 22, tag: 'detection' }),
    have(M, 2, [2, 0], { due: 28, tag: 'plated' }),
    have(M, 2, [2, 2]),
    have(R, 3, [2, 2]),
    have(R, 1, [3, 2], { due: 40, tag: 'boss' }),
    have(M, 3, [2, 2]),
    have(M, 1, [4, 2]),
    have(R, 1, [4, 2]),
  ],
  repeat: [have(M, 2, [3, 2]), have(R, 2, [2, 2]), have(R, 1, [3, 2])],
};
