/**
 * P4-02 frame-time scenarios, measured with the in-game FrameOverlay (`__breachlineTest.stats()`).
 *
 * Scenarios (all seeded, `touch=0`, speed 1 unless noted):
 * - r1: standard round 1, two Pulse Turrets (early game).
 * - r40: sandbox, skip to round 40 (boss round), 24 mixed towers upgraded 4/2, sampled while the
 *   boss is alive.
 * - r80: sandbox, skip to round 80 (Titan + swarm), same 24 towers, sampled while the Titan lives.
 * - stress1500: sandbox `?stress=1500` (round 1 = 1,500 tightly spaced units), 4 towers.
 * - hard3x (G4 F4, the real Hard peak): sandbox Hard, 25 towers of every attacking type upgraded
 *   4/2 (chain arcs, beams, drones, freeze fields, splash, ...), round 70 at 3x speed, the swarm
 *   topped up to ~500 live units with mixed late-game types, Graphics High (FX on).
 * - hard3xLow: the same with Graphics Low (what the device tier would fall back to).
 * - hard3xT5 / hard3xT5Low / hard3xT5AB (G6 F5): the hard3x swarm with the same 25 towers on
 *   T5 builds (5-2-0 / 2-0-5 / 0-2-5 in turn, so every path's T5 fx is on screen) and every
 *   tower ability fired as soon as it is ready (point abilities on a live unit). AB interleaves
 *   High / Low like hard3xAB and is the row to read the Low / High ratio from.
 * - hard3xAuto (P5-30): the same with Graphics Auto (`?autogfx=1` turns it on under automation);
 *   asserts that Auto drops to Low on this (software GL) box and records the Low frames after it.
 * - hard3xAB (P5-30): the hard3x swarm, with Graphics switched High / Low every `AB_SLICE_MS` for
 *   `AB_SLICES` slices in the same page. Interleaving cancels the load drift of a shared box
 *   (separate High and Low runs differ 2x in sim ms/tick on identical work). Reports, per level,
 *   the median / p95 of render (cpu - sim) and of cpu at 60 fps, and Low / High ratios.
 *
 * Every row also reports the 50th / 95th / 99th percentile of the per-frame cpu time and frame
 * interval over the sampling window (recorded per frame by a listener the test installs), the
 * sim ticks per frame, and "cpu at 60 fps": software GL holds this container far below 60 fps,
 * so the stepper runs its catch-up cap (4 x speed ticks) every frame; that column rescales each
 * frame's sim share to `speed` ticks (what a 60 fps device runs) and keeps the per-frame rest.
 * Budget: 16.7 ms at x1, so about 67 ms at x4. It also counts the frames that ran a full
 * display-list depth sort (Phaser sorts the whole list after any add / setDepth).
 * P5-30 adds "render": per-frame cpu minus the sim share (views + HUD + Phaser's render
 * submission, the part Graphics Low can change; the sim is identical on every level), and the
 * number of visible display objects at the end of the window.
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
  /** Per-frame percentiles over the sampling window (ms). */
  p50CpuMs: number;
  p95CpuMs: number;
  p99CpuMs: number;
  p50FrameMs: number;
  p95FrameMs: number;
  p99FrameMs: number;
  frames: number;
  /** Sim ticks per rendered frame (speed at 60 fps; up to 4 x speed when frames are slow). */
  ticksPerFrame: number;
  /** Sim time per tick (ms). */
  simPerTickMs: number;
  /** Per-frame cpu rescaled to `speed` ticks per frame (see cpuAt60). */
  avgCpu60Ms: number;
  p95Cpu60Ms: number;
  p99Cpu60Ms: number;
  /** Share of frames that ran a full display-list depth sort, and the list length. */
  sortFrames: number;
  displayList: number;
  /** P5-30: per-frame cpu minus sim (views + HUD + render submission), avg and p95 (ms). */
  renderMs: number;
  p95RenderMs: number;
  /** P5-30: visible objects in the Game scene's display list, and unit overlay sprites. */
  drawnObjects: number;
  overlays: number;
  /** P5-30: the views ran Graphics Low during the window. */
  low: boolean;
}

