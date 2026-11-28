/**
 * Low-tier device detection (PLAN §2.5, P4-02): measure the frame interval over the first seconds
 * of a match and, if it is slow, suggest Graphics: Low once. Pure (no Phaser): feed it frame
 * deltas, it answers `true` exactly once, when the window closes slow.
 *
 * Frames longer than `ignoreAboveMs` (tab switches, a GC pause during boot) are skipped, and the
 * first `warmupMs` (scene creation, texture uploads) are not measured.
 */
export interface LowTierOptions {
  /** Time (ms) ignored at the start. */
  warmupMs: number;
  /** Measuring window (ms) after the warm-up. */
  windowMs: number;
  /** Average frame interval (ms) above which the device is "low tier". */
  slowFrameMs: number;
  /** Frames longer than this are not counted. */
  ignoreAboveMs: number;
}

export class LowTierDetector {
  private elapsed = 0;
  private sum = 0;
  private frames = 0;
  private done = false;

  constructor(private readonly o: LowTierOptions) {}

  /** Feed one frame's delta. Returns true once, when the window ends with a slow average. */
  feed(deltaMs: number): boolean {
    if (this.done) return false;
    this.elapsed += deltaMs;
    if (this.elapsed <= this.o.warmupMs) return false;
    if (deltaMs > 0 && deltaMs <= this.o.ignoreAboveMs) {
      this.sum += deltaMs;
      this.frames++;
    }
    if (this.elapsed < this.o.warmupMs + this.o.windowMs) return false;
    this.done = true;
    return this.frames > 0 && this.sum / this.frames > this.o.slowFrameMs;
  }

  /** Average frame interval measured so far (ms), 0 before any frame counted. */
  get averageMs(): number {
    return this.frames > 0 ? this.sum / this.frames : 0;
  }

  get finished(): boolean {
    return this.done;
  }
}
