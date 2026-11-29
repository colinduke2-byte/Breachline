/**
 * Per-device extras for P5-65: lifetime stats (pops per tower, results per map and difficulty, play
 * time, favourites, boss kills), the Bestiary's "seen" list and the daily reward state (streak,
 * XP boost token). No Phaser, no DOM access outside a guarded `localStorage`.
 *
 * G5 F5 split: the stats and the seen list are per device (no currency value) and stay in this
 * localStorage record, out of save codes. The daily crate state and the unlocked achievements
 * carry Shards, so since G5 they live in the Profile (`Profile.daily` / `Profile.achievements`,
 * src/meta/profileState.ts); the copies here are a display echo, folded into the profile once.
 *
 * Versioned like the profile: `EXTRAS_MIGRATIONS[v]` turns a version-v object into v + 1;
 * `migrateExtras` chains them and falls back to an empty record for anything unreadable. Every
 * field is read leniently (garbage becomes 0 / empty), so a hand-edited value can't break a screen.
 */
import { boundProfile, withProfileState } from './profileState'; // G5-F2

export const EXTRAS_VERSION = 2; // v2 (P5-66): popsByUnit + achievements
export const EXTRAS_KEY = 'breachline.extras.v1';

/** Wins, losses and best round of one map + difficulty pair. */
export interface ResultRecord {
  won: number;
  lost: number;
  bestRound: number;
}

export interface ExtrasStats {
  /** Layers popped, per tower TYPE id. */
  popsByTower: Record<string, number>;
  /** Towers placed, per tower type id (the "favourite tower" tiebreak is pops). */
  placedByTower: Record<string, number>;
  /** Matches started with each hero id (heroless matches are not counted). */
  heroMatches: Record<string, number>;
  /** `statKey(mapId, difficultyId)` -> results. Sandbox matches are not counted. */
  results: Record<string, ResultRecord>;
  /** Sim seconds played (ticks / 60), all modes. */
  playSeconds: number;
  /** Boss units destroyed. */
  bossKills: number;
  /** P5-66: layers popped, per UNIT type id (all sources), for the pop-count achievements. */
  popsByUnit: Record<string, number>;
}

export interface DailyState {
  /** UTC date key of the last claimed crate (`YYYY-MM-DD`), '' = never. */
  lastClaim: string;
  /** Consecutive UTC days claimed, ending at `lastClaim`. */
  streak: number;
  /** Awarded matches left that earn the XP boost. */
  boostMatches: number;
}

export interface Extras {
  version: typeof EXTRAS_VERSION;
  stats: ExtrasStats;
  /** Unit type ids met in a match (Bestiary). */
  seenUnits: string[];
  daily: DailyState;
  /** P5-66: unlocked achievement id -> UTC day key (`YYYY-MM-DD`) it unlocked on. */
  achievements: Record<string, string>;
}

export const statKey = (mapId: string, difficultyId: string): string => `${mapId}/${difficultyId}`;

export const emptyExtras = (): Extras => ({
  version: EXTRAS_VERSION,
  stats: {
    popsByTower: {},
    placedByTower: {},
    heroMatches: {},
    results: {},
    playSeconds: 0,
    bossKills: 0,
    popsByUnit: {},
  },
  seenUnits: [],
  daily: { lastClaim: '', streak: 0, boostMatches: 0 },
  achievements: {},
});

// -- pure folds -----------------------------------------------------------------------------

const addTo = (rec: Readonly<Record<string, number>>, add: Readonly<Record<string, number>>) => {
  const out: Record<string, number> = { ...rec };
  for (const [k, v] of Object.entries(add)) if (v > 0) out[k] = (out[k] ?? 0) + v;
  return out;
};

/** One finished (or abandoned) match, as the stats see it. */
export interface MatchStatsInput {
  mapId: string;
  difficultyId: string;
  /** Sandbox matches count for play time only. */
  mode: 'standard' | 'sandbox' | 'challenge';
  heroId?: string | null;
  /** 'won' / 'lost' add a result; 'freeplayEnd' only raises the best round; null = abandoned. */
  result: 'won' | 'lost' | 'freeplayEnd' | null;
  round: number;
  /** Layers popped per tower type since the last record. */
  towerPops: Readonly<Record<string, number>>;
  placed: Readonly<Record<string, number>>;
  bossKills: number;
  /** P5-66: layers popped per unit type since the last record. */
  unitPops?: Readonly<Record<string, number>>;
  seconds: number;
  /** True for the record that closes the match's first half (hero counted once per match). */
  countHero: boolean;
}