const THROTTLES = (process.env.PERF_THROTTLE ?? '1,4').split(',').map(Number);
const ONLY = process.env.PERF_ONLY;
const rows: PerfRow[] = [];
const STRESS_UNITS = 1500;
const STRESS_BATCH = 50;

/** Every attacking tower type (G4 F4 heavy case). */
const HARD_MIX = [
  'arc-coil',
  'laser-lance',
  'drone-bay',
  'cryo-emitter',
  'missile-battery',
  'scatter-node',
  'pulse-turret',
  'rail-sniper',
  // P5-30: wave-5 towers
  'inferno',
  'radar',
  'gravity-well',
];
/** Late-Hard unit mix for the top-up spawner (all ground lane 0; the sim routes air types). */
const HARD_SWARM = [
  'plated',
  'prism',
  'hybrid',
  'cryo',
  'void',
  'racer',
  'swarmer',
  'bulwark',
  // P5-30: wave-5 units
  'aegis',
  'phantom',
  'mender',
  'burrower',
];
const HARD_LIVE = 500;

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

type Gfx = 'low' | 'high' | 'auto';

async function boot(page: Page, query: string, graphics?: Gfx): Promise<void> {
  if (graphics) {
    await page.addInitScript((g) => {
      // G5 F8: settingsVersion marks it as an explicit choice (else 'high' migrates to 'auto')
      localStorage.setItem(
        'breachline.settings.v1',
        JSON.stringify({ graphics: g, settingsVersion: 2 }),
      );
    }, graphics);
  }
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

/**
 * G6 F5: T5 builds by tower index (5-2-0, 2-0-5, 0-2-5): the T5 path first, then the T2 path.
 * Sandbox has infinite cash and no XP gates; one tick between rounds of buys.
 */
const T5_BUILDS: readonly (readonly number[])[] = [
  [0, 0, 0, 0, 0, 1, 1],
  [2, 2, 2, 2, 2, 0, 0],
  [2, 2, 2, 2, 2, 1, 1],
];
async function upgradeAllT5(page: Page): Promise<void> {
  for (let step = 0; step < 7; step++) {
    await page.evaluate(
      ({ step, builds }) => {
        const h = (window as any).__breachlineTest;
        h.world.towerList().forEach((t: any, i: number) => {
          h.port.upgrade(t.state.id, builds[i % builds.length]![step]);
        });
      },
      { step, builds: T5_BUILDS },
    );
    await page.waitForTimeout(120);
  }
  const tiers: number[][] = await page.evaluate(() =>
    (window as any).__breachlineTest.world.towerList().map((t: any) => [...t.state.tiers]),
  );
  const t5 = tiers.filter((t) => t.includes(5) && t.reduce((a, x) => a + x, 0) === 7).length;
  console.log(`[perf]   T5 builds: ${t5} / ${tiers.length} towers at 5+2`);
  expect(t5).toBeGreaterThanOrEqual(tiers.length - 1);
}

/**
 * G6 F5: T5 builds kill the swarm faster than the 4/2 builds, so the top-up spawner adds up to
 * `T5_BATCH` per 100 ms, and the swarm counts as ready at half of `HARD_LIVE` or after
 * `T5_SETTLE_MS` of round time (whatever the towers let live; the row reports peak units).
 */
const T5_BATCH = 40;
const T5_SETTLE_MS = 30_000;
async function swarmReady(page: Page, t5: boolean, t0: number): Promise<boolean> {
  const units = (await sample(page)).units;
  if (!t5) return units >= HARD_LIVE * 0.8;
  return units >= HARD_LIVE * 0.5 || (Date.now() - t0 > T5_SETTLE_MS && units >= 50);
}

/** G6 F5: fires every ready tower ability every 500 ms (point abilities on a live unit). */
async function fireAbilities(page: Page): Promise<void> {
  await page.evaluate(() => {
    const h = (window as any).__breachlineTest;
    setInterval(() => {
      const u = h.world.units;
      let px = 640;
      let py = 450;
      for (let i = 0; i < u.count; i++) {
        if (u.hp[i] > 0) {
          px = u.x[i];
          py = u.y[i];
          break;
        }
      }
      for (const a of h.port.getViewModel().abilities) {
        if (!a.ready) continue;
        if (a.needsPoint) h.port.useAbility(a.towerId, a.abilityId, px, py);
        else h.port.useAbility(a.towerId, a.abilityId);
      }
    }, 500);
  });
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

/**
 * Installs a per-frame recorder on the game's PRE_STEP / POST_RENDER events (same brackets as
 * FrameOverlay's cpu / frame): preallocated rings, no allocation per frame. `resetFrames` starts
 * a window, `readFrames` returns it.
 */
async function installFrameRecorder(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as any;
    if (w.__perfFrames) return;
    const N = 8192;
    const rec = {
      cpu: new Float64Array(N),
      frame: new Float64Array(N),
      sim: new Float64Array(N),
      ticks: new Float64Array(N),
      sorts: 0,
      listLen: 0,
      n: 0,
      pre: 0,
      last: 0,
      tick0: 0,
    };
    w.__perfFrames = rec;
    const ev = w.__breachline.events;
    const game = () => w.__breachline.scene.getScene('Game');
    const overlay = () => game()?.overlay;
    // Counts the Game scene's display-list depth sorts (each is a full stable sort of the list).
    const dl = game().children;
    const depthSort = dl.depthSort.bind(dl);
    dl.depthSort = () => {
      if (dl.sortChildrenFlag) rec.sorts++;
      rec.listLen = dl.list.length;
      depthSort();
    };
    ev.on('prestep', () => {
      const t = performance.now();
      if (rec.last > 0 && rec.n < N) rec.frame[rec.n] = t - rec.last;
      rec.last = t;
      rec.pre = t;
      rec.tick0 = w.__breachlineTest?.world.state.tick ?? 0;
    });
    // Registered after the overlay's own POST_RENDER listener, which has just stored this
    // frame's sim time at index (i - 1).
    ev.on('postrender', () => {
      if (rec.n >= N) return;
      const o = overlay();
      rec.sim[rec.n] = o ? (o.sim[(o.i + 59) % 60] as number) : 0;
      rec.ticks[rec.n] = (w.__breachlineTest?.world.state.tick ?? 0) - rec.tick0;
      rec.cpu[rec.n++] = performance.now() - rec.pre;
    });
  });
}

