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
import {
  dailyAvailOf,
  dailyFor,
  dailySeed,
  parseDailyId,
  withDailyChallenge,
} from '@data/modes/daily'; // P5-58
import { LAB_TUNING, labNodes } from '@data/labs'; // P5-63
import { createRoundGenerator } from '@data/roundgen';
import type { GameContent, GameContentInput, RoundDef } from '@data/schemas';
import { loadContent } from '@data/validate';
import type { MatchSaveConfig } from '@meta/matchSave';
import type { MetaWorldInputs } from '@meta/worldInputs';
import type { GameMode, WorldConfig } from '@sim/world';

/** What the menus hand to the Game scene (P2-23); P3-34 adds Challenges. */
export type MatchMode = GameMode;

export interface MatchConfig {
  mapId: string;
  difficultyId: string;
  mode: MatchMode;
  /** P3-34: the Challenge being played (mode 'challenge'; `difficultyId` is its difficulty). */
  challengeId?: string;
  /** P3-34 Loadout pick: a hero id, null = No hero, absent = any hero (dev / direct start). */
  heroId?: string | null;
  /** P3-34 Loadout pick: Support Drops brought, id -> count. Absent = everything owned. */
  drops?: Record<string, number>;
  /**
   * P5-63 Loadout toggle "Labs: on/off". Absent = on (where the mode allows Labs, see
   * `labsEnabled`). Not stored in the match save (a resumed match keeps its Labs through the
   * saved research ids); a Restart after Continue uses the default.
   */
  labs?: boolean;
}

/**
 * P5-63: do Tower Labs apply to this match? The mode must allow them (`LAB_TUNING.modes`:
 * Standard yes; Challenges, so the Daily too, no, unless the Challenge is in
 * `LAB_TUNING.challengeAllowList`; Sandbox no) and the Loadout toggle must not be off. The
 * balance runner never calls this, so its `none` loadout means Labs off.
 */
export function labsEnabled(
  cfg: Readonly<Pick<MatchConfig, 'mode' | 'challengeId' | 'labs'>>,
): boolean {
  if (cfg.labs === false) return false;
  if (cfg.mode === 'challenge') {
    return (
      LAB_TUNING.modes.challenge ||
      (cfg.challengeId !== undefined && LAB_TUNING.challengeAllowList.includes(cfg.challengeId))
    );
  }
  return LAB_TUNING.modes[cfg.mode];
}

/**
 * Applies the Loadout to the profile's world inputs: the Support Drops brought (never more than
 * owned) and the hero pick (`MetaWorldInputs.hero`, stored in the match save). Sandbox inputs
 * stay `{}`.
 */
export function withLoadoutInputs(
  inputs: Readonly<MetaWorldInputs>,
  cfg: Readonly<MatchConfig>,
): MetaWorldInputs {
  if (cfg.mode === 'sandbox') return { ...inputs };
  const out: MetaWorldInputs = { ...inputs };
  if (cfg.drops && inputs.supportDropInventory) {
    const inv: Record<string, number> = {};
    for (const [id, owned] of Object.entries(inputs.supportDropInventory)) {
      const n = Math.min(owned, Math.floor(cfg.drops[id] ?? 0));
      if (n > 0) inv[id] = n;
    }
    out.supportDropInventory = inv;
  }
  // No pick (direct start, `?scene=game`) = no hero: omitting `hero` would offer every hero card.
  out.hero = cfg.heroId ?? null;
  return out;
}

/**
 * A saved match's config back into a `MatchConfig`, Loadout included (G3 F3), so Restart after
 * Continue starts the same hero and drops. Saves written before G3 have no `heroId` / `drops` in
 * the config: the hero falls back to the saved `inputs.hero` (none = No hero) and the drops to the
 * saved inventory (which is exactly what was brought).
 */
export function matchConfigFromSave(
  c: MatchSaveConfig,
  inputs: Readonly<MetaWorldInputs> = {},
): MatchConfig {
  const drops = c.drops ?? inputs.supportDropInventory;
  return {
    mapId: c.mapId,
    difficultyId: c.difficultyId,
    mode: c.mode,
    ...(c.challengeId !== undefined ? { challengeId: c.challengeId } : {}),
    ...(c.mode !== 'sandbox'
      ? { heroId: c.heroId !== undefined ? c.heroId : (inputs.hero ?? null) }
      : {}),
    ...(c.mode !== 'sandbox' && drops ? { drops: { ...drops } } : {}),
  };
}

/** The part of a `MatchConfig` stored in a match save (`MatchSaveConfig`). JSON-safe. */
export function saveConfigOf(cfg: Readonly<MatchConfig>): MatchSaveConfig {
  return {
    mapId: cfg.mapId,
    difficultyId: cfg.difficultyId,
    mode: cfg.mode,
    ...(cfg.challengeId !== undefined ? { challengeId: cfg.challengeId } : {}),
    ...(cfg.heroId !== undefined ? { heroId: cfg.heroId } : {}),
    ...(cfg.drops !== undefined ? { drops: { ...cfg.drops } } : {}),
  };
}

export const DEFAULT_MATCH_CONFIG: Readonly<MatchConfig> = {
  mapId: 'dustfall-mine',
  difficultyId: 'medium',
  mode: 'standard',
};

/**
 * Query flags that skip the menus and start a match directly (dev tools, e2e, deep links):
 * `scene=game`, `seed`, `stress`, `debug`, `touch`, `map`, `difficulty`, `mode`, `challenge`, `hero` (dev: a hero id).
 */
