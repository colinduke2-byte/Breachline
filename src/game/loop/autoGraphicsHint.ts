/**
 * G7 F1: Graphics Auto's verdict, kept across launches as a DEVICE hint (not a player setting,
 * so it lives under its own localStorage key and never shows in Settings).
 *
 * Without it every launch started on High and a slow phone stuttered through a build phase and
 * the start of a round before Auto dropped. With it, a phone that needed Low starts on Low.
 *
 * The hint is ignored (Auto re-probes from High) when:
 * - its `v` is not `AUTO_HINT.version` (bump that after a render-cost change, e.g. a new post
 *   pass, so every device measures again), or
 * - it is older than `AUTO_HINT.reprobeAfterMs` (a phone that was hot or in Low Power Mode once
 *   is not stuck on Low forever), or
 * - it does not parse.
 *
 * Pure: the storage and the clock are injected; every storage access is wrapped in try/catch
 * (private mode, quota, disabled storage: the hint is just not kept). Usage (scenes/Game.ts):
 *
 *   const session = loadAutoSession(storage, Date.now()); // once per page load
 *   ...
 *   if (sw === 'low' || sw === 'high') saveAutoSession(storage, session, Date.now());
 */
import type { AutoGraphicsSession } from './autoGraphics';

export const AUTO_HINT = {
  key: 'breachline.autoGraphics.v1',
  /** Bump to make every device re-probe (e.g. after the post stack gets cheaper or dearer). */
  version: 1,
  /** A stored verdict older than this is dropped and Auto measures again from High. */
  reprobeAfterMs: 14 * 24 * 60 * 60 * 1000,
} as const;

/** The stored shape. `at` = epoch ms of the save. */
export interface AutoGraphicsHint {
  v: number;
  low: boolean;
  drops: number;
  at: number;
}

export interface HintStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** localStorage, or null where it is missing or throws on access. */
export function defaultHintStorage(): HintStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** A fresh session: High, no drops. */
export function freshAutoSession(): AutoGraphicsSession {
  return { low: false, drops: 0, capped: false };
}

/** Parses a stored hint; null when it is invalid, of another version or expired. Pure. */
export function parseAutoHint(raw: string | null, nowMs: number): AutoGraphicsHint | null {
  if (raw === null) return null;
  let h: unknown;
  try {
    h = JSON.parse(raw);
  } catch {
    return null;
  }
  if (h === null || typeof h !== 'object') return null;
  const o = h as Partial<AutoGraphicsHint>;
  if (o.v !== AUTO_HINT.version) return null;
  if (typeof o.low !== 'boolean') return null;
  if (typeof o.drops !== 'number' || !Number.isFinite(o.drops) || o.drops < 0) return null;
  if (typeof o.at !== 'number' || !Number.isFinite(o.at)) return null;
  const age = nowMs - o.at;
  if (age < 0 || age > AUTO_HINT.reprobeAfterMs) return null;
  return { v: o.v, low: o.low, drops: Math.floor(o.drops), at: o.at };
}

function readHint(storage: HintStorage | null): string | null {
  try {
    return storage?.getItem(AUTO_HINT.key) ?? null;
  } catch {
    return null;
  }
}

/** The session to start this page load with: the stored verdict, else fresh. */
export function loadAutoSession(storage: HintStorage | null, nowMs: number): AutoGraphicsSession {
  const h = parseAutoHint(readHint(storage), nowMs);
  return h ? { low: h.low, drops: h.drops, capped: false } : freshAutoSession();
}

/** Stores the session's verdict (`low`, `drops`; `capped` is per page load). Never throws. */
export function saveAutoSession(
  storage: HintStorage | null,
  session: Readonly<AutoGraphicsSession>,
  nowMs: number,
): void {
  const h: AutoGraphicsHint = {
    v: AUTO_HINT.version,
    low: session.low,
    drops: session.drops,
    at: nowMs,
  };
  try {
    storage?.setItem(AUTO_HINT.key, JSON.stringify(h));
  } catch {
    // not persisted (private mode, quota): Auto just measures again next launch
  }
}
