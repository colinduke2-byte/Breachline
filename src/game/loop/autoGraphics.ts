/**
 * Graphics: Auto (P5-30, G7 F1). Pure, no Phaser, allocation-free per frame: feed it frame
 * intervals while the match runs unpaused (build phase included: the post stack costs the same
 * with no units on screen) and it tells you when to switch between High and Low.
 *
 * Each `windowMs` of fed time closes a window; its p50 and p95 frame intervals decide:
 * - High and p95 > `dropAboveMs`: switch to Low (`feed` returns `'low'`; toast + save the hint).
 *   - G7 F1 steady cap: when the window is STEADY (p95 - p50 <= `capJitterMs`) at a capped rate
 *     (p50 in `capP50MinMs..capP50MaxMs`, i.e. a 30 fps rAF cap such as iOS Low Power Mode), Auto
 *     does not call it struggling yet. It PROBES: switches to Low (`'probe'`, no toast) for one
 *     window. If Low is just as slow (p50 still >= `capP50MinMs`) the cap is external, so it goes
 *     back to High (`'high'`) and ignores steady capped windows for the rest of the page load.
 *     If Low is faster, the device was struggling: the probe becomes a real drop (`'low'`).
 * - Low and p95 < `raiseBelowMs` for `raiseWindows` windows in a row: back to High (`'high'`),
 *   unless Auto dropped in THIS match (G7 F1: no second stutter episode per match) or it has
 *   dropped `maxDrops` times overall (then it stays Low until the hint expires).
 * Frames above `clampAboveMs` count as `clampAboveMs` (a lone hitch is one frame of a window and
 * stays out of its p95; a device that is slow on EVERY frame still drops), and the first
 * `warmupMs` after construction or a switch are not measured (texture uploads, the switch).
 *
 * The percentiles come from a 1 ms histogram (`clampAboveMs + 1` bins), so a window costs
 * O(bins) once and nothing per frame. Usage (see scenes/Game.ts):
 *
 *   const session = loadAutoSession(storage, Date.now()); // once per page load (autoGraphicsHint)
 *   const auto = new AutoGraphics(AUTO_GRAPHICS, session); // once per match
 *   // each frame the match runs unpaused (build phase too):
 *   const sw = auto.feed(deltaMs);
 *   if (sw) applyGraphics(); // reads auto.low
 *   if (sw === 'low') toast();
 *   if (sw === 'low' || sw === 'high') saveAutoSession(storage, session, Date.now());
 *
 * `AutoGraphicsSession` carries the decision across matches and, through `autoGraphicsHint.ts`,
 * across launches (a phone that needed Low starts on Low next time instead of stuttering again).
 */
export interface AutoGraphicsOptions {
  windowMs: number;
  warmupMs: number;
  dropAboveMs: number;
  raiseBelowMs: number;
  raiseWindows: number;
  maxDrops: number;
  clampAboveMs: number;
  /**
   * G7 F1 steady-cap detection (all three set, or the probe is off): a window with
   * p95 - p50 <= `capJitterMs` and p50 within `capP50MinMs..capP50MaxMs` looks like a rAF cap.
   */
  capJitterMs?: number;
  capP50MinMs?: number;
  capP50MaxMs?: number;
}

/**
 * Auto's state that outlives a match. `low` and `drops` persist across launches
 * (`autoGraphicsHint.ts`); `capped` (a steady external frame cap was seen) is per page load.
 */
export interface AutoGraphicsSession {
  low: boolean;
  drops: number;
  capped?: boolean;
}

/**
 * What to apply after a `feed`: `'low'` (dropped: toast, save), `'high'` (raised, or a cap probe
 * ended: save), `'probe'` (Low for one window to test a steady cap: no toast, do not save), null.
 */
export type AutoSwitch = 'low' | 'high' | 'probe' | null;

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
  /** G7 F1: Auto dropped during this match (instance): no raise back until the next match. */
  private droppedHere = false;
  /** G7 F1: a steady-cap probe is running (Low for one window). */
  private probeActive = false;
  /** p95 of the last closed window (ms), -1 before the first (debug overlay / tests). */
  lastP95 = -1;
  /** p50 of the last closed window (ms), -1 before the first. */
  lastP50 = -1;

  constructor(
    private readonly o: AutoGraphicsOptions,
    private readonly session: AutoGraphicsSession = { low: false, drops: 0 },
  ) {
    this.bins = new Uint32Array(Math.max(1, Math.floor(o.clampAboveMs)) + 1);
    this.warmup = o.warmupMs;
  }

  /** True when Auto currently wants Low (a probe counts). */
  get low(): boolean {
    return this.session.low;
  }

  /** Times Auto dropped to Low (persisted across launches by the hint). */
  get drops(): number {
    return this.session.drops;
  }

  /** True while a steady-cap probe runs. */
  get probing(): boolean {
    return this.probeActive;
  }

  /** True when the window looks like a steady external frame cap (G7 F1). */
  private steadyCap(p50: number, p95: number): boolean {
    const { capJitterMs, capP50MinMs, capP50MaxMs } = this.o;
    if (capJitterMs === undefined || capP50MinMs === undefined || capP50MaxMs === undefined) {
      return false;
    }
    return p95 - p50 <= capJitterMs && p50 >= capP50MinMs && p50 <= capP50MaxMs;
  }

  /**
   * Feed one frame interval (ms) while the match runs unpaused. Returns the switch to apply, or
   * null. Do not feed paused or hidden frames.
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
    const p50 = histogramPercentile(this.bins, this.total, 50);
    this.resetWindow();
    this.lastP95 = p95;
    this.lastP50 = p50;
    const s = this.session;
    if (this.probeActive) {
      this.probeActive = false;
      if (p50 >= (this.o.capP50MinMs ?? Infinity)) {
        // Low is as slow as High: the rate is capped from outside, High costs nothing extra.
        s.low = false;
        s.capped = true;
        this.warmup = this.o.warmupMs;
        return 'high';
      }
      // Low is faster: High really was too heavy. The probe becomes the drop.
      s.drops++;
      this.droppedHere = true;
      return 'low';
    }
    if (!s.low) {
      if (p95 > this.o.dropAboveMs) {
        const cap = this.steadyCap(p50, p95);
        if (cap && s.capped) return null; // a known external cap: High costs nothing extra
        this.goodWindows = 0;
        this.warmup = this.o.warmupMs;
        s.low = true;
        if (cap) {
          this.probeActive = true;
          return 'probe';
        }
        s.drops++;
        this.droppedHere = true;
        return 'low';
      }
      return null;
    }
    if (this.droppedHere || s.drops >= this.o.maxDrops) return null;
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
