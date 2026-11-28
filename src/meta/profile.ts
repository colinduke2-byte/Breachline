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
  });
}