const resetFrames = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const r = (window as any).__perfFrames;
    r.n = 0;
    r.last = 0;
    r.sorts = 0;
  });

interface FrameLog {
  cpu: number[];
  frame: number[];
  sim: number[];
  ticks: number[];
  /** Frames with a display-list depth sort, and the list's length. */
  sorts: number;
  listLen: number;
}

const readFrames = (page: Page): Promise<FrameLog> =>
  page.evaluate(() => {
    const r = (window as any).__perfFrames;
    const a = (x: Float64Array) => Array.from(x.subarray(0, r.n));
    return {
      cpu: a(r.cpu),
      // frame[0] of a window has no previous frame
      frame: Array.from(r.frame.subarray(1, r.n) as Float64Array),
      sim: a(r.sim),
      ticks: a(r.ticks),
      sorts: r.sorts,
      listLen: r.listLen,
    };
  });

/**
 * Per-frame cpu as it would be at 60 fps. Here software GL holds the frame rate far below 60,
 * so the stepper runs its catch-up cap (`maxStepsPerSpeed` x speed = 12 ticks at 3x) every frame
 * instead of `speed` ticks: the sim share is rescaled to `speed` ticks, the rest (views, HUD,
 * render submission) is per frame and kept.
 */
function cpuAt60(f: FrameLog, speed: number): number[] {
  return f.cpu.map((c, i) => {
    const t = f.ticks[i] as number;
    const sim = f.sim[i] as number;
    return t > 0 ? c - sim + (sim / t) * speed : c;
  });
}

