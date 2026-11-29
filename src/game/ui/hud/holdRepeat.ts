/** P5-53: hold-to-repeat timing for the upgrade button. Pure; the HUD feeds it `now` (ms). */
import { HOLD_REPEAT } from './qolConfig';

export class HoldRepeater {
  private startedAt = -1;
  private fired = 0;
  private active = false;

  constructor(
    private readonly delayMs: number = HOLD_REPEAT.delayMs,
    private readonly intervalMs: number = HOLD_REPEAT.intervalMs,
  ) {}

  get holding(): boolean {
    return this.active;
  }

  start(now: number): void {
    this.active = true;
    this.startedAt = now;
    this.fired = 0;
  }

  /** Stops; returns true when at least one repeat fired (the release must not buy again). */
  stop(): boolean {
    const fired = this.fired > 0;
    this.active = false;
    this.startedAt = -1;
    return fired;
  }

  /** How many repeats are due at `now` (at most one per call: rebuilds happen between). */
  poll(now: number): number {
    if (!this.active) return 0;
    const due = now - this.startedAt - this.delayMs;
    if (due < 0) return 0;
    const owed = 1 + Math.floor(due / this.intervalMs);
    if (owed <= this.fired) return 0;
    this.fired++;
    return 1;
  }
}
