/**
 * G7-D1 (photosensitivity): the one shared gate for full-screen flashes. Every effect that
 * tints the WHOLE play area with a bright, short fade (the boss finale, a tower's T5 moment,
 * ability flashes such as Cataclysm or Tempest) must ask this gate first. A flash may start
 * only if no other full-screen flash started in the last `PHOTO_SAFETY.screenFlashMinGapMs`
 * (1 s), so full-screen flashes never come faster than 1 Hz, however they are mixed. A denied
 * flash is simply skipped; the rest of the effect (rings, particles, banner) still plays.
 *
 * Slow tints that are not flashes (the Absolute Zero frost wash, the boss entrance darken) do
 * not use the gate. Graphics Low and Reduce motion still turn the flashes off at the caller.
 *
 * Example (any renderer; `nowMs` is the scene clock):
 *   if (!reduce && screenFlashGate.request(nowMs)) this.flashStart = nowMs;
 *
 * Pure and allocation-free. One module instance, like `bossSlowMo`: the scene clocks are all
 * the same game clock. `reset()` on a new world (BossExplosions.setWorld does it).
 */
import { PHOTO_SAFETY } from './fxTuning';

export class ScreenFlashGate {
  private last = -Infinity;
  /** Flashes allowed / denied since the last reset (tests, debug). */
  allowed = 0;
  denied = 0;

  constructor(private readonly minGapMs: number = PHOTO_SAFETY.screenFlashMinGapMs) {}

  /**
   * Ask to start a full-screen flash at `nowMs`. True (and the gate is taken) when the last
   * allowed flash started at least `minGapMs` ago. A time BEFORE the last start is denied too:
   * renderers keep their own copy of the clock and some lag a frame behind the others. A new
   * world calls `reset()`.
   */
  request(nowMs: number): boolean {
    if (nowMs - this.last < this.minGapMs) {
      this.denied++;
      return false;
    }
    this.last = nowMs;
    this.allowed++;
    return true;
  }

  /** Start time of the last allowed flash (-Infinity if none). */
  get lastStart(): number {
    return this.last;
  }

  reset(): void {
    this.last = -Infinity;
    this.allowed = this.denied = 0;
  }
}

/** The one gate shared by every full-screen flash in the Game scene. */
export const screenFlashGate = new ScreenFlashGate();
