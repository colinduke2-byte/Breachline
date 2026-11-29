/**
 * P5-60 bot: a Wave 5 control build. Inferno Projectors melt the ground swarm (energy, so they
 * also answer Plated), Gravity Wells drag it back through the flames, a Radar Array reveals camo
 * for every tower (the detection deadline), and Rail Snipers cover air and bosses, with a Drone Bay
 * for the late air rounds (r54). Late it adds the Meltdown Lance (Inferno B4, x3 against bosses)
 * and Event Horizon (Gravity A4).
 * Default loadout: Juno (pierce aura on the Infernos) and the `field` research preset.
 */
import type { BotDef } from '../types';
import { D, G, I, P, R, RA, have, hero } from './dsl';

export const furnace: BotDef = {
  id: 'furnace',
  name: 'Inferno + Gravity control',
  summary:
    'Pulse (air by r17) → Inferno → Gravity Well → Sniper; Radar for detection by r22, Inferno for plated by r28, Sniper A3 by r40 + Meltdown Lance for bosses, Drone Bay for the late air',
  hero: 'juno',
  research: 'field',
  goals: [
    have(P, 2),
    have(P, 2, [1, 0]),
    have(I, 1),
    have(R, 1),
    have(P, 2, [2, 0], { due: 17, tag: 'air-early' }),
    have(I, 1, [1, 1]),
    have(G, 1),
    hero(),
    have(R, 1, [1, 0]),
    have(I, 2, [1, 1]),
    have(RA, 1, [0, 0], { due: 22, tag: 'detection' }),
    have(R, 1, [2, 0]),
    have(I, 2, [2, 2], { due: 28, tag: 'plated' }),
    have(R, 2, [2, 1]),
    have(R, 1, [3, 2], { due: 40, tag: 'boss' }),
    have(G, 1, [0, 2]),
    have(RA, 1, [0, 2]),
    have(I, 3, [2, 2]),
    have(I, 1, [2, 3]),
    have(D, 1, [2, 0], { due: 48, tag: 'air' }),
    have(R, 2, [2, 2]),
    have(RA, 1, [2, 3]),
    have(I, 1, [2, 4]),
    have(D, 1, [2, 2]),
    have(R, 1, [4, 2]),
    have(G, 1, [4, 2]),
    have(I, 1, [4, 2], { from: 1 }),
    // P6-60: a Tidal Engine Gravity Well (C3), a Napalm Spray Inferno (C4), Starbeam (B5) late
    have(G, 1, [2, 0, 3], { from: 1 }),
    have(I, 1, [2, 0, 4], { from: 3 }),
    have(I, 1, [2, 5, 0], { minRound: 46, tag: 't5' }), // G6: kept last (earlier cost this bot its Medium/Hard wins)
    have(G, 1, [5, 2, 0], { minRound: 58, tag: 't5-2' }), // G6: a Gravity T5 (Collapse Core)
  ],
  repeat: [have(I, 2, [2, 3]), have(R, 2, [2, 2]), have(G, 1, [3, 2]), have(RA, 1, [2, 2])],
};
