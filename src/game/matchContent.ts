/**
 * Builds the validated content bundle for a match from a raw bundle plus game-layer overrides.
 * Pure (no Phaser, no DOM): unit-tested in tests/game/matchContent.test.ts.
 *
 * Overrides are applied to a COPY of the input; the data files are never edited:
 * - `finalRound`: Phase 1 ships 10 authored rounds while Medium's `finalRound` is 60, so the
 *   match would never be winnable. `'authored'` caps every difficulty at the authored count.
 * - `stressUnits` (dev, `?stress=N`): replaces round 1 with N tightly spaced units, for the
 *   frame-time check (PLAN §2.5 perf sanity).
 */
import type { GameContent, GameContentInput, RoundDef } from '@data/schemas';
import { loadContent } from '@data/validate';

export interface MatchContentOptions {
  finalRound?: 'authored' | 'data' | number;
  /** Dev only: round 1 becomes `stressUnits` units of the last (strongest) unit type. */
  stressUnits?: number;
}

/** Seconds between stress-round spawns (dense enough for ~300 units on screen). */
const STRESS_SPACING = 0.03;

export function buildMatchContent(
  base: GameContentInput,
  opts: MatchContentOptions = {},
): GameContent {
  const roundSets = (base.roundSets ?? []).map((set) => {
    const stress = opts.stressUnits ?? 0;
    if (stress <= 0) return set;
    const units = base.units ?? [];
    const unit = units[units.length - 1]?.id;
    if (!unit) return set;
    const r1: RoundDef = {
      round: 1,
      groups: [
        {
          unit,
          count: Math.floor(stress),
          spacing: STRESS_SPACING,
          delay: 0,
          modifiers: [],
          lane: 'auto',
        },
      ],
    };
    return { ...set, rounds: [r1, ...set.rounds.slice(1)] };
  });

  const mode = opts.finalRound ?? 'data';
  const difficulties = (base.difficulties ?? []).map((d) => {
    if (mode === 'data') return d;
    const set = roundSets.find((s) => s.id === d.roundSet);
    const authored = set ? set.rounds.length : d.finalRound;
    const cap = mode === 'authored' ? authored : Math.max(1, Math.floor(mode));
    return { ...d, finalRound: Math.min(d.finalRound, cap) };
  });

  return loadContent({ ...base, roundSets, difficulties }, { partial: true });
}
