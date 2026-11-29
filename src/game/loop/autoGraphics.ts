/**
 * Graphics: Auto (P5-30). Pure, no Phaser, allocation-free per frame: feed it frame intervals
 * while a round is running and it tells you when to switch between High and Low.
 *
 * Each `windowMs` of fed time closes a window; its p95 frame interval decides:
 * - High and p95 > `dropAboveMs`: switch to Low (`feed` returns `'low'`).
 * - Low and p95 < `raiseBelowMs` for `raiseWindows` windows in a row: back to High (`'high'`),
 *   unless it has already dropped `maxDrops` times (then it stays Low: hysteresis + a flap cap).
 * Frames above `clampAboveMs` count as `clampAboveMs` (a lone hitch is one frame of a window and
 * stays out of its p95; a device that is slow on EVERY frame still drops), and the first
 * `warmupMs` after construction or a switch are not measured (texture uploads, the switch).
 *
 * The p95 comes from a 1 ms histogram (`clampAboveMs + 1` bins), so a window costs O(bins) once
 * and nothing per frame. Usage (see scenes/Game.ts):
 *
 *   const auto = new AutoGraphics(AUTO_GRAPHICS, autoSession);
 *   // each frame, only while a round runs unpaused:
 *   const sw = auto.feed(deltaMs);
 *   if (sw === 'low') { applyLow(); toast(); } else if (sw === 'high') applyHigh();
 *
 * `AutoGraphicsSession` carries the decision across matches in one page load (a phone that
 * needed Low in one match starts the next one on Low).
 */
export interface AutoGraphicsOptions {
  windowMs: number;
  warmupMs: number;
  dropAboveMs: number;
  raiseBelowMs: number;
  raiseWindows: number;
  maxDrops: number;
  clampAboveMs: number;
}

/** Auto's state that outlives a match (module-level in the scene, one per page load). */
export interface AutoGraphicsSession {
  low: boolean;
  drops: number;
}

export type AutoSwitch = 'low' | 'high' | null;

/** Nearest-rank percentile `p` (0..100) of a 1 ms histogram with `total` samples. Pure. */
export function histogramPercentile(bins: ArrayLike<number>, total: number, p: number): number {
  if (total <= 0) return 0;
  const rank = Math.max(1, Math.ceil((p / 100) * total));
  let acc = 0;
  for (let i = 0; i < bins.length; i++) {
    acc += bins[i] as number;
    if (acc >= rank) return i;
  }
  return bins.length - 1;
}

export class AutoGraphics {
  private readonly bins: Uint32Array;
  private total = 0;
  private windowElapsed = 0;
  private warmup: number;
  private goodWindows = 0;
  /** p95 of the last closed window (ms), -1 before the first (debug overlay / tests). */
  lastP95 = -1;

  constructor(
    private readonly o: AutoGraphicsOptions,
    private readonly session: AutoGraphicsSession = { low: false, drops: 0 },
  ) {
    this.bins = new Uint32Array(Math.max(1, Math.floor(o.clampAboveMs)) + 1);
    this.warmup = o.warmupMs;
  }

  /** True when Auto currently wants Low. */
  get low(): boolean {
    return this.session.low;
  }

  /** Times Auto dropped to Low this page load. */
  get drops(): number {
    return this.session.drops;
  }

  /**
   * Feed one frame interval (ms) of a running round. Returns the switch to apply, or null.
   * Do not feed paused, hidden or build-phase frames.
   */
  feed(deltaMs: number): AutoSwitch {
    if (!(deltaMs > 0)) return null;
    if (this.warmup > 0) {
      this.warmup -= deltaMs;
      return null;
    }
    const top = this.bins.length - 1;
    const bin = deltaMs < top ? Math.floor(deltaMs) : top;
    this.bins[bin]!++;
    this.total++;
    this.windowElapsed += deltaMs;
    if (this.windowElapsed < this.o.windowMs) return null;
    const p95 = histogramPercentile(this.bins, this.total, 95);
    this.resetWindow();
    this.lastP95 = p95;
    const s = this.session;
    if (!s.low) {
      if (p95 > this.o.dropAboveMs) {
        s.low = true;
        s.drops++;
        this.goodWindows = 0;
        this.warmup = this.o.warmupMs;
        return 'low';
      }
      return null;
    }
    if (s.drops >= this.o.maxDrops) return null;
    this.goodWindows = p95 < this.o.raiseBelowMs ? this.goodWindows + 1 : 0;
    if (this.goodWindows >= this.o.raiseWindows) {
      s.low = false;
      this.goodWindows = 0;
      this.warmup = this.o.warmupMs;
      return 'high';
    }
    return null;
  }

  /** Drop the open window (after a pause or a scene change); the decision is kept. */
  resetWindow(): void {
    this.bins.fill(0);
    this.total = 0;
    this.windowElapsed = 0;
  }
}

/** The graphics level the views use: `'low'` when chosen, or when Auto has dropped. Pure. */
export function effectiveGraphicsLow(setting: 'auto' | 'low' | 'high', autoLow: boolean): boolean {
  return setting === 'low' || (setting === 'auto' && autoLow);
}
