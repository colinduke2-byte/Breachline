/**
 * P6-60 bot: a path C fire build. Missile Batteries on Napalm (path C: burning blasts, then
 * Napalm Canisters at C3), Inferno Projectors on Napalm Spray (path C: lobbed napalm) and a
 * Scatter Node on Shrapnel (path C: fragments + burn), all x-2 on Reach / Torch / Long Shards
 * as the secondary path. A Rail Sniper covers camo (A2 by r22) and bosses (Deadeye), two Pulses
 * the early air, a Drone Bay the late air. Late: Hellfire Rain (Missile C5) and Hellfield
 * (Inferno C5).
 * Default loadout: Commander Rook and the `ordnance` research preset.
 */
import type { BotDef } from '../types';
import { D, I, M, P, R, S, have, hero } from './dsl';

export const napalm: BotDef = {
  id: 'napalm',
  name: 'Napalm fire (path C)',
  summary:
    'Pulse (air by r17) → Napalm Missiles 0-2-x → Napalm Infernos (plated by r28) → Shrapnel Scatter; Sniper camo by r22, Deadeye by r40, Drone + 4 Pulses air by r52; Hellfire Rain + Hellfield late',
  hero: 'commander-rook',
  research: 'ordnance',
  goals: [
    have(P, 2),
    have(P, 2, [1, 0]),
    have(M, 1),
    have(M, 1, [0, 1, 1]),
    have(R, 1),
    hero(),
    have(P, 2, [2, 0], { due: 17, tag: 'air-early' }),
    have(M, 1, [0, 2, 2]),
    have(R, 1, [2, 0], { due: 22, tag: 'detection' }),
    have(I, 1, [0, 1, 2], { due: 28, tag: 'plated' }),
    have(S, 1, [0, 2, 2]),
    have(M, 2, [0, 2, 2]),
    have(I, 1, [0, 2, 3]),
    have(M, 1, [0, 2, 3]),
    have(R, 1, [3, 2], { due: 40, tag: 'boss' }),
    have(S, 2, [0, 2, 3]),
    have(I, 2, [0, 2, 3]),
    have(M, 1, [0, 2, 4]),
    have(D, 1, [2, 0], { due: 48, tag: 'air' }),
    have(P, 4, [2, 2], { due: 52, tag: 'air-2' }),
    have(M, 1, [0, 2, 5], { minRound: 46, tag: 't5' }), // G6: right after the deadlines (banks from minRound)
    have(R, 1, [4, 2]),
    have(I, 1, [0, 2, 4]),
    have(M, 3, [0, 2, 3]),
    have(S, 1, [0, 2, 4]),
    have(D, 1, [2, 2]),
    have(I, 1, [0, 2, 5], { minRound: 58, tag: 't5-2' }),
  ],
  repeat: [have(M, 2, [0, 2, 3]), have(I, 1, [0, 2, 3]), have(R, 1, [2, 2]), have(S, 1, [0, 2, 3])],
};
