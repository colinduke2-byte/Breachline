/** Synthetic MatchResult builder for the analysis tests (P4-01). */
import type { MatchResult, MatchSpec, RoundStat } from '../../tools/balance/types';

export function fakeResult(
  over: Partial<MatchSpec> & {
    /** Lives lost per round, index 0 = round 1. The run ends after the last entry. */
    losses: number[];
    won?: boolean;
    damage?: Record<string, number>;
    placed?: Record<string, number>;
    startLives?: number;
    finalRound?: number;
  },
): MatchResult {
  const startLives = over.startLives ?? 100;
  const finalRound = over.finalRound ?? 80;
  const spec: MatchSpec = {
    map: over.map ?? 'm',
    difficulty: over.difficulty ?? 'hard',
    bot: over.bot ?? 'b',
    seed: over.seed ?? 1,
    rounds: over.rounds ?? [1, 80],
    hero: null,
    research: [],
    loadout: over.loadout ?? 'none',
  };
  let lives = startLives;
  const rounds: RoundStat[] = over.losses.map((l, i) => {
    lives = Math.max(0, lives - l);
    return { round: i + 1, livesLost: l, lives, cash: 0, worth: 1000 * (i + 1), peakUnits: 10 };
  });
  const won = over.won ?? false;
  return {
    spec,
    reached: rounds.length,
    won,
    lost: !won && lives <= 0,
    startLives,
    finalLives: lives,
    finalRound,
    rounds,
    damage: over.damage ?? { 'pulse-turret': 1 },
    placed: over.placed ?? { 'pulse-turret': 1 },
    maxTiers: {},
    leaksByLane: { 'ground-0': startLives - lives },
    heat: { 'ground-0': [10, 5, 1, 0, 0, 0, 0, 0, 0, 0] },
    milestones: {},
    notes: [],
    abilities: {},
    hash: 'x',
    ms: 1,
    cpuMs: 1,
    simSeconds: 600,
  };
}

/** n rounds of zero loss. */
export const clean = (n: number): number[] => Array.from({ length: n }, () => 0);
