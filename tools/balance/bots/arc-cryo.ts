/** Control: two opening Pulses, then Arc Coils (Signal Scanner camo from the start) + Cryo Emitters (freeze, Shatter). */
import type { BotDef } from '../types';
import { A, C, P, have, hero } from './dsl';

export const arcCryo: BotDef = {
  id: 'arc-cryo',
  name: 'Arc + Cryo control',
  summary:
    'Two Pulses, then Arc Coils (B1 camo early, Storm path) + Cryo Emitters (Deep Freeze, Shatter)',
  hero: 'commander-rook',
  research: 'tech',
  goals: [
    have(P, 2),
    have(A, 1),
    have(P, 2, [1, 0]),
    have(A, 1, [0, 1], { due: 22, tag: 'detection' }),
    have(C, 1),
    hero(),
    have(A, 2, [0, 1]),
    have(A, 2, [1, 1]),
    have(C, 2, [1, 0]),
    have(A, 3, [1, 1]),
    have(C, 2, [2, 0], { due: 28, tag: 'plated' }),
    have(A, 3, [2, 1]),
    have(A, 1, [3, 2], { due: 40, tag: 'boss' }),
    have(C, 2, [2, 2]),
    have(A, 4, [2, 1]),
    have(A, 1, [4, 2]),
    have(C, 1, [4, 2]),
  ],
  repeat: [have(A, 2, [2, 2]), have(A, 1, [3, 2]), have(C, 1, [2, 2])],
};
