/** Engine constants (not balance). Balance numbers live in `src/data/`. */

/** Fixed simulation rate. Never changes; fast-forward runs more ticks per frame. */
export const TICK_RATE = 60;
/** Seconds per tick. */
export const DT = 1 / TICK_RATE;
/** Seconds → whole ticks (rounded). Use for every data-time → tick conversion. */
export const secondsToTicks = (s: number): number => Math.round(s * TICK_RATE);
/** Snapshot format version. Bump with a migration in `src/meta/` when the shape changes. */
/** v4 (P2-02): the unit store snapshot gained the `regen` column. */
/**
 * v5 (G2a): the unit store gained the `regrown` column (F6), `WorldState` gained `popCarry` (F3),
 * and behavior states gained fields (projectile/chain volley, drone `idle`, economy `late`).
 */
export const SNAPSHOT_VERSION = 5;

/**
 * Safety clamp on the combined rate-buff factor (src/sim/buffs.ts `rateFactor`). NOT a balance
 * knob: legitimate content stays far below it. It bounds shots per tick so a runaway stack of
 * buffs can't stall the sim.
 */
export const MAX_RATE_FACTOR = 16;

/** Spatial grid cell size in px (src/sim/spatial.ts). Performance tuning, not balance. */
export const GRID_CELL = 64;

/**
 * Bounds of a projectile's hit-list ring (src/sim/projectiles.ts), in unit ids. The world sizes
 * the ring once per match from the content (`CompiledContent.hitListCap`, G1 F4): the largest
 * interned pierce × the most ids one hit can record (the unit plus every extra child of its
 * deepest overkill), clamped to [HIT_LIST_MIN, HIT_LIST_MAX]. Past the cap the OLDEST id is
 * forgotten (the bounded fallback; only pierce buffs or huge fan-outs can get there). Memory and
 * perf tuning, not balance: `hasHit` scans only the used entries, so low-pierce shots cost the
 * same whatever the cap.
 */
export const HIT_LIST_MIN = 32;
export const HIT_LIST_MAX = 256;
