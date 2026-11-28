/** Pure throttle + rotation logic (no Web Audio, no clocks: callers pass `nowMs`). */

export interface ThrottleConfig {
  windowMs: number;
  defaultMax: number;
  max: Record<string, number>;
  /** Optional per-group window length (ms), replacing `windowMs` for that group. */
  windowMsByGroup?: Record<string, number>;
}

export interface ThrottleState {
  /** Recent play times per group (pruned lazily, bounded by the group max). */
  recent: Map<string, number[]>;
}

export function createThrottleState(): ThrottleState {
  return { recent: new Map() };
}

/**
 * Returns true and records the play if the group is under budget in the window ending at
 * `nowMs`; returns false (and records nothing) otherwise.
 */
export function tryPlay(
  state: ThrottleState,
  cfg: ThrottleConfig,
  group: string,
  nowMs: number,
): boolean {
  const windowMs = cfg.windowMsByGroup?.[group] ?? cfg.windowMs;
  let times = state.recent.get(group);
  if (!times) state.recent.set(group, (times = []));
  // drop entries that left the window (in place, no allocation)
  let w = 0;
  for (let i = 0; i < times.length; i++) {
    const t = times[i] as number;
    if (nowMs - t < windowMs) times[w++] = t;
  }
  times.length = w;
  const max = cfg.max[group] ?? cfg.defaultMax;
  if (times.length >= max) return false;
  times.push(nowMs);
  return true;
}

/** Like `tryPlay` but records nothing: would a play right now be accepted? Allocation-free. */
export function wouldPlay(
  state: ThrottleState,
  cfg: ThrottleConfig,
  group: string,
  nowMs: number,
): boolean {
  const times = state.recent.get(group);
  if (!times) return (cfg.max[group] ?? cfg.defaultMax) > 0;
  const windowMs = cfg.windowMsByGroup?.[group] ?? cfg.windowMs;
  let live = 0;
  for (let i = 0; i < times.length; i++) if (nowMs - (times[i] as number) < windowMs) live++;
  return live < (cfg.max[group] ?? cfg.defaultMax);
}

/** Next index of a rotation of `length` items (wraps). */
export function nextRotation(index: number, length: number): number {
  return (index + 1) % length;
}
