/**
 * Profile lifecycle: defaults, versioned migrations, validation and merge (PLAN §2.6).
 * Pure: no storage, no DOM. The clock is passed in (`now`), never read here.
 *
 * Migrations: `PROFILE_MIGRATIONS[v]` turns a version-v object into version v + 1. `migrateProfile`
 * chains them up to `PROFILE_VERSION`, then validates with `ProfileSchema`. To change the format:
 * 1. bump `PROFILE_VERSION` and edit `ProfileSchema` (src/data/schemas.ts);
 * 2. add `PROFILE_MIGRATIONS[old]` that fills/renames fields;
 * 3. add a fixture of the old shape to tests/meta/profile.test.ts.
 */
import { PROGRESSION, levelForXp } from './progression';
import { PROFILE_VERSION, ProfileSchema, type Profile } from './schema';
import { DEFAULT_SETTINGS, sanitizeSettings, type Settings } from './settings';
import { addSessionProfileState, mergeProfileState } from './profileState'; // G5 F2

export type RawObject = Record<string, unknown>;
export type ProfileMigration = (raw: RawObject) => RawObject;

const isObject = (v: unknown): v is RawObject =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** A fresh level-1 profile. `settings` defaults to the current settings (legacy localStorage). */
export function defaultProfile(now = 0, settings: Readonly<Settings> = DEFAULT_SETTINGS): Profile {
  return {
    version: PROFILE_VERSION,
    updatedAt: now,
    xp: 0,
    level: 1,
    shards: 0,
    towerXp: {},
    unlocks: [],
    research: [],
    medals: {},
    supportDrops: {},
    settings: sanitizeSettings(settings),
    stats: {
      matches: 0,
      wins: 0,
      losses: 0,
      roundsSurvived: 0,
      pops: 0,
      xpEarned: 0,
      shardsEarned: 0,
      bestRound: 0,
    },
  };
}

/**
 * v0 = anything without a `version` (pre-Phase-3 builds kept only settings, so a v0 object is a
 * loose bag of whatever fields exist). v0 → v1 fills every missing field with its default.
 */
export const PROFILE_MIGRATIONS: Readonly<Record<number, ProfileMigration>> = {
  0: (raw) => {
    const d = defaultProfile() as unknown as RawObject;
    const out: RawObject = { ...d };
    for (const k of Object.keys(d)) if (raw[k] !== undefined) out[k] = raw[k];
    out.stats = { ...(d.stats as RawObject), ...(isObject(raw.stats) ? raw.stats : {}) };
    out.version = 1;
    return out;
  },
};

export type MigrateError = 'invalid' | 'newer';
export type MigrateResult =
  { ok: true; profile: Profile; from: number } | { ok: false; error: MigrateError; detail: string };

/** Version of a raw profile object (0 if absent, NaN if not a usable integer). */
export function profileVersionOf(raw: RawObject): number {
  if (raw.version === undefined) return 0;
  return typeof raw.version === 'number' && Number.isInteger(raw.version) && raw.version >= 0
    ? raw.version
    : NaN;
}

/**
 * Bring any stored/imported profile object up to the current version and validate it.
 * Never throws. `migrations` / `target` are injectable for tests.
 */
export function migrateProfile(
  raw: unknown,
  migrations: Readonly<Record<number, ProfileMigration>> = PROFILE_MIGRATIONS,
  target: number = PROFILE_VERSION,
  /** Final validation (tests inject one for a future version's shape). */
  validate: (o: RawObject) => Profile | string = validateProfile,
): MigrateResult {
  if (!isObject(raw)) return { ok: false, error: 'invalid', detail: 'not an object' };
  const from = profileVersionOf(raw);
  if (Number.isNaN(from)) return { ok: false, error: 'invalid', detail: 'bad version' };
  if (from > target) return { ok: false, error: 'newer', detail: `v${from} > v${target}` };
  let cur: RawObject = raw;
  try {
    for (let v = from; v < target; v++) {
      const step = migrations[v];
      if (!step) return { ok: false, error: 'invalid', detail: `no migration from v${v}` };
      cur = step(cur);
    }
  } catch (e) {
    return { ok: false, error: 'invalid', detail: `migration failed: ${String(e)}` };
  }
  const v = validate(cur);
  if (typeof v === 'string') return { ok: false, error: 'invalid', detail: v };
  return { ok: true, profile: normalizeProfile(v), from };
}

/** `ProfileSchema` validation: the profile, or the first issue as text. */
export function validateProfile(o: RawObject): Profile | string {
  const parsed = ProfileSchema.safeParse(o);
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  return issue ? `${issue.path.join('.')}: ${issue.message}` : 'schema';
}

/** Re-derive what must not drift: `level` from `xp` (clamped to the table). */
export function normalizeProfile(p: Profile): Profile {
  const level = levelForXp(p.xp, PROGRESSION);
  return level === p.level ? p : { ...p, level };
}

const maxRecord = (
  a: Readonly<Record<string, number>>,
  b: Readonly<Record<string, number>>,
): Record<string, number> => {
  const out: Record<string, number> = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = Math.max(out[k] ?? 0, v);
  return out;
};

/**
 * Merge an imported profile into the local one: "best of both", NOT a sum, so importing the same
 * code twice changes nothing.
 * - xp, shards, tower XP, Support Drops, stats, medals (wins / bestRound): per-field max.
 * - unlocks: union.
 * - research: the list of the profile with more XP (ties → incoming), since the union could
 *   exceed the points available.
 * - settings: the local device's (volumes and graphics are per device).
 * - paidAwards (G3 F4): union.
 * - labs / achievements / daily (G5 F2): `mergeProfileState` (Lab max, union, later claim).
 * Generous by design (friends-only game, G3 F4 decision): see docs/PLAYTEST.md.
 */
