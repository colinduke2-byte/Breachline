/**
 * G5 F2 / F5: the Shard-bearing state that lives IN the Profile (Tower Lab levels, unlocked
 * achievements, the daily crate's claim state), its accessors, and the one-time fold of the old
 * per-device copies into it. Pure (no storage, no clock), except the explicit source binding at
 * the bottom.
 *
 * The split, and why:
 * - Profile (src/data/schemas.ts `ProfileSchema.labs / achievements / daily`): anything that
 *   paid or cost Shards. It travels with the Shards (mirror, save codes, replace-import), so a
 *   Lab can't be kept while its Shards are restored, and an achievement or a crate can't pay
 *   twice on another device.
 * - Per device (src/meta/extras.ts, src/meta/modeRecords.ts): lifetime stats, the Bestiary's seen
 *   list and the mode boards. No currency value, so losing or duplicating them is harmless.
 *   `Extras.daily` / `Extras.achievements` stay in that record only as a display echo written by
 *   older call sites; readers get the profile's values through `withProfileState`.
 *
 * Reading: always through `profileLabs` / `profileAchievements` / `profileDaily` (an absent
 * field = nothing yet). Writing: `withLabs` / `withAchievements` / `withDaily` return a new
 * profile; commit it like any other profile change.
 *
 *   const levels = profileLabs(meta.profile);
 *   meta.commit(withDaily(profile, nextDaily));
 */
import type { Extras, DailyState } from './extras';
import { mergeLabLevels, sanitizeLabLevels, type LabLevels } from './labs';
import type { Profile } from './schema';

export const EMPTY_DAILY: Readonly<DailyState> = Object.freeze({
  lastClaim: '',
  streak: 0,
  boostMatches: 0,
});

const EMPTY: Readonly<Record<string, never>> = Object.freeze({});

/** Tower Lab levels of the profile ({} = none bought). */
export const profileLabs = (p: Readonly<Profile>): LabLevels => p.labs ?? EMPTY;

/** Unlocked achievement id -> UTC day key ({} = none). */
export const profileAchievements = (p: Readonly<Profile>): Readonly<Record<string, string>> =>
  p.achievements ?? EMPTY;

/** The daily crate's claim state (never claimed when absent). */
export const profileDaily = (p: Readonly<Profile>): Readonly<DailyState> => p.daily ?? EMPTY_DAILY;

export const withLabs = (p: Profile, labs: LabLevels): Profile => ({ ...p, labs: { ...labs } });

export const withAchievements = (p: Profile, a: Readonly<Record<string, string>>): Profile => ({
  ...p,
  achievements: { ...a },
});

export const withDaily = (p: Profile, d: Readonly<DailyState>): Profile => ({
  ...p,
  daily: { lastClaim: d.lastClaim, streak: d.streak, boostMatches: d.boostMatches },
});

/** True once the profile holds all three fields (folded, or created/imported by this build). */
export const hasProfileState = (p: Readonly<Profile>): boolean =>
  p.labs !== undefined && p.achievements !== undefined && p.daily !== undefined;

/** Fills the absent fields with empty values (an imported pre-G5 code: nothing to fold). */
export function ensureProfileState(p: Profile): Profile {
  if (hasProfileState(p)) return p;
  return {
    ...p,
    labs: p.labs ?? {},
    achievements: p.achievements ?? {},
    daily: p.daily ?? { ...EMPTY_DAILY },
  };
}

/** What this device stored before G5 (each part null when there was none or it was unreadable). */
export interface DeviceState {
  /** The old `labs` key's content (raw JSON value). */
  labs: unknown;
  /** The old extras record (its `achievements` and `daily`). */
  extras: Pick<Extras, 'achievements' | 'daily'> | null;
}

/**
 * The one-time fold: every ABSENT profile field takes this device's old value (an empty one when
 * the device had none), so it never runs twice for the same field. A field the profile already
 * has is kept as is: the device copy is then stale (a replace-import, another device's code).
 */
export function foldDeviceState(p: Profile, dev: DeviceState): Profile {
  if (hasProfileState(p)) return p;
  const ex = dev.extras;
  return {
    ...p,
    labs: p.labs ?? sanitizeLabLevels(dev.labs),
    achievements: p.achievements ?? { ...(ex?.achievements ?? {}) },
    daily: p.daily ?? { ...(ex?.daily ?? EMPTY_DAILY) },
  };
}

