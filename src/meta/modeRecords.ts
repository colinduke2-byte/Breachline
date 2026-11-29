/**
 * Best-score records for the P5-41 modes (Boss Rush, Daily Challenge). No Phaser, no DOM access
 * outside a guarded `localStorage`.
 *
 * Stored in its own localStorage key, not in the Profile: `ProfileSchema` lives in
 * src/data/schemas.ts (Opus-owned), so the records are per device and not part of save codes
 * (see docs/requests.md "Mode records in the profile"). The shape is versioned like the profile:
 * `MODE_RECORDS_MIGRATIONS[v]` turns a version-v object into v + 1, `migrateModeRecords` chains
 * them and falls back to an empty board for anything unreadable.
 *
 * Score = rounds survived x `pointsPerRound` + a time bonus that is larger the sooner the rounds
 * were survived (`timeBonusCap` - whole seconds, floored at 0). Rounds always dominate; time breaks
 * ties. `seconds` is sim time (ticks / 60), never wall-clock time.
 */
import { DEFLATION } from '@data/difficulties';
import { BOSS_RUSH } from '@data/modes/bossRush';
import { DAILY_POOL } from '@data/modes/dailyPool';
import { isDateKey, parseDailyId } from '@data/modes/daily';

/** v2 (P5-64): adds `deflation`. v1 boards migrate with an empty Deflation record. */
export const MODE_RECORDS_VERSION = 2;
export const MODE_RECORDS_KEY = 'breachline.modes.v1';

/** One mode's best result. `score` is `scoreOf(bestRounds, bestSeconds)`. */
export interface ModeBest {
  score: number;
  rounds: number;
  seconds: number;
  /** True when the best run survived every round. */
  won: boolean;
  plays: number;
}

export interface ModeRecords {
  version: typeof MODE_RECORDS_VERSION;
  bossRush: ModeBest | null;
  /** P5-64: best Deflation run (score as Boss Rush: rounds survived, time breaks ties). */
  deflation: ModeBest | null;
  /** Date key (`YYYY-MM-DD`, UTC) -> best of that day's daily challenge. */
  daily: Record<string, ModeBest>;
}

export interface ModeResult {
  /** Rounds survived (a loss on round r survived r - 1; a win survived `finalRound`). */
  rounds: number;
  /** Sim seconds the match ran. */
  seconds: number;
  won: boolean;
}

export const emptyModeRecords = (): ModeRecords => ({
  version: MODE_RECORDS_VERSION,
  bossRush: null,
  deflation: null,
  daily: {},
});

/** Rounds survived x points + the time bonus (see the header). */
export function scoreOf(rounds: number, seconds: number): number {
  const { pointsPerRound, timeBonusCap } = BOSS_RUSH.score;
  const r = Math.max(0, Math.floor(rounds));
  const bonus = Math.min(timeBonusCap, Math.max(0, timeBonusCap - Math.floor(seconds)));
  return r * pointsPerRound + (r > 0 ? bonus : 0);
}

const better = (a: ModeBest | undefined | null, score: number): boolean => !a || score > a.score;

function fold(prev: ModeBest | null | undefined, r: ModeResult): ModeBest {
  const score = scoreOf(r.rounds, r.seconds);
  const plays = (prev?.plays ?? 0) + 1;
  return better(prev, score)
    ? { score, rounds: r.rounds, seconds: r.seconds, won: r.won, plays }
    : { ...(prev as ModeBest), plays };
}

/** A new records object with `r` folded into Boss Rush's best. */
export function recordBossRush(rec: Readonly<ModeRecords>, r: ModeResult): ModeRecords {
  return { ...rec, daily: { ...rec.daily }, bossRush: fold(rec.bossRush, r) };
}

/** P5-64: a new records object with `r` folded into Deflation's best. */
export function recordDeflation(rec: Readonly<ModeRecords>, r: ModeResult): ModeRecords {
  return { ...rec, daily: { ...rec.daily }, deflation: fold(rec.deflation, r) };
}

/** Folds `r` into day `key`'s best, keeping only the newest `recordDaysKept` days. */
export function recordDaily(rec: Readonly<ModeRecords>, key: string, r: ModeResult): ModeRecords {
  if (!isDateKey(key)) return { ...rec, daily: { ...rec.daily } };
  const all = { ...rec.daily, [key]: fold(rec.daily[key], r) };
  const keep = Object.keys(all).sort().slice(-DAILY_POOL.recordDaysKept);
  return { ...rec, daily: Object.fromEntries(keep.map((k) => [k, all[k]!])) };
}

// -- storage and migration ------------------------------------------------------------------