/** Folds one match into the stats (pure). */
export function recordMatchStats(ex: Readonly<Extras>, m: MatchStatsInput): Extras {
  const s = ex.stats;
  const counts = m.mode !== 'sandbox';
  const results = { ...s.results };
  if (counts && m.result !== null) {
    const key = statKey(m.mapId, m.difficultyId);
    const prev = results[key] ?? { won: 0, lost: 0, bestRound: 0 };
    results[key] = {
      won: prev.won + (m.result === 'won' ? 1 : 0),
      lost: prev.lost + (m.result === 'lost' ? 1 : 0),
      bestRound: Math.max(prev.bestRound, Math.floor(m.round)),
    };
  }
  const heroMatches =
    counts && m.countHero && m.heroId ? addTo(s.heroMatches, { [m.heroId]: 1 }) : s.heroMatches;
  return {
    ...ex,
    stats: {
      popsByTower: counts ? addTo(s.popsByTower, m.towerPops) : s.popsByTower,
      placedByTower: counts ? addTo(s.placedByTower, m.placed) : s.placedByTower,
      heroMatches,
      results,
      playSeconds: s.playSeconds + Math.max(0, m.seconds),
      bossKills: s.bossKills + (counts ? Math.max(0, m.bossKills) : 0),
      popsByUnit: counts && m.unitPops ? addTo(s.popsByUnit, m.unitPops) : s.popsByUnit,
    },
  };
}

/** Adds unit ids to the Bestiary's seen list (same object when nothing is new). */
export function markSeen(ex: Readonly<Extras>, ids: Iterable<string>): Extras {
  const have = new Set(ex.seenUnits);
  const fresh: string[] = [];
  for (const id of ids)
    if (!have.has(id)) {
      have.add(id);
      fresh.push(id);
    }
  return fresh.length === 0 ? (ex as Extras) : { ...ex, seenUnits: [...ex.seenUnits, ...fresh] };
}

/** Key of the highest value in `rec` (ties: the first key in insertion order), or null if empty. */
export function topKey(rec: Readonly<Record<string, number>>): string | null {
  let best: string | null = null;
  let bestV = 0;
  for (const [k, v] of Object.entries(rec))
    if (v > bestV) {
      best = k;
      bestV = v;
    }
  return best;
}

/** Favourite tower: most pops, then most placed. Null before the first tower. */
export function favouriteTower(s: Readonly<ExtrasStats>): string | null {
  return topKey(s.popsByTower) ?? topKey(s.placedByTower);
}

/** Favourite hero: most matches. */
export const favouriteHero = (s: Readonly<ExtrasStats>): string | null => topKey(s.heroMatches);

// -- storage and migration ------------------------------------------------------------------

type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const nonNeg = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0;
const nonNegInt = (v: unknown): number => Math.floor(nonNeg(v));

function readCounts(v: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (isObject(v))
    for (const [k, n] of Object.entries(v)) {
      const c = nonNegInt(n);
      if (c > 0) out[k] = c;
    }
  return out;
}

/** `EXTRAS_MIGRATIONS[v]`: version v -> v + 1. */
export const EXTRAS_MIGRATIONS: Readonly<Record<number, (raw: Raw) => Raw>> = {
  // P5-66: v1 had no per-unit pops and no achievements; both start empty.
  1: (raw) => ({
    ...raw,
    stats: { ...(isObject(raw.stats) ? raw.stats : {}), popsByUnit: {} },
    achievements: {},
  }),
};

