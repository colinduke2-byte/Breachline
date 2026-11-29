/**
 * P6-60 bot: a path C build. Rail Snipers on Marksman Corps (path C: ricochet chains, then the
 * Corps Volley vulnerable mark) keep Full Metal + Thermal Scope (A2) for Plated and camo, so every
 * Sniper is 2-0-x. Pulse Turrets on Support Uplink (path C: rate aura, camo for linked towers at
 * C3) are placed beside the army (support placement) and feed it, on Overclock (A2) so they shoot
 * too. Missile Batteries take the ground crowds. One A-path Sniper (3-2-0 by r40,
 * Deadeye later) for bosses.
 * Late: Ricochet Storm (Sniper C5) and Command Nexus (Pulse C5, a global rate aura).
 * Default loadout: Juno (her aura on the Snipers) and the `kinetic` research preset.
 */
import type { BotDef } from '../types';
import { M, P, R, have, hero } from './dsl';

export const uplink: BotDef = {
  id: 'uplink',
  name: 'Uplink + Marksman Corps',
  summary:
    'Pulse (air by r17) → Snipers 2-0-x (ricochet, camo by r22) → Uplink Pulses 2-0-x beside them (C3 by r30) → Missiles; Penetrator by r40, Deadeye; Ricochet Storm + Command Nexus late',
  hero: 'juno',
  research: 'kinetic',
  goals: [
    have(P, 2),
    have(R, 1),
    have(P, 2, [1, 0]),
    have(R, 1, [1, 0, 1]),
    have(P, 2, [2, 0], { due: 17, tag: 'air-early' }),
    hero(),
    have(R, 2, [1, 0, 1]),
    have(R, 1, [2, 0, 1], { due: 22, tag: 'detection' }),
    have(P, 1, [0, 0, 2], { from: 2, support: true }),
    have(R, 3, [2, 0, 2]),
    have(P, 1, [2, 0, 3], { from: 2, due: 30, tag: 'uplink' }),
    have(M, 1, [2, 2, 0]),
    have(R, 3, [2, 0, 3]),
    have(R, 1, [3, 2, 0], { from: 3, due: 40, tag: 'boss' }),
    have(R, 1, [2, 0, 5], { minRound: 46, tag: 't5' }), // G6: right after the deadlines (banks from minRound)
    have(P, 2, [2, 0, 3], { from: 2, support: true }),
    have(M, 2, [2, 2, 0]),
    have(R, 2, [2, 0, 4]),
    have(R, 4, [2, 0, 3]),
    have(M, 3, [2, 2, 0]),
    have(P, 1, [2, 0, 4], { from: 2 }),
    have(M, 1, [3, 2, 0]),
    have(R, 1, [4, 2, 0], { from: 3 }),
    have(P, 1, [2, 0, 5], { from: 2, minRound: 58, tag: 't5-2' }),
  ],
  repeat: [
    have(R, 1, [2, 0, 3]),
    have(P, 1, [2, 0, 3], { from: 2, support: true }),
    have(M, 2, [2, 2, 0]),
    have(M, 1, [3, 2, 0]),
    have(R, 1, [2, 0, 4]),
  ],
};