export function mergeProfiles(local: Profile, incoming: Profile, now: number): Profile {
  const medals: Profile['medals'] = { ...local.medals };
  for (const [k, m] of Object.entries(incoming.medals)) {
    const l = medals[k];
    medals[k] = l
      ? { wins: Math.max(l.wins, m.wins), bestRound: Math.max(l.bestRound, m.bestRound) }
      : { ...m };
  }
  const stats = maxRecord(local.stats, incoming.stats) as Profile['stats'];
  return normalizeProfile({
    version: PROFILE_VERSION,
    updatedAt: now,
    xp: Math.max(local.xp, incoming.xp),
    level: 1,
    shards: Math.max(local.shards, incoming.shards),
    towerXp: maxRecord(local.towerXp, incoming.towerXp),
    unlocks: [...new Set([...local.unlocks, ...incoming.unlocks])],
    research: [...(incoming.xp >= local.xp ? incoming.research : local.research)],
    medals,
    supportDrops: maxRecord(local.supportDrops, incoming.supportDrops),
    settings: local.settings,
    stats,
    // G3 F4: awards paid on either side stay paid
    ...(local.paidAwards || incoming.paidAwards
      ? { paidAwards: [...new Set([...(local.paidAwards ?? []), ...(incoming.paidAwards ?? [])])] }
      : {}),
    ...mergeProfileState(local, incoming),
  });
}

/** a + (cur - base) per key, clamped at 0 (`gainOnly`: negative deltas count as 0). */
const addDelta = (
  a: Readonly<Record<string, number>>,
  base: Readonly<Record<string, number>>,
  cur: Readonly<Record<string, number>>,
  gainOnly: boolean,
): Record<string, number> => {
  const out: Record<string, number> = { ...a };
  for (const k of new Set([...Object.keys(base), ...Object.keys(cur)])) {
    let d = (cur[k] ?? 0) - (base[k] ?? 0);
    if (gainOnly && d < 0) d = 0;
    if (d === 0) continue;
    out[k] = Math.max(0, (out[k] ?? 0) + d);
  }
  return out;
};

/**
 * G3-delta N2 (P4-02): a session that ran on a stand-in profile (the primary read failed, so it
 * played on a placeholder or the mirror copy) recovers by ADDING what it earned and spent to the
 * profile it can finally read, instead of a per-field max (which loses the session's gains when
 * the stored profile is ahead, and refunds anything the session spent).
 *
 *   result = anchor + (current - base)
 *
 * - `anchor`: the profile just read; `base`: what the session started from; `current`: the
 *   session's profile now.
 * - Added: xp, tower XP and stats counters (gains only), shards and Support Drops (bought minus
 *   spent / consumed; never below 0). `stats.bestRound` and medals: max.
 * - unlocks: anchor ∪ unlocked this session. research: anchor's, minus nodes the session removed
 *   (a reset), plus nodes it bought.
 * - paidAwards: union; settings: the session's (this device). `level` is re-derived from xp.
 * - labs / achievements / daily (G5 F2): `addSessionProfileState` (levels bought added, union,
 *   later claim).
 */
export function addSessionGains(
  anchor: Profile,
  base: Profile,
  current: Profile,
  now: number,
): Profile {
  const baseResearch = new Set(base.research);
  const curResearch = new Set(current.research);
  const removed = new Set(base.research.filter((r) => !curResearch.has(r)));
  const research = anchor.research.filter((r) => !removed.has(r));
  for (const r of current.research)
    if (!baseResearch.has(r) && !research.includes(r)) research.push(r);
  const baseUnlocks = new Set(base.unlocks);
  const medals: Profile['medals'] = { ...anchor.medals };
  for (const [k, m] of Object.entries(current.medals)) {
    const l = medals[k];
    medals[k] = l
      ? { wins: Math.max(l.wins, m.wins), bestRound: Math.max(l.bestRound, m.bestRound) }
      : { ...m };
  }
  const { bestRound: _b, ...counters } = current.stats;
  const { bestRound: _bb, ...baseCounters } = base.stats;
  const stats = {
    ...(addDelta(anchor.stats, baseCounters, counters, true) as Profile['stats']),
    bestRound: Math.max(anchor.stats.bestRound, current.stats.bestRound),
  };
  const paid = [...(anchor.paidAwards ?? []), ...(current.paidAwards ?? [])];
  return normalizeProfile({
    version: PROFILE_VERSION,
    updatedAt: now,
    xp: anchor.xp + Math.max(0, current.xp - base.xp),
    level: 1,
    shards: Math.max(0, anchor.shards + current.shards - base.shards),
    towerXp: addDelta(anchor.towerXp, base.towerXp, current.towerXp, true),
    unlocks: [
      ...new Set([...anchor.unlocks, ...current.unlocks.filter((u) => !baseUnlocks.has(u))]),
    ],
    research,
    medals,
    supportDrops: addDelta(anchor.supportDrops, base.supportDrops, current.supportDrops, false),
    settings: current.settings,
    stats,
    ...(paid.length > 0 ? { paidAwards: [...new Set(paid)] } : {}),
    ...addSessionProfileState(anchor, base, current),
  });
}
