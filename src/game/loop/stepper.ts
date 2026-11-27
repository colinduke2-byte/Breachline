/**
 * Fixed-step accumulator for the render loop (PLAN §2.5). Pure, allocation-free, unit-tested in
 * tests/game/stepper.test.ts.
 *
 * Each rendered frame: `n = stepper.advance(frameMs, speed)`, run `world.tick()` n times, then
 * draw with `stepper.alpha` (0..1) as the interpolation factor between `prev*` and current
 * positions.
 *
 * Spiral-of-death guard: frame time is clamped to `maxFrameMs`, and at most
 * `maxStepsPerSpeed × speed` ticks run per frame. When the cap is hit, the backlog is DROPPED
 * (the sim runs slower than real time on that frame instead of trying to catch up forever).
 */
export interface StepperOptions {
  /** Milliseconds per sim tick (1000 / 60). */
  stepMs: number;
  maxFrameMs: number;
  maxStepsPerSpeed: number;
}

export class FixedStepper {
  private acc = 0;
  /** Ticks dropped by the catch-up cap since construction (perf diagnostics). */
  dropped = 0;

  constructor(private readonly opts: StepperOptions) {}

  /** Add a frame's real time × speed; returns how many ticks to run now. */
  advance(frameMs: number, speed: number): number {
    const o = this.opts;
    const ms = frameMs > 0 ? (frameMs < o.maxFrameMs ? frameMs : o.maxFrameMs) : 0;
    this.acc += ms * (speed > 0 ? speed : 0);
    let n = Math.floor(this.acc / o.stepMs);
    const cap = o.maxStepsPerSpeed * Math.max(1, speed);
    if (n > cap) {
      this.dropped += n - cap;
      n = cap;
      this.acc = 0;
      return n;
    }
    this.acc -= n * o.stepMs;
    // Floating-point guard: keep alpha strictly inside [0, 1).
    if (this.acc < 0) this.acc = 0;
    if (this.acc >= o.stepMs) this.acc = o.stepMs * 0.999;
    return n;
  }

  /** Interpolation factor for rendering, in [0, 1). */
  get alpha(): number {
    return this.acc / this.opts.stepMs;
  }

  /** Forget leftover time (after a pause, restart or visibility change). */
  reset(): void {
    this.acc = 0;
  }
}
