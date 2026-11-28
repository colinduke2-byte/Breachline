/**
 * In-progress match saves (PLAN §2.6 "a closed tab resumes"). One slot: the latest round-end
 * snapshot of the current match (build phase; in Nonstop the chained round that already started,
 * restored paused), written at every round end.
 *
 * A save holds everything needed to rebuild the identical world:
 *   createWorld(worldConfigFor(content, save.config, save.inputs), save.snapshot.seed)
 *   world.restore(save.snapshot)
 * plus the session's meta progress since the last award (`progress`), so tower XP and the
 * already-paid win of a Freeplay run survive a resume.
 *
 * Versions: `MATCH_SAVE_VERSION` is this record's format; the world snapshot has its own
 * `SNAPSHOT_VERSION` (src/sim/constants.ts, currently 5). World snapshots are NOT migrated: a save
 * whose snapshot is from another version, or from other content (`contentHash`), is discarded
 * with a notice (`MATCH_DISCARD_TEXT`), never a crash.
 */
import { z } from 'zod';
import { SNAPSHOT_VERSION } from '@sim/constants';
import type { GameMode, World, WorldSnapshot } from '@sim/world';
import type { MetaWorldInputs } from './worldInputs';

export const MATCH_SAVE_VERSION = 1;

export interface MatchSaveConfig {
  mapId: string;
  difficultyId: string;
  mode: GameMode;
  challengeId?: string;
  /**
   * G3 F3: the Loadout pick, so Restart after Continue starts the same loadout. Hero id, null =
   * No hero; absent in saves written before G3 (`matchConfigFromSave` falls back to `inputs.hero`).
   */
  heroId?: string | null;
  /** G3 F3: Support Drops brought (id -> count). Absent in pre-G3 saves (fallback: the inventory). */
  drops?: Record<string, number>;
}

/** Session progress not yet paid into the profile (see MatchSession). */
export interface MatchProgress {
  /** The win was already paid (a Freeplay run continues). */
  awarded: boolean;
  /** Layers popped per tower type since the last award. */
  pops: Record<string, number>;
  /** Economy $ per tower type since the last award. */
  cash: Record<string, number>;
  /** Support Drops already removed from the inventory (per id). */
  dropsConsumed: Record<string, number>;
}

export interface MatchSave {
  version: typeof MATCH_SAVE_VERSION;
  /**
   * G3 F4: a stable id of this match (kept across resumes, new on Restart). The award of a match
   * is recorded in `Profile.paidAwards` under `awardToken(matchId, ...)`, so replaying the final
   * round from a save that outlived its award can't pay twice. Absent in pre-G3 saves.
   */
  matchId?: string;
  /** ms since epoch. */
  savedAt: number;
  config: MatchSaveConfig;
  /** For the menu's "Continue match (Map, Round N)" without loading content. */
  label: { mapName: string; round: number };
  inputs: MetaWorldInputs;
  progress: MatchProgress;
  snapshot: WorldSnapshot;
}

const Count = z.record(z.string(), z.number().int().min(0));

const MatchSaveShape = z.object({
  version: z.literal(MATCH_SAVE_VERSION),
  matchId: z.string().min(1).optional(),
  savedAt: z.number(),
  config: z.object({
    mapId: z.string().min(1),
    difficultyId: z.string().min(1),
    mode: z.enum(['standard', 'sandbox', 'challenge']),
    challengeId: z.string().optional(),
    heroId: z.string().nullable().optional(),
    drops: Count.optional(),
  }),
  label: z.object({ mapName: z.string(), round: z.number().int().min(0) }),
  inputs: z.object({
    unlocks: z
      .object({ unlockAll: z.boolean(), playerLevel: z.number().int(), towerXp: Count })
      .optional(),
    research: z.array(z.string()).optional(),
    supportDropInventory: Count.optional(),
    hero: z.string().nullable().optional(),
  }),
  progress: z.object({
    awarded: z.boolean(),
    pops: Count,
    cash: Count,
    dropsConsumed: Count,
  }),
  // The world snapshot is opaque here: `world.restore` validates it.
  snapshot: z.looseObject({ v: z.number(), seed: z.number(), contentHash: z.string() }),
});

export type MatchDiscardReason = 'invalid' | 'outdated' | 'content' | 'restoreFailed';

/** Toast text for a discarded save. */
export const MATCH_DISCARD_TEXT: Readonly<Record<MatchDiscardReason, string>> = {
  invalid: 'Your saved match was damaged and could not be resumed.',
  outdated: 'Your saved match is from an older version and could not be resumed.',
  content: 'The game was updated since your saved match, so it could not be resumed.',
  restoreFailed: 'Your saved match could not be resumed.',
};

export type MatchSaveCheck =
  { ok: true; save: MatchSave } | { ok: false; reason: MatchDiscardReason };

/**
 * Validate a stored save (parsed JSON). Never throws. Returns the PARSED value (G3 F3): every
 * field the game reads must be in `MatchSaveShape`, or it is stripped here. The world snapshot is
 * passed through whole (`world.restore` validates it).
 */
export function checkMatchSave(raw: unknown): MatchSaveCheck {
  const o = raw as { version?: unknown; snapshot?: { v?: unknown } } | null;
  if (typeof o !== 'object' || o === null) return { ok: false, reason: 'invalid' };
  if (o.version !== MATCH_SAVE_VERSION) return { ok: false, reason: 'outdated' };
  if (typeof o.snapshot?.v === 'number' && o.snapshot.v !== SNAPSHOT_VERSION)
    return { ok: false, reason: 'outdated' };
  const p = MatchSaveShape.safeParse(raw);
  if (!p.success) return { ok: false, reason: 'invalid' };
  return { ok: true, save: p.data as unknown as MatchSave };
}

export type RestoreResult = { ok: true; world: World } | { ok: false; reason: MatchDiscardReason };

/**
 * Rebuild a saved match. `makeWorld(seed)` must create the world from the save's config and
 * inputs (`worldConfigFor(content, save.config, save.inputs)`). Never throws.
 */
export function restoreMatch(save: MatchSave, makeWorld: (seed: number) => World): RestoreResult {
  let world: World;
  try {
    world = makeWorld(save.snapshot.seed);
  } catch {
    return { ok: false, reason: 'restoreFailed' };
  }
  if (world.content.contentHash !== save.snapshot.contentHash)
    return { ok: false, reason: 'content' };
  try {
    world.restore(save.snapshot);
  } catch {
    return { ok: false, reason: 'restoreFailed' };
  }
  return { ok: true, world };
}

export const emptyProgress = (): MatchProgress => ({
  awarded: false,
  pops: {},
  cash: {},
  dropsConsumed: {},
});
