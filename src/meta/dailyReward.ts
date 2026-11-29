/**
 * Daily reward crate (P5-65): pure claim logic. The UI layer reads the clock once and passes
 * `now` (ms) in; the UTC day key comes from it here. Nothing here reads a clock or `Math.random`:
 * the roll is a hash of the day key and the streak, so reloading the page cannot re-roll a crate.
 *
 * Tuning: src/data/dailyReward.ts. Shards and Support Drops go into the Profile (existing fields);
 * the streak and the XP boost token live in the extras (src/meta/extras.ts).
 */
import { dailyReward, type DailyReward } from '@data/dailyReward';
import type { DailyState, Extras } from './extras';
import { withDaily } from './profileState'; // G5 F5
import { PROGRESSION } from './progression';
import type { Profile, Progression } from './schema';

/** The UTC day of a timestamp (ms): `YYYY-MM-DD`. */
export const utcDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

const DAY_MS = 86_400_000;

/** Whole UTC days between two day keys (b - a); NaN if either is not a date key. */
export function daysBetween(a: string, b: string): number {
  const ta = Date.parse(`${a}T00:00:00Z`);
  const tb = Date.parse(`${b}T00:00:00Z`);
  return Math.round((tb - ta) / DAY_MS);
}

/** True when today's crate is still unclaimed (a clock set back before the last claim says no). */
export function canClaim(daily: Readonly<DailyState>, now: number): boolean {
  if (daily.lastClaim === '') return true;
  const gap = daysBetween(daily.lastClaim, utcDay(now));
  return Number.isNaN(gap) ? true : gap >= 1;
}

/** The streak day today's crate would be (1 after a gap or the first claim). */
export function streakIfClaimed(daily: Readonly<DailyState>, now: number): number {
  if (daily.lastClaim === '') return 1;
  return daysBetween(daily.lastClaim, utcDay(now)) === 1 ? daily.streak + 1 : 1;
}

/** Day within the repeating cycle (1..cycleDays) of a streak count. */
export const cycleDay = (streak: number, cfg: DailyReward = dailyReward): number =>
  ((Math.max(1, streak) - 1) % cfg.cycleDays) + 1;

function fnv1a(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** Deterministic value in [0, 1) for (day, salt). */
const unit = (day: string, streak: number, salt: string): number =>
  fnv1a(`${day}|${streak}|${salt}`) / 0x100000000;

export interface CrateReward {
  /** UTC day key of this crate. */
  day: string;
  /** Streak count after this claim. */
  streak: number;
  /** Day within the cycle (1..cycleDays); `streakBonus` is set when it earned one. */
  cycleDay: number;
  baseShards: number;
  /** Extra shards from a streak bonus (0 when none). */
  bonusShards: number;
  /** Total shards added (base + bonus). */
  shards: number;
  /** A Support Drop id, or null. `dropFull` = the inventory was full, so it was not added. */
  drop: string | null;
  dropFull: boolean;
  /** XP boost matches added (0 = no token). */
  xpBoostMatches: number;
  streakBonus: boolean;
}

export interface ClaimResult {
  profile: Profile;
  daily: DailyState;
  reward: CrateReward;
}

/**
 * Claims today's crate. Returns null when it was already claimed. `cfg` / `t` are injectable for
 * tests. The profile gets the shards and the drop (up to `supportDropMaxOwned`); the daily state
 * gets the new streak and the boost token.
 */
export function claimDailyReward(
  profile: Profile,
  daily: Readonly<DailyState>,
  now: number,
  cfg: DailyReward = dailyReward,
  t: Progression = PROGRESSION,
): ClaimResult | null {
  if (!canClaim(daily, now)) return null;
  const day = utcDay(now);
  const streak = streakIfClaimed(daily, now);
  const cd = cycleDay(streak, cfg);
  const bonus = cfg.streakBonuses[String(cd)];

  let wantDrop = bonus?.drop ?? false;
  let wantBoost = bonus?.xpBoost ?? false;
  if (!wantDrop && !wantBoost) {
    const w = cfg.bonusWeights;
    const total = w.none + w.drop + w.xpBoost;
    const r = unit(day, streak, 'bonus') * total;
    if (r >= w.none + w.drop) wantBoost = true;
    else if (r >= w.none) wantDrop = true;
  }

  let drop: string | null = null;
  let dropFull = false;
  if (wantDrop) {
    drop = cfg.dropIds[Math.floor(unit(day, streak, 'drop') * cfg.dropIds.length)] ?? null;
    if (drop !== null && (profile.supportDrops[drop] ?? 0) >= t.supportDropMaxOwned) {
      dropFull = true;
    }
  }

  const bonusShards = bonus?.shards ?? 0;
  const shards = cfg.baseShards + bonusShards;
  const xpBoostMatches = wantBoost ? cfg.xpBoost.matches : 0;

  const next: Profile = {
    ...profile,
    updatedAt: now,
    shards: profile.shards + shards,
    supportDrops:
      drop !== null && !dropFull
        ? { ...profile.supportDrops, [drop]: (profile.supportDrops[drop] ?? 0) + 1 }
        : profile.supportDrops,
  };
  return {
    profile: next,
    daily: {
      lastClaim: day,
      streak,
      boostMatches: Math.min(cfg.maxBoostMatches, daily.boostMatches + xpBoostMatches),
    },
    reward: {
      day,
      streak,
      cycleDay: cd,
      baseShards: cfg.baseShards,
      bonusShards,
      shards,
      drop,
      dropFull,
      xpBoostMatches,
      streakBonus: bonus !== undefined,
    },
  };
}

/** XP multiplier of the next awarded match (1 without a token). */
export const xpBoostMul = (daily: Readonly<DailyState>, cfg: DailyReward = dailyReward): number =>
  daily.boostMatches > 0 ? 1 + cfg.xpBoost.bonus : 1;

/**
 * Claim against the profile (convenience for the UI layer). G5 F5: the claim state is the
 * PROFILE's (`Profile.daily`); `extras.daily` is used only for a profile that has none yet (not
 * folded). The new state goes into the returned profile, and into the returned extras as the
 * display echo.
 */
export function claimInto(
  profile: Profile,
  extras: Readonly<Extras>,
  now: number,
): { profile: Profile; extras: Extras; reward: CrateReward } | null {
  const r = claimDailyReward(profile, profile.daily ?? extras.daily, now);
  return r
    ? {
        profile: withDaily(r.profile, r.daily),
        extras: { ...extras, daily: r.daily },
        reward: r.reward,
      }
    : null;
}