/** Any stored value -> a valid extras object (never throws; unreadable = empty). */
export function migrateExtras(raw: unknown): Extras {
  if (!isObject(raw)) return emptyExtras();
  let cur: Raw = raw;
  let v = typeof cur.version === 'number' ? cur.version : 0;
  if (v < 1 || v > EXTRAS_VERSION) return emptyExtras();
  while (v < EXTRAS_VERSION) {
    const step = EXTRAS_MIGRATIONS[v];
    if (!step) return emptyExtras();
    cur = { ...step(cur), version: v + 1 };
    v++;
  }
  const out = emptyExtras();
  const st = isObject(cur.stats) ? cur.stats : {};
  out.stats = {
    popsByTower: readCounts(st.popsByTower),
    placedByTower: readCounts(st.placedByTower),
    heroMatches: readCounts(st.heroMatches),
    results: {},
    playSeconds: nonNeg(st.playSeconds),
    bossKills: nonNegInt(st.bossKills),
    popsByUnit: readCounts(st.popsByUnit),
  };
  if (isObject(cur.achievements))
    for (const [k, d] of Object.entries(cur.achievements))
      if (typeof d === 'string') out.achievements[k] = d;
  if (isObject(st.results))
    for (const [k, r] of Object.entries(st.results)) {
      if (!isObject(r)) continue;
      out.stats.results[k] = {
        won: nonNegInt(r.won),
        lost: nonNegInt(r.lost),
        bestRound: nonNegInt(r.bestRound),
      };
    }
  if (Array.isArray(cur.seenUnits))
    out.seenUnits = [...new Set(cur.seenUnits.filter((x): x is string => typeof x === 'string'))];
  if (isObject(cur.daily)) {
    out.daily = {
      lastClaim: typeof cur.daily.lastClaim === 'string' ? cur.daily.lastClaim : '',
      streak: nonNegInt(cur.daily.streak),
      boostMatches: nonNegInt(cur.daily.boostMatches),
    };
  }
  return out;
}

/** The two storage calls the extras need. */
export interface ExtrasStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function defaultStorage(): ExtrasStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

// G5-F3 begin: in-memory fallback for the default (omitted) storage when localStorage throws or
// is absent (the sandboxed artifact frame), so one page load behaves normally. An explicitly
// passed storage (tests, `null`) never touches it.
let memoryText: string | null = null;

/** Test hook: forget the in-memory fallback. */
export function resetExtrasMemory(): void {
  memoryText = null;
}
// G5-F3 end

// G5-F2: `daily` and `achievements` now live in the Profile (src/meta/profileState.ts). The
// screens' `loadExtras()` overlays the app-wide profile's values; `loadDeviceExtras` is the raw
// device record (the one-time fold reads it).
/** Reads the extras (empty when missing or unreadable), daily/achievements from the profile. */
export function loadExtras(storage?: ExtrasStorage | null): Extras {
  return withProfileState(loadDeviceExtras(storage), boundProfile());
}
// end G5-F2

/** Reads this device's extras record as stored (empty when missing or unreadable). */
export function loadDeviceExtras(storage?: ExtrasStorage | null): Extras {
  const fallback = storage === undefined; // G5-F3
  const st = fallback ? defaultStorage() : storage;
  try {
    const text = st?.getItem(EXTRAS_KEY) ?? (fallback ? memoryText : null); // G5-F3
    return text ? migrateExtras(JSON.parse(text)) : emptyExtras();
  } catch {
    return fallback && memoryText ? migrateExtras(JSON.parse(memoryText)) : emptyExtras(); // G5-F3
  }
}

/** Writes the extras; false when nothing was persisted (private mode, quota). */
export function saveExtras(ex: Readonly<Extras>, storage?: ExtrasStorage | null): boolean {
  const fallback = storage === undefined; // G5-F3
  const st = fallback ? defaultStorage() : storage;
  try {
    if (!st) throw new Error('no storage');
    st.setItem(EXTRAS_KEY, JSON.stringify(ex));
    return true;
  } catch {
    if (fallback) memoryText = JSON.stringify(ex); // G5-F3: kept for this page load
    return false;
  }
}

/** Load, change and save in one go; returns the new value. */
export function updateExtras(fn: (ex: Extras) => Extras, storage?: ExtrasStorage | null): Extras {
  const next = fn(loadExtras(storage));
  saveExtras(next, storage);
  return next;
}
