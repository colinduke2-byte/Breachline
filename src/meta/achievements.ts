/**
 * Achievements tracker (P5-66): pure evaluation and persistence helpers. No Phaser, no DOM, no clock
 * (callers pass the UTC day). The DATA (conditions, shard rewards) lives in src/data/progression.ts
 * (`achievements`, fenced P5-61); the unlocked ids with their date live in the per-device extras
 * in the Profile since G5 F5 (`Profile.achievements`, src/meta/profileState.ts; `Extras.achievements`
 * is its display echo) and the lifetime counters they read are the P5-65 stats (`Extras.stats`,
 * per device) and the crate streak (`Profile.daily`).
 *
 * Evaluation points: `MatchSession.award` (after the match is folded into the extras) and a daily
 * crate claim (`unlockAfterClaim`). Unlocks pay their one-time shards into the Profile.
 */
import { achievements as ACHIEVEMENTS, type AchievementDef } from '@data/progression';
import type { Extras } from './extras';
import { profileAchievements, withProfileState } from './profileState'; // G5 F5
import type { Profile } from './schema';

/** The finished match, as the achievements see it. */
export interface AchievementMatch {
  mapId: string;
  difficultyId: string;
  mode: 'standard' | 'sandbox' | 'challenge';
  challengeId?: string;
  /** Only 'won' can unlock a win-based achievement. */
  result: 'won' | 'lost' | 'freeplayEnd';
  /** Every tower type placed this match (sold ones included). */
  towersUsed: readonly string[];
}

/** A line on the match-end panel. */
export interface UnlockedAchievement {
  id: string;
  name: string;
  shards: number;
}

/** `MatchEndSummary` plus what this match unlocked (set by MatchSession; absent = none). */
export interface WithAchievements {
  achievements?: readonly UnlockedAchievement[];
}

const wonStandardOrChallenge = (m: AchievementMatch | null): m is AchievementMatch =>
  m !== null && m.result === 'won' && m.mode !== 'sandbox';

/** Current / target of one achievement (target 1 for the yes-or-no kinds). */
export function achievementProgress(
  def: AchievementDef,
  ex: Readonly<Extras>,
  match: AchievementMatch | null = null,
): { current: number; target: number } {
  const c = def.condition;
  switch (c.kind) {
    case 'popUnit':
      return { current: Math.min(c.count, ex.stats.popsByUnit[c.unitId] ?? 0), target: c.count };
    case 'dailyStreak':
      return { current: Math.min(c.days, ex.daily.streak), target: c.days };
    case 'mapWin':
      return {
        current:
          match?.mode === 'standard' && match.result === 'won' && match.mapId === c.mapId ? 1 : 0,
        target: 1,
      };
    case 'challengeWin':
      return {
        current:
          wonStandardOrChallenge(match) &&
          match.mode === 'challenge' &&
          match.challengeId === c.challengeId
            ? 1
            : 0,
        target: 1,
      };
    case 'towerOnlyWin': {
      const ok =
        wonStandardOrChallenge(match) &&
        match.mode === 'standard' &&
        match.difficultyId === c.difficultyId &&
        match.towersUsed.length > 0 &&
        match.towersUsed.every((t) => c.towerIds.includes(t));
      return { current: ok ? 1 : 0, target: 1 };
    }
  }
}

/**
 * Which achievements are newly met. `match` is null for a non-match trigger (a crate claim).
 * `unlocked` = ids already unlocked (a record or set both work). Definition order is kept.
 */
export function evaluateAchievements(
  ex: Readonly<Extras>,
  match: AchievementMatch | null,
  unlocked: Readonly<Record<string, string>> | ReadonlySet<string>,
  defs: readonly AchievementDef[] = ACHIEVEMENTS,
): AchievementDef[] {
  const has = (id: string): boolean =>
    unlocked instanceof Set ? unlocked.has(id) : id in (unlocked as Record<string, string>);
  const out: AchievementDef[] = [];
  for (const def of defs) {
    if (has(def.id)) continue;
    const p = achievementProgress(def, ex, match);
    if (p.current >= p.target) out.push(def);
  }
  return out;
}

/**
 * Records the unlocks (day key) and pays their shards (pure). Same objects when nothing is new.
 * G5 F5: the unlocks go into the PROFILE (`Profile.achievements`, with the Shards, in one commit)
 * and into the returned extras as the display echo.
 */
export function applyUnlocks(
  profile: Profile,
  ex: Extras,
  newly: readonly AchievementDef[],
  day: string,
  now: number,
): { profile: Profile; extras: Extras } {
  if (newly.length === 0) return { profile, extras: ex };
  const achievements = { ...ex.achievements, ...profileAchievements(profile) };
  let shards = 0;
  for (const d of newly) {
    if (achievements[d.id] !== undefined) continue; // already paid (G5 F5)
    achievements[d.id] = day;
    shards += Math.max(0, d.shards);
  }
  return {
    profile: {
      ...profile,
      shards: profile.shards + shards,
      achievements: { ...achievements },
      updatedAt: now,
    },
    extras: { ...ex, achievements },
  };
}

export const toUnlockedLines = (newly: readonly AchievementDef[]): UnlockedAchievement[] =>
  newly.map((d) => ({ id: d.id, name: d.name, shards: d.shards }));

/** After a daily crate claim: streak achievements. Same objects when nothing unlocked. */
export function unlockAfterClaim(
  profile: Profile,
  ex: Extras,
  day: string,
  now: number,
  defs: readonly AchievementDef[] = ACHIEVEMENTS,
): { profile: Profile; extras: Extras; unlocked: UnlockedAchievement[] } {
  const view = withProfileState(ex, profile); // G5 F5: streak + unlocked ids from the profile
  const newly = evaluateAchievements(view, null, view.achievements, defs);
  const r = applyUnlocks(profile, view, newly, day, now);
  return { ...r, unlocked: toUnlockedLines(newly) };
}