const DIRECT_FLAGS = [
  'seed',
  'stress',
  'debug',
  'touch',
  'map',
  'difficulty',
  'mode',
  'challenge',
  'hero',
];

export function startsDirectly(params: URLSearchParams): boolean {
  return params.get('scene') === 'game' || DIRECT_FLAGS.some((k) => params.has(k));
}

/**
 * `?map=&difficulty=&mode=&challenge=` (dev switches / deep links). Unknown values fall back to
 * `base`. A known `challenge` id wins: mode 'challenge' on that challenge's difficulty.
 */
export function matchConfigFromParams(
  params: URLSearchParams,
  content: Pick<GameContentInput, 'maps' | 'difficulties' | 'challenges' | 'heroes'>,
  base: Readonly<MatchConfig> = DEFAULT_MATCH_CONFIG,
): MatchConfig {
  const map = params.get('map');
  const diff = params.get('difficulty');
  const mode = params.get('mode');
  const challenge = (content.challenges ?? []).find((c) => c.id === params.get('challenge'));
  const heroParam = params.get('hero');
  const heroId = (content.heroes ?? []).find((h) => h.id === heroParam)?.id;
  const mapId = map && (content.maps ?? []).some((m) => m.id === map) ? map : base.mapId;
  if (challenge)
    return {
      mapId,
      difficultyId: challenge.difficulty,
      mode: 'challenge',
      challengeId: challenge.id,
      ...(heroId ? { heroId } : {}),
    };
  return {
    mapId,
    ...(heroId ? { heroId } : {}),
    difficultyId:
      diff && (content.difficulties ?? []).some((d) => d.id === diff) ? diff : base.difficultyId,
    mode:
      mode === 'sandbox' || mode === 'standard'
        ? mode
        : base.mode === 'challenge'
          ? 'standard'
          : base.mode,
  };
}

// ── P5-58: Daily Challenge hooks (P5-41) ────────────────────────────────────────────────────

/**
 * `matchConfigFromParams` that also resolves `?challenge=daily-YYYY-MM-DD`: the day's challenge
 * is generated into the content first (`withDailyChallenge`), and it plays on the day's map
 * unless `&map=` says otherwise. Any other params behave exactly like `matchConfigFromParams`.
 */
export function matchConfigFromParamsWithDaily(
  params: URLSearchParams,
  base: GameContentInput,
): MatchConfig {
  const id = params.get('challenge') ?? undefined;
  const content = withDailyChallenge(base, id);
  const cfg = matchConfigFromParams(params, content);
  const key = parseDailyId(cfg.challengeId);
  if (key !== null && !params.has('map')) cfg.mapId = dailyFor(key, dailyAvailOf(base)).mapId;
  return cfg;
}

/** The raw bundle a match on `cfg` needs: `base` plus the day's challenge for a Daily. */
export const contentForMatch = (base: GameContentInput, cfg: Readonly<MatchConfig>) =>
  withDailyChallenge(base, cfg.challengeId);

/**
 * The fixed seed of a Daily match (`dailySeed`, the same for everyone that day), or null for any
 * other match. A Daily never moves to a new seed on Restart (same day = same match); an explicit
 * `?seed=` still wins (the caller checks it first).
 */
export function dailySeedOf(cfg: Readonly<MatchConfig>): number | null {
  const key = parseDailyId(cfg.challengeId);
  return key === null ? null : dailySeed(key);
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
    content: withLabNodes(content), // P5-63
    mapId: cfg.mapId,
    difficultyId: cfg.difficultyId,
    mode: cfg.mode,
    ...(cfg.challengeId !== undefined ? { challenge: cfg.challengeId } : {}),
    roundGenerator: createRoundGenerator(content.units),
    ...(cfg.mode === 'sandbox' ? { rules: { infiniteCash: true, infiniteLives: true } } : {}),
    ...extra,
  };
}

/**
 * P5-63: the content with the Tower Lab level nodes appended to `research` (always, so the content
 * hash does not depend on the Labs toggle; only the ids listed in `WorldConfig.research` apply).
 * Nodes for towers the bundle lacks are skipped (partial bundles in tests).
 */
export function withLabNodes(content: GameContent): GameContent {
  const towers = new Set(content.towers.map((t) => t.id));
  const have = new Set(content.research.map((n) => n.id));
  const extra = labNodes.filter(
    (n) =>
      !have.has(n.id) &&
      n.effects.every(
        (e) =>
          e.effect !== 'towerBuff' || (e.selector.towerIds ?? []).every((id) => towers.has(id)),
      ),
  );
  return extra.length === 0 ? content : { ...content, research: [...content.research, ...extra] };
}

export interface MatchContentOptions {
  finalRound?: 'authored' | 'data' | number;
  /**
   * Dev only: round 1 becomes `stressUnits` units of the last non-boss unit type (P4-02: the
   * roster now ends with the bosses, and 1,500 Titans is not a swarm).
   */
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
    const unit = [...units].reverse().find((u) => !u.boss)?.id;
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
    const finalRound = Math.min(d.finalRound, cap);
    // lateScaling must start below finalRound (schema); a dev cap below it means it never applies.
    if (d.lateScaling && d.lateScaling.fromRound >= finalRound) {
      const { lateScaling: _unused, ...rest } = d;
      return { ...rest, finalRound };
    }
    return { ...d, finalRound };
  });

  return loadContent({ ...base, roundSets, difficulties }, { partial: true });
}
