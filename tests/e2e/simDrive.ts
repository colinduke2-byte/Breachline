import type { Page } from '@playwright/test';

/**
 * G5-D2: drive the live match's sim deterministically from a spec instead of waiting wall-clock
 * time for the game loop.
 *
 * Why: on CI's software-GL Chromium the game renders ~8-15 fps. Phaser clamps the frame delta to
 * 16.7 ms for its first 120 frames (`TimeStep` cool-down) and the stepper is fed that delta, so
 * the sim runs at fps/60 of real time; and the HUD's remembered speed (P5-53) presses the speed
 * button back to the player's last choice (1x on a fresh profile) when a round starts, undoing a
 * `setSpeed` the spec enqueued. A round that takes 10 s of sim time then needs well over 60 s.
 *
 * `world.tick()` from the page is the same call the game loop makes (`GameScene.frame`), so every
 * listener runs exactly as in play: the MatchSession autosave at `roundEnded`, tower XP, audio
 * events. Queued commands (`world.enqueue`) apply on the first tick. Ticks run in chunks of
 * `chunk` per `page.evaluate`, so the page still renders between chunks.
 *
 * Pattern (see meta.spec.ts):
 *   await enqueue(page, [{ type: 'placeTower', ... }, { type: 'startRound' }]);
 *   await tickUntil(page, { round: 1, phase: 'build' });
 */

export interface SimTarget {
  /** Stop once `state.round >= round` (and `phase` matches, if given). */
  round: number;
  phase?: 'build' | 'round';
}

export interface SimReached {
  round: number;
  phase: string;
  tick: number;
}

/** Queue sim commands on the live world (`__breachlineTest.world.enqueue`). */
export async function enqueue(page: Page, commands: readonly Record<string, unknown>[]) {
  await page.evaluate((cmds) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = (window as any).__breachlineTest.world;
    for (const c of cmds) w.enqueue(c);
  }, commands);
}

/**
 * Tick the live world until `target` (at most `maxTicks`, default 30 sim-minutes). Throws if the
 * match ends (won / lost) or the budget runs out first, with the state it stopped at.
 */
export async function tickUntil(
  page: Page,
  target: SimTarget,
  opts: { chunk?: number; maxTicks?: number } = {},
): Promise<SimReached> {
  const chunk = opts.chunk ?? 600;
  const maxTicks = opts.maxTicks ?? 60 * 60 * 30;
  let spent = 0;
  for (;;) {
    const r = await page.evaluate(
      ({ t, n }) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const w = (window as any).__breachlineTest.world;
        const hit = (): boolean =>
          w.state.round >= t.round && (t.phase === undefined || w.state.phase === t.phase);
        let i = 0;
        // Always tick once so queued commands apply even if the target already holds.
        for (; i < n && !w.isOver && (i === 0 || !hit()); i++) w.tick();
        return {
          done: hit() && i > 0,
          over: w.isOver as boolean,
          ran: i,
          round: w.state.round as number,
          phase: w.state.phase as string,
          tick: w.state.tick as number,
        };
      },
      { t: target, n: chunk },
    );
    spent += r.ran;
    const at = { round: r.round, phase: r.phase, tick: r.tick };
    if (r.done) return at;
    if (r.over)
      throw new Error(`match ended before ${JSON.stringify(target)}: ${JSON.stringify(at)}`);
    if (spent >= maxTicks)
      throw new Error(`no ${JSON.stringify(target)} in ${spent} ticks: ${JSON.stringify(at)}`);
  }
}

/** Tick exactly `n` sim ticks (stops early if the match ends). Returns ticks run. */
export async function tickFor(page: Page, n: number): Promise<number> {
  return page.evaluate((count) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = (window as any).__breachlineTest.world;
    let i = 0;
    for (; i < count && !w.isOver; i++) w.tick();
    return i;
  }, n);
}

/**
 * Tick until `done(world)` holds (checked after every tick; `done` runs in the page, so it must be
 * self-contained). Throws after `maxTicks` (default 60 sim-seconds) or when the match ends first.
 */
export async function tickUntilCond(
  page: Page,
  done: (world: any) => boolean, // eslint-disable-line @typescript-eslint/no-explicit-any
  opts: { chunk?: number; maxTicks?: number } = {},
): Promise<number> {
  const chunk = opts.chunk ?? 300;
  const maxTicks = opts.maxTicks ?? 60 * 60;
  let spent = 0;
  for (;;) {
    const r = await page.evaluate(
      ({ src, n }) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const w = (window as any).__breachlineTest.world;
        const f = new Function('w', `return (${src})(w);`) as (w: unknown) => boolean;
        let i = 0;
        let hit = false;
        for (; i < n && !w.isOver; i++) {
          w.tick();
          if (f(w)) {
            hit = true;
            i++;
            break;
          }
        }
        return { hit, ran: i, over: w.isOver as boolean };
      },
      { src: done.toString(), n: chunk },
    );
    spent += r.ran;
    if (r.hit) return spent;
    if (r.over) throw new Error(`match ended after ${spent} ticks before the condition held`);
    if (spent >= maxTicks) throw new Error(`condition not met in ${spent} ticks`);
  }
}
