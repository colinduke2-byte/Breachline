/** Engine constants (not balance). Balance numbers live in `src/data/`. */

/** Fixed simulation rate. Never changes; fast-forward runs more ticks per frame. */
export const TICK_RATE = 60;
/** Seconds per tick. */
export const DT = 1 / TICK_RATE;
/** Seconds → whole ticks (rounded). Use for every data-time → tick conversion. */
export const secondsToTicks = (s: number): number => Math.round(s * TICK_RATE);
/** Snapshot format version. Bump with a migration in `src/meta/` when the shape changes. */
export const SNAPSHOT_VERSION = 2;
