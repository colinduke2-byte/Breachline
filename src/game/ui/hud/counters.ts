/**
 * P7-20: animated top-bar counters. Cash and lives tick toward a new value over
 * `COUNTER.tickMs` (ease-out) instead of jumping; Reduce motion snaps. A drop in lives (a leak)
 * starts a short red flash. Pure (no Phaser) and allocation-free per frame: `Hud` calls
 * `set` when the VM changes and `value` / `flash` every frame while `animating`.
 */

/** Counter tuning (presentation). */
export const COUNTER = {
  /** Time to reach a new value (ms). */
  tickMs: 250,
  /** Leak flash length (ms) and its peak alpha. */
  flashMs: 450,
  flashAlpha: 0.85,
} as const;

/** One number shown on screen that eases toward its latest target. */
export class TickingCounter {
  private from = 0;
  private to = 0;
  private start = 0;
  private flashAt = -Infinity;
  private primed = false;

  /**
   * New target at `now` (ms). The first call snaps (no tick from 0 at match start); so does
   * `reduce`. Returns true when the value went down (for lives: a leak).
   */
  set(target: number, now: number, reduce: boolean): boolean {
    if (!this.primed || reduce) {
      const down = this.primed && target < this.to;
      this.primed = true;
      this.from = target;
      this.to = target;
      this.start = now;
      return down;
    }
    if (target === this.to) return false;
    const down = target < this.to;
    this.from = this.value(now); // continue from what is on screen
    this.to = target;
    this.start = now;
    return down;
  }

  /** Mark a leak flash starting at `now` (skipped under Reduce motion by the caller). */
  flashAtTime(now: number): void {
    this.flashAt = now;
  }

  /** The (integer) value to show at `now`. */
  value(now: number): number {
    const t = (now - this.start) / COUNTER.tickMs;
    if (t >= 1 || this.from === this.to) return this.to;
    const k = t <= 0 ? 0 : 1 - (1 - t) * (1 - t); // ease-out quad
    return Math.round(this.from + (this.to - this.from) * k);
  }

  /** Flash overlay alpha at `now` (0 when no flash is running). Linear fade from the peak. */
  flash(now: number): number {
    const t = (now - this.flashAt) / COUNTER.flashMs;
    if (t < 0 || t >= 1) return 0;
    return COUNTER.flashAlpha * (1 - t);
  }

  /** True while the value or the flash still changes (the Hud polls only then). */
  animating(now: number): boolean {
    return this.value(now) !== this.to || this.flash(now) > 0;
  }

  /** The latest target. */
  get target(): number {
    return this.to;
  }
}
