/**
 * Builds the validated content bundle for a match from a raw bundle plus game-layer overrides.
 * Pure (no Phaser, no DOM): unit-tested in tests/game/matchContent.test.ts.
 *
 * Overrides are applied to a COPY of the input; the data files are never edited:
 * - `finalRound`: a dev override. `'authored'` caps every difficulty at the authored round count;
 *   the default `'data'` keeps each difficulty's own `finalRound` (40/60/80, P2-23): rounds past
 *   the authored set come from the freeplay generator (`worldConfigFor`).
 * - `stressUnits` (dev, `?stress=N`): replaces round 1 with N tightly spaced units, for the
 *   frame-time check (PLAN §2.5 perf sanity).
 */
import { createRoundGenerator } from '@data/roundgen';
import type { GameContent, GameContentInput, RoundDef } from '@data/schemas';
import { loadContent } from '@data/validate';
import type { GameMode, WorldConfig } from '@sim/world';

/** What the menus hand to the Game scene (P2-23). Challenges arrive in Phase 3. */
export type MatchMode = Extract<GameMode, 'standard' | 'sandbox'>;

export interface MatchConfig {
  mapId: string;
  difficultyId: string;
  mode: MatchMode;
}

export const DEFAULT_MATCH_CONFIG: Readonly<MatchConfig> = {
  mapId: 'dustfall-mine',
  difficultyId: 'medium',
  mode: 'standard',
};

/**
 * Query flags that skip the menus and start a match directly (dev tools, e2e, deep links):
 * `scene=game`, `seed`, `stress`, `debug`, `touch`, `map`, `difficulty`, `mode`.
 */
const DIRECT_FLAGS = ['seed', 'stress', 'debug', 'touch', 'map', 'difficulty', 'mode'];

export function startsDirectly(params: URLSearchParams): boolean {
  return params.get('scene') === 'game' || DIRECT_FLAGS.some((k) => params.has(k));
}

/** `?map=&difficulty=&mode=` (dev switches / deep links). Unknown values fall back to `base`. */
export function matchConfigFromParams(
  params: URLSearchParams,
  content: Pick<GameContentInput, 'maps' | 'difficulties'>,
  base: Readonly<MatchConfig> = DEFAULT_MATCH_CONFIG,
): MatchConfig {
  const map = params.get('map');
  const diff = params.get('difficulty');
  const mode = params.get('mode');
  return {
    mapId: map && (content.maps ?? []).some((m) => m.id === map) ? map : base.mapId,
    difficultyId:
      diff && (content.difficulties ?? []).some((d) => d.id === diff) ? diff : base.difficultyId,
    mode: mode === 'sandbox' || mode === 'standard' ? mode : base.mode,
  };
}

/**
 * The `createWorld` config for a match: the mode, the freeplay round generator (the world asks
 * it only for rounds past the authored set, so Standard reaches its real final round and
 * Freeplay continues past it) and, in Sandbox, infinite cash and lives via the world's rule
 * modifiers (no sim change needed).
 *
 * P3-01: `extra` carries the meta inputs, `worldInputsFor(profile, content, mode, settings)`
 * from src/meta/worldInputs.ts (unlocks + tower XP, research, Support Drop inventory). Omitted =
 * the sim default (everything unlocked), which tests and dev tools rely on.
 */
export function worldConfigFor(
  content: GameContent,
  cfg: Readonly<MatchConfig>,
  extra: Partial<WorldConfig> = {},
): WorldConfig {
  return {
    content,
    mapId: cfg.mapId,
    difficultyId: cfg.difficultyId,
    mode: cfg.mode,
    roundGenerator: createRoundGenerator(content.units),
    ...(cfg.mode === 'sandbox' ? { rules: { infiniteCash: true, infiniteLives: true } } : {}),
    ...extra,
  };
}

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
