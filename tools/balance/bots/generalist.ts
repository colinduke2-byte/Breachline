/**
 * REFERENCE BOT (copy this file to add a strategy). Balanced generalist: Pulse early, then Sniper,
 * Missile, Arc and Cryo, with the three PLAN §1.3 deadlines as `due` goals:
 *   detection by r22 (Sniper A2 + Arc B1), plated answer by r28 (Missile), boss answer by r40
 *   (Sniper A3 + Laser), and an air answer by r45 (Drone Bay) for the late air rounds. The `tag`s show up as milestones in the report.
 * A new bot: give it an id, a one-line summary, a build order and a repeat block, then add it to
 * ./index.ts. Use `due` for anything the bot MUST have by a round.
 */
import type { BotDef } from '../types';
import { A, C, D, L, M, P, R, have, hero } from './dsl';

export const generalist: BotDef = {
  id: 'generalist',
  name: 'Balanced generalist',
  summary:
    'Pulse → Sniper → Missile → Arc/Cryo → Laser/Drone; detection by r22, plated by r28, boss by r40, air by r45',
  hero: 'commander-rook',
  research: 'logistics',
  goals: [
    have(P, 2),
    have(P, 2, [1, 0]),
    have(R, 1),
    hero(),
    have(P, 2, [2, 0]),
    have(R, 1, [1, 0]),
    have(M, 1),
    have(R, 1, [2, 0], { due: 22, tag: 'detection' }),
    have(A, 1, [0, 1], { due: 22, tag: 'detection-2' }),
    have(M, 1, [2, 0], { due: 28, tag: 'plated' }),
    have(P, 3, [2, 0]),
    have(C, 1),
    have(A, 1, [1, 1]),
    have(M, 1, [2, 2]),
    have(R, 2, [2, 1]),
    have(A, 2, [1, 1]),
    have(R, 1, [3, 2], { due: 40, tag: 'boss' }),
    have(M, 2, [2, 2]),
    have(L, 1, [2, 1]),
    have(D, 1, [2, 0], { due: 45, tag: 'air' }),
    have(M, 1, [3, 2]),
    have(A, 1, [3, 2]),
    have(R, 1, [4, 2]),
    have(M, 1, [4, 2]),
    have(L, 1, [3, 2]),
    have(D, 2, [2, 2]),
  ],
  repeat: [
    have(A, 2, [2, 2]),
    have(M, 2, [2, 2]),
    have(R, 2, [2, 2]),
    have(L, 1, [3, 2]),
    have(A, 1, [3, 2]),
  ],
};
