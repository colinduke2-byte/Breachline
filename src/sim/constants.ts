/** Engine constants (not balance). Balance numbers live in `src/data/`. */

/** Fixed simulation rate. Never changes; fast-forward runs more ticks per frame. */
export const TICK_RATE = 60;
/** Seconds per tick. */
export const DT = 1 / TICK_RATE;
/** Seconds → whole ticks (rounded). Use for every data-time → tick conversion. */
export const secondsToTicks = (s: number): number => Math.round(s * TICK_RATE);
/** Snapshot format version. Bump with a migration in `src/meta/` when the shape changes. */
export const SNAPSHOT_VERSION = 3;

/**
 * Safety clamp on the combined rate-buff factor (src/sim/buffs.ts `rateFactor`). NOT a balance
 * knob: legitimate content stays far below it. It bounds shots per tick so a runaway stack of
 * buffs can't stall the sim.
 */
export const MAX_RATE_FACTOR = 16;

/** Spatial grid cell size in px (src/sim/spatial.ts). Performance tuning, not balance. */
export const GRID_CELL = 64;

/**
 * Unit ids a projectile remembers (src/sim/projectiles.ts). A ring buffer: past this many hits
 * the OLDEST entry is forgotten. Units hit that long ago are far behind a fast projectile.
 */
export const HIT_LIST_CAP = 32;
