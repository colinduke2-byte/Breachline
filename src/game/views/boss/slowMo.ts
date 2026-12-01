/**
 * P7-52 visual slow-mo on a boss's final kill. Nothing in the sim changes: the Game scene scales
 * the frame time it feeds the fixed stepper by `bossSlowMo.scale(now)` for 150 ms, so the world
 * simply paces slower (whole ticks, determinism untouched). Off on Graphics Low and under Reduce
 * motion (the caller of `trigger` checks).
 *
 * Example (Game.ts):
 *   const n = this.stepper.advance(delta * bossSlowMo.scale(time), world.state.speed);
 */
import { slowMoFactor } from './bossFxMath';

class BossSlowMo {
  private start = -Infinity;

  /** Start (or restart) the slow-mo at scene time `now` (ms). */
  trigger(now: number): void {
    this.start = now;
  }

  /** Pacing factor at scene time `now`: < 1 during the slow-mo, else 1. */
  scale(now: number): number {
    return this.start === -Infinity ? 1 : slowMoFactor(now - this.start);
  }

  reset(): void {
    this.start = -Infinity;
  }
}

/** The one slow-mo clock (BossExplosions triggers it, Game.ts reads it). */
export const bossSlowMo = new BossSlowMo();
