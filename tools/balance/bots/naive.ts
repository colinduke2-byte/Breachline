/**
 * CONTROL bot: no counters. Pulse + Scatter on their rate paths only: no camo detection, no
 * Plated answer (no AP Rounds, no Plasma Ring, no Missile). It exists to prove the hard counters
 * bite: on Hard it should die around r30.
 */
import type { BotDef } from '../types';
import { P, S, have, hero } from './dsl';

export const naive: BotDef = {
  id: 'naive',
  name: 'Naive (no counters)',
  summary: 'Pulse + Scatter, rate upgrades only; never buys camo detection or a Plated answer',
  hero: null,
  research: 'none',
  control: true,
  goals: [
    have(P, 2),
    have(P, 2, [1, 0]),
    have(S, 1),
    hero(),
    have(P, 3, [2, 0]),
    have(S, 2, [2, 0]),
    have(P, 4, [2, 0]),
    have(P, 2, [3, 0]),
    have(S, 3, [2, 0]),
    have(P, 1, [4, 0]),
  ],
  repeat: [have(P, 2, [3, 0]), have(S, 1, [2, 0]), have(P, 1, [4, 0])],
};