/** Nearest-rank percentile. */
function pct(xs: readonly number[], p: number): number {
  if (xs.length === 0) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))] as number;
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
  await installFrameRecorder(page);
  await resetFrames(page);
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
  const fr = await readFrames(page);
  const speed = await speedOf(page);
  const c60 = cpuAt60(fr, speed);
  const render = fr.cpu.map((c, i) => c - (fr.sim[i] as number));
  const vis = await page.evaluate(() => {
    const w = window as any;
    const list = w.__breachline.scene.getScene('Game').children.list as { visible: boolean }[];
    // Builds before P5-30 have no graphics() hook (baseline runs): overlays -1, level unknown.
    const g = w.__breachlineTest.graphics?.() ?? { overlays: -1, low: false };
    return { drawn: list.filter((o) => o.visible).length, overlays: g.overlays, low: g.low };
  });
  const sum = (xs: number[]) => xs.reduce((a, x) => a + x, 0);
  if (process.env.PERF_TOP) {
    printTop(profile, Number(process.env.PERF_TOP));
    // The overlay's last 60 frames (cpu / update / sim per frame): where the spikes are.
    const rings = await page.evaluate(() => {
      const o = (window as any).__breachline.scene.getScene('Game').overlay;
      const r = (a: Float64Array) => Array.from(a, (x) => Math.round(x));
      return { cpu: r(o.cpu), upd: r(o.upd), sim: r(o.sim) };
    });
    console.log(`[perf]   rings cpu ${rings.cpu.join(' ')}`);
    console.log(`[perf]   rings upd ${rings.upd.join(' ')}`);
    console.log(`[perf]   rings sim ${rings.sim.join(' ')}`);
  }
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
    p50CpuMs: pct(fr.cpu, 50),
    p95CpuMs: pct(fr.cpu, 95),
    p99CpuMs: pct(fr.cpu, 99),
    p50FrameMs: pct(fr.frame, 50),
    p95FrameMs: pct(fr.frame, 95),
    p99FrameMs: pct(fr.frame, 99),
    frames: fr.cpu.length,
    ticksPerFrame: sum(fr.ticks) / Math.max(1, fr.ticks.length),
    simPerTickMs: sum(fr.sim) / Math.max(1, sum(fr.ticks)),
    avgCpu60Ms: sum(c60) / Math.max(1, c60.length),
    p95Cpu60Ms: pct(c60, 95),
    p99Cpu60Ms: pct(c60, 99),
    sortFrames: fr.sorts / Math.max(1, fr.cpu.length),
    displayList: fr.listLen,
    renderMs: sum(render) / Math.max(1, render.length),
    p95RenderMs: pct(render, 95),
    drawnObjects: vis.drawn,
    overlays: vis.overlays,
    low: vis.low,
  };
  rows.push(row);
  console.log(
    `[perf] ${scenario} x${throttle}: js ${row.jsMs.toFixed(2)} ms/frame, update ${row.updateMs.toFixed(2)} ms (max ${row.maxUpdateMs.toFixed(1)}) cpu ${row.cpuMs.toFixed(2)} ms (max ${row.maxCpuMs.toFixed(1)}) ` +
      `frame ${row.frameMs.toFixed(1)} ms (${row.fps.toFixed(0)} fps) sim ${row.simMs.toFixed(2)} ms ` +
      `units ${row.peakUnits} proj ${row.peakProjectiles}\n` +
      `[perf]   per-frame (${row.frames} frames): cpu p50 ${row.p50CpuMs.toFixed(1)} p95 ${row.p95CpuMs.toFixed(1)} p99 ${row.p99CpuMs.toFixed(1)} ms; ` +
      `frame p50 ${row.p50FrameMs.toFixed(1)} p95 ${row.p95FrameMs.toFixed(1)} p99 ${row.p99FrameMs.toFixed(1)} ms\n` +
      `[perf]   ${row.ticksPerFrame.toFixed(1)} ticks/frame, sim ${row.simPerTickMs.toFixed(2)} ms/tick; ` +
      `cpu at 60 fps (${speed} ticks/frame): avg ${row.avgCpu60Ms.toFixed(1)} p95 ${row.p95Cpu60Ms.toFixed(1)} p99 ${row.p99Cpu60Ms.toFixed(1)} ms; ` +
      `depth sorts in ${(100 * row.sortFrames).toFixed(0)}% of frames (display list ${row.displayList})\n` +
      `[perf]   render (cpu - sim): avg ${row.renderMs.toFixed(1)} p95 ${row.p95RenderMs.toFixed(1)} ms; ` +
      `${row.drawnObjects} visible objects, ${row.overlays} unit overlays, graphics ${row.low ? 'Low' : 'High'}`,
  );
}

