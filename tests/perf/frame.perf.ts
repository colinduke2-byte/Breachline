/**
 * P4-02 frame-time scenarios, measured with the in-game FrameOverlay (`__breachlineTest.stats()`).
 *
 * Scenarios (all seeded, `touch=0`, speed 1 unless noted):
 * - r1: standard round 1, two Pulse Turrets (early game).
 * - r40: sandbox, skip to round 40 (boss round), 24 mixed towers upgraded 4/2, sampled while the
 *   boss is alive.
 * - r80: sandbox, skip to round 80 (Titan + swarm), same 24 towers, sampled while the Titan lives.
 * - stress1500: sandbox `?stress=1500` (round 1 = 1,500 tightly spaced units), 4 towers.
 *
 * Each scenario runs at every rate in `PERF_THROTTLE` (default `1,4`). cpu = PRE_STEP→POST_RENDER
 * (our JS + Phaser's render submission), frame = frame interval. In this container the frame
 * interval is bound by software GL (llvmpipe), so cpu is the number to compare.
 */
import { writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */

interface Sample {
  updateMs: number;
  maxUpdateMs: number;
  cpuMs: number;
  maxCpuMs: number;
  frameMs: number;
  simMs: number;
  units: number;
  projectiles: number;
}

export interface PerfRow {
  scenario: string;
  throttle: number;
  /** Main-thread JavaScript per frame (CPU profile: everything but native/idle), ms. */
  jsMs: number;
  updateMs: number;
  maxUpdateMs: number;
  cpuMs: number;
  maxCpuMs: number;
  frameMs: number;
  fps: number;
  simMs: number;
  peakUnits: number;
  peakProjectiles: number;
}

const THROTTLES = (process.env.PERF_THROTTLE ?? '1,4').split(',').map(Number);
const ONLY = process.env.PERF_ONLY;
const rows: PerfRow[] = [];
const STRESS_UNITS = 1500;
const STRESS_BATCH = 50;

const TOWER_MIX = [
  'pulse-turret',
  'scatter-node',
  'rail-sniper',
  'missile-battery',
  'cryo-emitter',
  'arc-coil',
  'drone-bay',
  'laser-lance',
];

async function boot(page: Page, query: string): Promise<void> {
  await page.goto(`/?${query}`);
  await expect
    .poll(() => page.evaluate(() => (window as any).__breachlineTest !== undefined), {
      timeout: 30_000,
    })
    .toBe(true);
  await page.waitForTimeout(500);
}

/** Places up to `n` towers on a grid of candidate spots (port actions only), then upgrades 4/2. */
async function placeTowers(page: Page, n: number, mix: readonly string[]): Promise<number> {
  return page.evaluate(
    ({ n, mix }) => {
      const h = (window as any).__breachlineTest;
      const port = h.port;
      let placed = 0;
      outer: for (let y = 70; y < 860; y += 90) {
        for (let x = 70; x < 1220; x += 90) {
          if (placed >= n) break outer;
          port.beginPlacement(mix[placed % mix.length]);
          port.setGhost(x, y);
          const r = port.placementResult();
          if (r && r.ok) {
            port.confirmPlacement();
            placed++;
          } else port.cancelPlacement();
        }
      }
      return placed;
    },
    { n, mix },
  );
}

async function upgradeAll(page: Page): Promise<void> {
  // One tick between upgrades so each enqueued command applies before the next check.
  for (const path of [0, 0, 0, 0, 1, 1] as const) {
    await page.evaluate((path) => {
      const h = (window as any).__breachlineTest;
      for (const t of h.world.towerList()) h.port.upgrade(t.state.id, path);
    }, path);
    await page.waitForTimeout(120);
  }
}

const phase = (page: Page): Promise<string> =>
  page.evaluate(() => (window as any).__breachlineTest.world.state.phase);
const speedOf = (page: Page): Promise<number> =>
  page.evaluate(() => (window as any).__breachlineTest.world.state.speed);

/** Starts the round, then fast-forwards to `speed` (each step waits until the sim applied it). */
async function start(page: Page, speed: number): Promise<void> {
  await page.evaluate(() => (window as any).__breachlineTest.port.startOrFastForward());
  await expect.poll(() => phase(page), { timeout: 30_000 }).toBe('round');
  for (let s = 1; s < speed; s++) {
    await page.evaluate(() => (window as any).__breachlineTest.port.startOrFastForward());
    await expect.poll(() => speedOf(page), { timeout: 30_000 }).toBe(s + 1);
  }
}

async function sample(page: Page): Promise<Sample> {
  return page.evaluate(() => {
    const h = (window as any).__breachlineTest;
    const s = h.stats();
    const c = h.counts();
    return {
      updateMs: s.updateMs ?? NaN,
      maxUpdateMs: s.maxUpdateMs ?? NaN,
      cpuMs: s.cpuMs,
      maxCpuMs: s.maxCpuMs,
      frameMs: s.frameMs,
      simMs: s.simMs,
      units: c.units,
      projectiles: c.projectiles,
    };
  });
}

const bossAlive = (page: Page): Promise<boolean> =>
  page.evaluate(() => (window as any).__breachlineTest.port.getViewModel().boss != null);

async function measure(
  page: Page,
  scenario: string,
  throttle: number,
  ready: () => Promise<boolean>,
  count = 6,
  /**
   * true: refill the whole 60-frame window after `ready` (r1, stress: keeps boot / setup frames
   * out). false: a short settle only (boss rounds: the boss would die during a full refill; the
   * earlier frames are frames of the same round).
   */
  refill = true,
): Promise<void> {
  await expect.poll(ready, { timeout: 90_000, intervals: [250] }).toBe(true);
  // Refill the 60-frame window entirely after `ready` (no boot or setup frames in it).
  const f0 = (await sample(page)).frameMs;
  await page.waitForTimeout(
    refill ? Math.min(20_000, Math.max(2000, f0 * 70)) : throttle > 1 ? 1500 : 1000,
  );
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
  await cdp.send('Profiler.start');
  const ss: Sample[] = [];
  for (let k = 0; k < count; k++) {
    ss.push(await sample(page));
    await page.waitForTimeout(throttle > 1 ? 1500 : 1000);
  }
  const { profile } = await cdp.send('Profiler.stop');
  await cdp.detach();
  const avg = (f: (s: Sample) => number): number => ss.reduce((a, s) => a + f(s), 0) / ss.length;
  const jsMs = jsPerFrame(
    profile,
    avg((s) => s.frameMs),
  );
  const row: PerfRow = {
    scenario,
    throttle,
    jsMs,
    updateMs: avg((s) => s.updateMs),
    maxUpdateMs: Math.max(...ss.map((s) => s.maxUpdateMs)),
    cpuMs: avg((s) => s.cpuMs),
    maxCpuMs: Math.max(...ss.map((s) => s.maxCpuMs)),
    frameMs: avg((s) => s.frameMs),
    fps: 1000 / avg((s) => s.frameMs),
    simMs: avg((s) => s.simMs),
    peakUnits: Math.max(...ss.map((s) => s.units)),
    peakProjectiles: Math.max(...ss.map((s) => s.projectiles)),
  };
  rows.push(row);
  console.log(
    `[perf] ${scenario} x${throttle}: js ${row.jsMs.toFixed(2)} ms/frame, update ${row.updateMs.toFixed(2)} ms (max ${row.maxUpdateMs.toFixed(1)}) cpu ${row.cpuMs.toFixed(2)} ms (max ${row.maxCpuMs.toFixed(1)}) ` +
      `frame ${row.frameMs.toFixed(1)} ms (${row.fps.toFixed(0)} fps) sim ${row.simMs.toFixed(2)} ms ` +
      `units ${row.peakUnits} proj ${row.peakProjectiles}`,
  );
}

interface CpuProfile {
  nodes: { id: number; callFrame: { functionName: string } }[];
  samples?: number[];
}

/**
 * JS time per frame from a CDP CPU profile: samples whose leaf is not `(program)` (native: GL
 * calls waiting on the software GPU, compositing), `(idle)` or `(root)`: their share of the wall
 * time, times the average frame interval.
 */
function jsPerFrame(p: CpuProfile, frameMs: number): number {
  const names = new Map(p.nodes.map((n) => [n.id, n.callFrame.functionName]));
  const samples = p.samples ?? [];
  let js = 0;
  for (const id of samples) {
    const n = names.get(id) ?? '';
    if (n !== '(program)' && n !== '(idle)' && n !== '(root)') js++;
  }
  return samples.length > 0 ? (js / samples.length) * frameMs : 0;
}

async function throttleCpu(page: Page, rate: number): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
}

