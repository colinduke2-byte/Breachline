/**
 * Scatter-led strategy (P4-20). Scatter Nodes are the main ground DPS; the counters its card names
 * are bought on deadlines: camo detection by r22 (Sniper A2 + Arc B1), air by r30 (Pulse A2 + Sniper),
 * a boss answer by r40 (Sniper Deadeye A3 + Laser). Plated is covered by Scatter Plasma Ring (A3).
 * Copied from ./generalist.ts.
 */
import type { BotDef } from '../types';
import { A, D, L, M, P, R, S, have, hero } from './dsl';

export const scatter: BotDef = {
  id: 'scatter',
  name: 'Scatter-led',
  summary:
    'Scatter Nodes as main DPS; Sniper + Arc detection by r22, Pulse/Sniper air by r30, Sniper Deadeye + Laser boss by r40',
  hero: 'commander-rook',
  research: 'logistics',
  goals: [
    have(S, 1),
    have(P, 2),
    have(S, 2),
    have(P, 2, [2, 0]),
    have(S, 2, [1, 1]),
    have(R, 1),
    hero(),
    have(S, 3, [1, 1]),
    have(R, 1, [2, 0], { due: 22, tag: 'detection' }),
    have(A, 1, [0, 1], { due: 22, tag: 'detection-2' }),
    have(S, 2, [3, 1], { tag: 'plated' }),
    have(P, 3, [2, 0], { due: 30, tag: 'air' }),
    have(S, 4, [2, 2]),
    have(R, 1, [3, 2], { due: 40, tag: 'boss' }),
    have(L, 1, [2, 1]),
    have(D, 1, [2, 0], { due: 45, tag: 'air-2' }),
    have(D, 2, [2, 2], { due: 52, tag: 'air-3' }),
    have(M, 1, [2, 2]),
    have(S, 3, [4, 2]),
    have(R, 2, [3, 2]),
    have(S, 4, [2, 4]),
    have(A, 2, [2, 2]),
    have(L, 1, [3, 2]),
    have(P, 3, [2, 2]),
    // P6-60: two Shrapnel Scatters (C4), Nova Singularity (A5) late
    have(S, 2, [0, 2, 4], { from: 4 }),
    have(S, 1, [5, 2, 0], { minRound: 46, tag: 't5' }), // G6: kept last (earlier cost this bot its Medium/Hard wins)
  ],
  repeat: [have(S, 2, [4, 2]), have(R, 1, [3, 2]), have(S, 2, [2, 4]), have(A, 1, [2, 2])],
};