interface CpuProfile {
  nodes: {
    id: number;
    callFrame: { functionName: string; url: string; lineNumber: number; columnNumber: number };
    children?: number[];
  }[];
  samples?: number[];
}

/** `PERF_TOP=N`: prints the N functions with the most self-time samples (hot-spot hunting). */
function printTop(p: CpuProfile, n: number): void {
  const byId = new Map(p.nodes.map((x) => [x.id, x.callFrame]));
  const counts = new Map<string, number>();
  const samples = p.samples ?? [];
  for (const id of samples) {
    const cf = byId.get(id);
    if (!cf) continue;
    const file = cf.url.split('/').pop() ?? '';
    const key = `${cf.functionName || '(anon)'} ${file}:${cf.lineNumber + 1}:${cf.columnNumber + 1}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
  console.log('[perf]   self time:');
  for (const [k, c] of top) {
    console.log(`[perf]     ${((100 * c) / samples.length).toFixed(1).padStart(5)}%  ${k}`);
  }
  // Inclusive (total) time per function: a sample counts once for every distinct function on
  // its stack.
  const parent = new Map<number, number>();
  for (const x of p.nodes) for (const c of x.children ?? []) parent.set(c, x.id);
  const total = new Map<string, number>();
  const keyOf = (id: number): string => {
    const cf = byId.get(id);
    return cf
      ? `${cf.functionName || '(anon)'} ${cf.url.split('/').pop() ?? ''}:${cf.lineNumber + 1}`
      : '';
  };
  for (const id of samples) {
    const seen = new Set<string>();
    for (let cur: number | undefined = id; cur !== undefined; cur = parent.get(cur)) {
      const k = keyOf(cur);
      if (k && !seen.has(k)) {
        seen.add(k);
        total.set(k, (total.get(k) ?? 0) + 1);
      }
    }
  }
  console.log('[perf]   total time:');
  const tops = [...total.entries()]
    .filter(([k]) => !k.startsWith('('))
    .sort((a, b) => b[1] - a[1])
    .slice(0, n);
  for (const [k, c] of tops) {
    console.log(`[perf]     ${((100 * c) / samples.length).toFixed(1).padStart(5)}%  ${k}`);
  }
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

/**
 * G4 F4 heavy case. The round runs at 3x; a page-side timer tops the swarm up to `HARD_LIVE`
 * live units (at most 10 spawns per 100 ms), so the towers never clear it. The timer is a few
 * port calls per 200 ms, negligible next to a frame.
 */
async function hard3x(page: Page, throttle: number, graphics: Gfx, t5 = false): Promise<void> {
  const auto = graphics === 'auto' ? '&autogfx=1' : '';
  await boot(page, `seed=1&debug=1&touch=0&difficulty=hard&mode=sandbox${auto}`, graphics);
  const placed = await placeTowers(page, 25, HARD_MIX);
  expect(placed).toBeGreaterThanOrEqual(24);
  if (t5) await upgradeAllT5(page);
  else await upgradeAll(page);
  await page.evaluate(() => (window as any).__breachlineTest.port.sandboxSkipToRound(70));
  await page.waitForTimeout(200);
  await start(page, 3);
  await page.evaluate(
    ({ live, swarm, batch }) => {
      const h = (window as any).__breachlineTest;
      let k = 0;
      setInterval(() => {
        // Small batches: spawn commands apply on the next tick and popped layers add children.
        const n = Math.min(batch, live - h.counts().units);
        for (let i = 0; i < n; i++) h.port.sandboxSpawn(swarm[k++ % swarm.length], [], 0);
      }, 100);
    },
    { live: HARD_LIVE, swarm: HARD_SWARM, batch: t5 ? T5_BATCH : 10 },
  );
  if (t5) await fireAbilities(page);
  await throttleCpu(page, throttle);
  const t0 = Date.now();
  const lowNow = async (): Promise<boolean> =>
    page.evaluate(() => (window as any).__breachlineTest.graphics().low);
  await measure(
    page,
    `hard3x${t5 ? 'T5' : ''} ${graphics === 'low' ? 'Low' : graphics === 'auto' ? 'Auto' : 'High'}`,
    throttle,
    // Auto: wait for the switch (software GL is far below 30 fps), then measure the Low frames.
    async () => (await swarmReady(page, t5, t0)) && (graphics !== 'auto' || (await lowNow())),
    12,
  );
  if (graphics === 'auto') {
    const g = await page.evaluate(() => (window as any).__breachlineTest.graphics());
    console.log(`[perf]   auto: drops ${g.autoDrops}, last window p95 ${g.lastP95} ms`);
    expect(g.low).toBe(true);
    expect(g.autoDrops).toBe(1);
  }
}

/** `PERF_AB=slices,ms`: at x4 this box draws about 1 frame/s, so slices are long. */
const [AB_SLICES, AB_SLICE_MS] = (process.env.PERF_AB ?? '12,6000').split(',').map(Number) as [
  number,
  number,
];
/** Frames skipped after each switch (the switch itself re-tints / hides sprites). */
const AB_SKIP = 1;

export interface AbRow {
  scenario: string;
  throttle: number;
  frames: { high: number; low: number };
  renderP50: { high: number; low: number };
  renderAvg: { high: number; low: number };
  renderP95: { high: number; low: number };
  cpu60Avg: { high: number; low: number };
  cpu60P95: { high: number; low: number };
  drawn: { high: number; low: number };
  units: number;
}
const abRows: AbRow[] = [];

async function hard3xAB(page: Page, throttle: number, t5 = false): Promise<void> {
  await boot(page, 'seed=1&debug=1&touch=0&difficulty=hard&mode=sandbox', 'high');
  const placed = await placeTowers(page, 25, HARD_MIX);
  expect(placed).toBeGreaterThanOrEqual(24);
  if (t5) await upgradeAllT5(page);
  else await upgradeAll(page);
  await page.evaluate(() => (window as any).__breachlineTest.port.sandboxSkipToRound(70));
  await page.waitForTimeout(200);
  await start(page, 3);
  await page.evaluate(
    ({ live, swarm, batch }) => {
      const h = (window as any).__breachlineTest;
      let k = 0;
      setInterval(() => {
        const n = Math.min(batch, live - h.counts().units);
        for (let i = 0; i < n; i++) h.port.sandboxSpawn(swarm[k++ % swarm.length], [], 0);
      }, 100);
    },
    { live: HARD_LIVE, swarm: HARD_SWARM, batch: t5 ? T5_BATCH : 10 },
  );
  if (t5) await fireAbilities(page);
  await throttleCpu(page, throttle);
  const t0 = Date.now();
  await expect
    .poll(async () => swarmReady(page, t5, t0), {
      timeout: 120_000,
      intervals: [250],
    })
    .toBe(true);
  await installFrameRecorder(page);
  const render: Record<'high' | 'low', number[]> = { high: [], low: [] };
  const c60: Record<'high' | 'low', number[]> = { high: [], low: [] };
  const drawn: Record<'high' | 'low', number[]> = { high: [], low: [] };
  for (let k = 0; k < AB_SLICES; k++) {
    const level = k % 2 === 0 ? 'low' : 'high';
    await page.evaluate((g) => {
      (window as any).__breachline.scene.getScene('Game').settings.set({ graphics: g });
    }, level);
    await resetFrames(page);
    await page.waitForTimeout(AB_SLICE_MS);
    const fr = await readFrames(page);
    const speed = await speedOf(page);
    const cs = cpuAt60(fr, speed);
    for (let i = AB_SKIP; i < fr.cpu.length; i++) {
      render[level].push((fr.cpu[i] as number) - (fr.sim[i] as number));
      c60[level].push(cs[i] as number);
    }
    drawn[level].push(
      await page.evaluate(
        () =>
          (
            (window as any).__breachline.scene.getScene('Game').children.list as {
              visible: boolean;
            }[]
          ).filter((o) => o.visible).length,
      ),
    );
  }
  const avg = (xs: number[]): number => xs.reduce((a, x) => a + x, 0) / Math.max(1, xs.length);
  const both = <T>(f: (l: 'high' | 'low') => T): { high: T; low: T } => ({
    high: f('high'),
    low: f('low'),
  });
  const row: AbRow = {
    scenario: t5 ? 'hard3xT5 A/B' : 'hard3x A/B',
    throttle,
    frames: both((l) => render[l].length),
    renderP50: both((l) => pct(render[l], 50)),
    renderAvg: both((l) => avg(render[l])),
    renderP95: both((l) => pct(render[l], 95)),
    cpu60Avg: both((l) => avg(c60[l])),
    cpu60P95: both((l) => pct(c60[l], 95)),
    drawn: both((l) => avg(drawn[l])),
    units: (await sample(page)).units,
  };
  abRows.push(row);
  const r = (k: keyof AbRow): string => {
    const v = row[k] as { high: number; low: number };
    return `High ${v.high.toFixed(1)} Low ${v.low.toFixed(1)} (Low/High ${(v.low / v.high).toFixed(2)})`;
  };
  console.log(
    `[perf] ${row.scenario} x${throttle} (${row.frames.high} / ${row.frames.low} frames, ${row.units} units)\n` +
      `[perf]   render avg ${r('renderAvg')}; p50 ${r('renderP50')}; p95 ${r('renderP95')}\n` +
      `[perf]   cpu at 60 fps avg ${r('cpu60Avg')}; p95 ${r('cpu60P95')}\n` +
      `[perf]   visible objects ${r('drawn')}`,
  );
  expect(row.frames.high).toBeGreaterThan(5);
  expect(row.frames.low).toBeGreaterThan(5);
}

const SCENARIOS: Record<string, (page: Page, throttle: number) => Promise<void>> = {
  hard3x: (page, throttle) => hard3x(page, throttle, 'high'),
  hard3xLow: (page, throttle) => hard3x(page, throttle, 'low'),
  hard3xAuto: (page, throttle) => hard3x(page, throttle, 'auto'),
  hard3xAB: (page, throttle) => hard3xAB(page, throttle),
  // G6 F5: T5 builds with abilities firing
  hard3xT5: (page, throttle) => hard3x(page, throttle, 'high', true),
  hard3xT5Low: (page, throttle) => hard3x(page, throttle, 'low', true),
  hard3xT5AB: (page, throttle) => hard3xAB(page, throttle, true),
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
  if (process.env.PERF_OUT)
    writeFileSync(
      process.env.PERF_OUT,
      JSON.stringify(abRows.length ? [...rows, ...abRows] : rows, null, 2),
    );
});