type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const nonNeg = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;

function readBest(v: unknown): ModeBest | null {
  if (!isObject(v)) return null;
  const rounds = nonNeg(v.rounds);
  const seconds = nonNeg(v.seconds);
  if (rounds === null || seconds === null) return null;
  return {
    // Re-derived, so a hand-edited score can't outrank a real run.
    score: scoreOf(rounds, seconds),
    rounds,
    seconds,
    won: v.won === true,
    plays: Math.max(1, Math.floor(nonNeg(v.plays) ?? 1)),
  };
}

/** `MODE_RECORDS_MIGRATIONS[v]`: version v -> v + 1. */
export const MODE_RECORDS_MIGRATIONS: Readonly<Record<number, (raw: Raw) => Raw>> = {
  // v1 -> v2 (P5-64): `deflation` did not exist; `readBest` turns the missing field into null.
  1: (raw) => raw,
};

/** Any stored value -> a valid records object (never throws; unreadable = empty board). */
export function migrateModeRecords(raw: unknown): ModeRecords {
  if (!isObject(raw)) return emptyModeRecords();
  let cur: Raw = raw;
  let v = typeof cur.version === 'number' ? cur.version : 0;
  if (v < 1 || v > MODE_RECORDS_VERSION) return emptyModeRecords();
  while (v < MODE_RECORDS_VERSION) {
    const step = MODE_RECORDS_MIGRATIONS[v];
    if (!step) return emptyModeRecords();
    cur = { ...step(cur), version: v + 1 };
    v++;
  }
  const out = emptyModeRecords();
  out.bossRush = readBest(cur.bossRush);
  out.deflation = readBest(cur.deflation);
  if (isObject(cur.daily)) {
    for (const [k, b] of Object.entries(cur.daily)) {
      const best = isDateKey(k) ? readBest(b) : null;
      if (best) out.daily[k] = best;
    }
  }
  return out;
}

/** The two `localStorage` calls the records need. */
export interface ModeStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function defaultStorage(): ModeStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

// G5-F3 begin: in-memory fallback for the default (omitted) storage, as in extras.ts.
let memoryText: string | null = null;

/** Test hook: forget the in-memory fallback. */
export function resetModeRecordsMemory(): void {
  memoryText = null;
}
// G5-F3 end

/** Reads the records (empty board when missing or unreadable). */
export function loadModeRecords(storage?: ModeStorage | null): ModeRecords {
  const fallback = storage === undefined; // G5-F3
  const st = fallback ? defaultStorage() : storage;
  try {
    const text = st?.getItem(MODE_RECORDS_KEY) ?? (fallback ? memoryText : null); // G5-F3
    return text ? migrateModeRecords(JSON.parse(text)) : emptyModeRecords();
  } catch {
    return fallback && memoryText ? migrateModeRecords(JSON.parse(memoryText)) : emptyModeRecords(); // G5-F3
  }
}

/** Writes the records; false when nothing was persisted (private mode, quota). */
export function saveModeRecords(rec: Readonly<ModeRecords>, storage?: ModeStorage | null): boolean {
  const fallback = storage === undefined; // G5-F3
  const st = fallback ? defaultStorage() : storage;
  try {
    if (!st) throw new Error('no storage');
    st.setItem(MODE_RECORDS_KEY, JSON.stringify(rec));
    return true;
  } catch {
    if (fallback) memoryText = JSON.stringify(rec); // G5-F3: kept for this page load
    return false;
  }
}

/**
 * Records one finished match if `challengeId` is Boss Rush, Deflation or a daily challenge.
 * Returns the new best (and whether it beat the old one), or null for any other match.
 */
export function recordModeMatch(
  challengeId: string | undefined,
  result: ModeResult,
  storage?: ModeStorage | null,
): { best: ModeBest; improved: boolean } | null {
  const bossRush = challengeId === BOSS_RUSH.challengeId;
  const deflation = challengeId === DEFLATION.challengeId;
  const dailyKey = parseDailyId(challengeId);
  if (!bossRush && !deflation && dailyKey === null) return null;
  const before = loadModeRecords(storage);
  const prev = bossRush ? before.bossRush : deflation ? before.deflation : before.daily[dailyKey!];
  const next = bossRush
    ? recordBossRush(before, result)
    : deflation
      ? recordDeflation(before, result)
      : recordDaily(before, dailyKey!, result);
  saveModeRecords(next, storage);
  const best = (bossRush ? next.bossRush : deflation ? next.deflation : next.daily[dailyKey!])!;
  return { best, improved: better(prev, scoreOf(result.rounds, result.seconds)) };
}
