/**
 * Tiny builders for bot definitions, so a bot file reads like a build order.
 *
 *   have('pulse-turret', 3, [2, 0])                 3 Pulse Turrets, the first 3 at least 2/0
 *   have('rail-sniper', 1, [2, 0], { due: 22, tag: 'detection' })   deadline + milestone
 *   have('laser-lance', 1, [2, 3], { from: 1 })     the SECOND Laser at 2/3 (first one free)
 *   hero()                                          place the run's hero (no-op without one)
 *   have('rail-sniper', 1, [5, 2, 0], { minRound: 60, tag: 't5' })   P6-60: a T5 ultimate, saved
 *                                                   for from r60 on (skipped before that)
 *   have('pulse-turret', 1, [2, 0, 3], { from: 3 })  P6-60: path C (3-path towers: [A, B, C])
 */
import type { Goal, TierPair } from '../types';

export const P = 'pulse-turret';
export const S = 'scatter-node';
export const R = 'rail-sniper';
export const M = 'missile-battery';
export const C = 'cryo-emitter';
export const A = 'arc-coil';
export const D = 'drone-bay';
export const O = 'ore-extractor';
export const L = 'laser-lance';
// P5-60: Wave 5 towers
export const G = 'gravity-well';
export const RA = 'radar';
export const I = 'inferno';

export function have(
  tower: string,
  count: number,
  tiers: TierPair = [0, 0],
  extra: { due?: number; tag?: string; from?: number; minRound?: number; support?: boolean } = {},
): Goal {
  return { kind: 'have', tower, count, tiers, ...extra };
}

export function hero(extra: { due?: number; tag?: string } = {}): Goal {
  return { kind: 'hero', ...extra };
}
