/** Economy rush: three upgraded Pulses, then two Ore Extractors as early as cash allows, then a generalist build. */
import type { BotDef } from '../types';
import { A, L, M, O, P, R, have, hero } from './dsl';

export const ecoRush: BotDef = {
  id: 'eco-rush',
  name: 'Economy rush',
  summary:
    '3 Pulses, then Ore x2 early (Rich Veins/Refinery), then Sniper/Missile/Arc; same deadlines',
  hero: 'commander-rook',
  research: 'logistics',
  goals: [
    have(P, 3),
    have(P, 3, [1, 0]),
    have(O, 1),
    have(P, 3, [2, 0]),
    have(O, 1, [1, 0]),
    have(O, 2),
    have(O, 2, [1, 0]),
    hero(),
    have(R, 1, [2, 0], { due: 22, tag: 'detection' }),
    have(M, 1, [0, 0], { due: 28, tag: 'plated' }),
    have(O, 2, [2, 0]),
    have(M, 1, [2, 2]),
    have(A, 1, [0, 1]),
    have(P, 3, [2, 0]),
    have(R, 2, [2, 1]),
    have(A, 1, [1, 1]),
    have(R, 1, [3, 2], { due: 40, tag: 'boss' }),
    have(M, 2, [2, 2]),
    have(O, 1, [3, 0]),
    have(A, 2, [1, 1]),
    have(L, 1, [2, 1]),
    have(M, 1, [3, 2]),
    have(R, 1, [4, 2]),
    have(M, 1, [4, 2]),
  ],
  repeat: [have(A, 2, [2, 2]), have(M, 2, [2, 2]), have(R, 2, [2, 2]), have(L, 1, [3, 2])],
};
