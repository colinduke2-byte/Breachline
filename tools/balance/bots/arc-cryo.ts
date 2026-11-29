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
    have(A, 1, [5, 2, 0], { minRound: 46, tag: 't5' }), // G6: right after the deadlines (banks from minRound)
    have(C, 2, [2, 2]),
    have(A, 4, [2, 1]),
    have(A, 1, [4, 2]),
    have(C, 1, [4, 2]),
    // P6-60: Cryo Mines (C3), a Tesla Field Arc that keeps Signal Scanner (0-2-4), Cataclysm (A5)
    have(C, 1, [2, 0, 3], { from: 2 }),
    have(A, 1, [0, 2, 4], { from: 4 }),
    // G6: one T5 per type, so the second ultimate is a Cryo Heart of Winter (was a second Arc)
    have(C, 1, [5, 2, 0], { minRound: 58, tag: 't5-2' }),
  ],
  repeat: [have(A, 2, [2, 2]), have(A, 1, [3, 2]), have(C, 1, [2, 2])],
};