/** Later claim day wins (`YYYY-MM-DD` compares as text); a tie keeps `b` (the newer side). */
const laterDaily = (a: Readonly<DailyState>, b: Readonly<DailyState>): DailyState =>
  a.lastClaim > b.lastClaim ? { ...a } : { ...b };

/** Union; an id unlocked on both sides keeps the earlier day. */
function unionAchievements(
  a: Readonly<Record<string, string>>,
  b: Readonly<Record<string, string>>,
): Record<string, string> {
  const out: Record<string, string> = { ...a };
  for (const [id, day] of Object.entries(b)) {
    const have = out[id];
    if (have === undefined || day < have) out[id] = day;
  }
  return out;
}

/**
 * `mergeProfiles` (merge-import): Labs per-Lab max, achievements union, the later crate claim.
 * Like the rest of a merge, "best of both", so the same code twice changes nothing, and a crate
 * or achievement claimed on either side stays claimed (no second payment).
 */
export function mergeProfileState(
  local: Readonly<Profile>,
  incoming: Readonly<Profile>,
): Pick<Profile, 'labs' | 'achievements' | 'daily'> {
  return definedOnly([local, incoming], {
    labs: mergeLabLevels(profileLabs(local), profileLabs(incoming)),
    achievements: unionAchievements(profileAchievements(local), profileAchievements(incoming)),
    daily: laterDaily(profileDaily(incoming), profileDaily(local)),
  });
}

type StateFields = Pick<Profile, 'labs' | 'achievements' | 'daily'>;

/** Keeps a field only when one of the inputs has it (pre-G5 profiles stay unfolded). */
function definedOnly(inputs: readonly Readonly<Profile>[], v: Required<StateFields>): StateFields {
  const out: StateFields = {};
  if (inputs.some((p) => p.labs !== undefined)) out.labs = v.labs;
  if (inputs.some((p) => p.achievements !== undefined)) out.achievements = v.achievements;
  if (inputs.some((p) => p.daily !== undefined)) out.daily = v.daily;
  return out;
}

/**
 * `addSessionGains` (a session that ran on a stand-in profile recovers): Labs = anchor + levels
 * bought this session; achievements union; the later crate claim (a tie keeps the session's,
 * which has the boost matches it used).
 */
export function addSessionProfileState(
  anchor: Readonly<Profile>,
  base: Readonly<Profile>,
  current: Readonly<Profile>,
): Pick<Profile, 'labs' | 'achievements' | 'daily'> {
  const a = profileLabs(anchor);
  const b = profileLabs(base);
  const c = profileLabs(current);
  const labs: Record<string, number> = { ...a };
  for (const id of new Set([...Object.keys(b), ...Object.keys(c)])) {
    const bought = (c[id] ?? 0) - (b[id] ?? 0);
    if (bought > 0) labs[id] = (labs[id] ?? 0) + bought;
  }
  return definedOnly([anchor, base, current], {
    labs: sanitizeLabLevels(labs), // clamps to the max level
    achievements: unionAchievements(profileAchievements(anchor), profileAchievements(current)),
    daily: laterDaily(profileDaily(anchor), profileDaily(current)),
  });
}

/**
 * The extras as the screens should see them: stats and seen units from the device record, the
 * daily state and achievements from the profile. Same object when the profile has neither.
 */
export function withProfileState(ex: Extras, p: Readonly<Profile> | null): Extras {
  if (!p || (p.daily === undefined && p.achievements === undefined)) return ex;
  return {
    ...ex,
    daily: p.daily ? { ...p.daily } : ex.daily,
    achievements: p.achievements ? { ...p.achievements } : ex.achievements,
  };
}

// ── source binding ─────────────────────────────────────────────────────────────────────────
// `loadExtras()` is called by screens that have no profile at hand (Stats, Achievements). The
// app-wide `MetaService` binds itself here once loaded (`sharedMeta`), and `loadExtras` overlays
// the bound profile's state. Tests and pure callers never bind, so they see the device record.

let source: (() => Readonly<Profile> | null) | null = null;

/** Binds (or, with null, unbinds) the profile `loadExtras` overlays. */
export function bindProfileStateSource(fn: (() => Readonly<Profile> | null) | null): void {
  source = fn;
}

/** The bound profile, or null (no app-wide meta yet, or never bound). */
export function boundProfile(): Readonly<Profile> | null {
  try {
    return source ? source() : null;
  } catch {
    return null;
  }
}