const SCENARIOS: Record<string, (page: Page, throttle: number) => Promise<void>> = {
  r1: async (page, throttle) => {
    await boot(page, 'seed=1&debug=1&touch=0&difficulty=hard');
    await placeTowers(page, 2, ['pulse-turret']);
    await throttleCpu(page, throttle);
    await start(page, 1);
    await measure(page, 'r1', throttle, async () => (await sample(page)).units >= 1, 5);
  },
  r40: async (page, throttle) => {
    await boot(page, 'seed=1&debug=1&touch=0&difficulty=hard&mode=sandbox');
    await placeTowers(page, 24, TOWER_MIX);
    await upgradeAll(page);
    await page.evaluate(() => (window as any).__breachlineTest.port.sandboxSkipToRound(40));
    await page.waitForTimeout(200);
    await throttleCpu(page, throttle);
    await start(page, 1);
    await measure(page, 'r40 boss', throttle, () => bossAlive(page), 4, false);
  },
  r80: async (page, throttle) => {
    await boot(page, 'seed=1&debug=1&touch=0&difficulty=hard&mode=sandbox');
    await placeTowers(page, 24, TOWER_MIX);
    await upgradeAll(page);
    await page.evaluate(() => (window as any).__breachlineTest.port.sandboxSkipToRound(80));
    await page.waitForTimeout(200);
    await throttleCpu(page, throttle);
    await start(page, 1);
    await measure(page, 'r80 Titan', throttle, () => bossAlive(page), 4, false);
  },
  stress1500: async (page, throttle) => {
    // No towers: a pure unit-render stress. The round runs; 1,500 basic units are added with the
    // sandbox spawn command in batches, so they spread along the first stretch of the path.
    await boot(page, 'seed=1&debug=1&touch=0&difficulty=hard&mode=sandbox');
    await throttleCpu(page, throttle);
    await start(page, 1);
    for (let k = 0; k < STRESS_UNITS / STRESS_BATCH; k++) {
      await page.evaluate(
        ({ n, k }) => {
          const types = ['spark', 'drone', 'striker', 'plated'];
          const port = (window as any).__breachlineTest.port;
          for (let i = 0; i < n; i++) port.sandboxSpawn(types[(k + i) % types.length], [], 0);
        },
        { n: STRESS_BATCH, k },
      );
      await page.waitForTimeout(250);
    }
    await measure(
      page,
      'stress 1500',
      throttle,
      async () => (await sample(page)).units >= STRESS_UNITS,
    );
  },
};

for (const [name, run] of Object.entries(SCENARIOS)) {
  if (ONLY && !ONLY.split(',').includes(name)) continue;
  for (const t of THROTTLES) {
    test(`${name} x${t}`, async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await run(page, t);
      expect(errors).toEqual([]);
    });
  }
}

test.afterAll(() => {
  if (process.env.PERF_OUT) writeFileSync(process.env.PERF_OUT, JSON.stringify(rows, null, 2));
});
