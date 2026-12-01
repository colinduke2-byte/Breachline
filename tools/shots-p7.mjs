#!/usr/bin/env node
/* global process */
/* eslint-disable no-console -- a CLI tool: it reports on stdout */
/**
 * P7-00 look-test shots and perf probe. Serves a production build (`npm run build` → dist/, or
 * `--dist <dir>`) on a tiny static server, drives a sandbox fight through
 * `window.__breachlineTest` and writes screenshots or frame-time numbers.
 *
 * Shots (default):
 *   PW_CHANNEL=chrome node tools/shots-p7.mjs [--dist dist] [--maps verdant-hollow,cinder-rift]
 *     [--suffix before] [--out docs/screens] [--gfx high|low]
 *   → docs/screens/p7-<map>[-<suffix>]-{empty,fight}.png
 *
 * G7 F4 menu / match-end shots (High unless --gfx; desktop 1600x900 and pixel-7 landscape):
 *   PW_CHANNEL=chrome node tools/shots-p7.mjs --menu [--matchend won|lost|both]
 *     [--viewports desktop,pixel7] [--suffix after] [--out docs/screens] [--gfx high]
 *   → docs/screens/p7-menu[-<suffix>]-<gfx>-<viewport>.png
 *     docs/screens/p7-matchend-<won|lost>[-<suffix>]-<gfx>-<viewport>.png
 *   `--matchend` alone (without --menu) shoots only the match-end panel(s).
 *
 * Perf (the P7-00 stress scene: 12 towers on their T5 builds, ~400 live units, speed 1):
 *   PW_CHANNEL=chrome node tools/shots-p7.mjs --perf [--throttle 1,4] [--mobile] [--gfx high,low]
 *   → prints one JSON line per (gfx, throttle): fps, p50/p95 frame interval, avg/p95 cpu ms.
 *
 * Bundled Playwright browsers are not needed: `PW_CHANNEL=chrome` uses the installed Chrome.
 * `PW_PORT` picks the server port (default 5470).
 */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { chromium } from 'playwright';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : def;
};
const flag = (name) => args.includes(`--${name}`);

const DIST = resolve(opt('dist', 'dist'));
const OUT = resolve(opt('out', 'docs/screens'));
const SUFFIX = opt('suffix', '');
const MAPS = opt('maps', 'verdant-hollow,tidewater-docks,cinder-rift').split(',');
const PORT = Number(process.env.PW_PORT ?? 5470);
const PERF = flag('perf');
const MENU = flag('menu');
const MATCHEND = opt('matchend', flag('matchend') ? 'both' : '');
const VIEWPORTS = opt('viewports', 'desktop,pixel7').split(',');
/** G7 F4: named viewports for the menu / match-end shots. */
const VIEWPORT_DEFS = {
  desktop: { viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 },
  pixel7: {
    viewport: { width: 915, height: 412 },
    deviceScaleFactor: 2.625,
    isMobile: true,
    hasTouch: true,
  },
};
const MOBILE = flag('mobile');
const GFX = opt('gfx', PERF ? 'high,low' : 'high').split(',');
const THROTTLES = opt('throttle', '1,4').split(',').map(Number);
const UNITS = Number(opt('units', PERF ? '400' : '160'));
const SAMPLE_MS = Number(opt('sample', '6000'));
/**
 * Shots only: light flashes live 90-260 ms, but software GL draws ~1 frame/s, so they expire
 * between frames and never reach a screenshot. `--exposure N` (default 10) stretches light
 * lifetimes N× in the page, like a long exposure. Perf runs never stretch.
 */
const EXPOSURE = Number(opt('exposure', '10'));

/** One of each of the 12 towers on a T5 build (2x4 towers top out at T4); [type, a, b, c, x, y]. */
const TOWERS = [
  ['pulse-turret', 5, 2, 0, 500, 300],
  ['laser-lance', 0, 2, 5, 600, 420],
  ['arc-coil', 2, 5, 0, 800, 250],
  ['cryo-emitter', 5, 0, 2, 700, 600],
  ['inferno', 5, 2, 0, 1000, 450],
  ['missile-battery', 0, 5, 2, 500, 700],
  ['rail-sniper', 2, 5, 0, 1100, 200],
  ['radar', 2, 0, 5, 900, 700],
  ['gravity-well', 5, 0, 2, 450, 500],
  ['scatter-node', 0, 5, 2, 1150, 650],
  ['drone-bay', 5, 2, 0, 1000, 760],
  ['ore-extractor', 0, 2, 5, 250, 760],
];
const UNIT_MIX = [
  ['plated', 0.25],
  ['swarmer', 0.3],
  ['prism', 0.15],
  ['racer', 0.25],
  ['carrier', 0.05],
];

const MIME = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.woff2': 'font/woff2',
};

function serve() {
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent((req.url ?? '/').split('?')[0]);
    let file = join(DIST, path);
    try {
      if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
    } catch {
      file = join(DIST, 'index.html');
    }
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  return new Promise((ok) => server.listen(PORT, '127.0.0.1', () => ok(server)));
}

async function boot(page, map, gfx) {
  await page.addInitScript((g) => {
    try {
      const k = 'breachline.settings.v1';
      const s = JSON.parse(localStorage.getItem(k) ?? '{}');
      s.graphics = g;
      s.settingsVersion = 2; // current format (no 1.0.x migration)
      localStorage.setItem(k, JSON.stringify(s));
    } catch {
      /* private mode */
    }
  }, gfx);
  await page.goto(
    `http://127.0.0.1:${PORT}/?map=${map}&difficulty=medium&mode=sandbox&touch=0&seed=7`,
  );
  await page.waitForFunction(() => window.__breachlineTest !== undefined, null, {
    timeout: 60000,
  });
  await page.waitForTimeout(1500);
}

/** Places the 12 towers near their wish spots and upgrades them (sandbox: free cash). */
async function build(page) {
  await page.evaluate((list) => {
    const h = window.__breachlineTest;
    const port = h.port;
    const w = h.world;
    for (const [type, a, b, c, wx, wy] of list) {
      let spot = null;
      let best = Infinity;
      port.beginPlacement(type);
      for (let y = 80; y < 820; y += 12)
        for (let x = 60; x < 1240; x += 12) {
          const d = (x - wx) ** 2 + (y - wy) ** 2;
          if (d >= best) continue;
          port.setGhost(x, y);
          if (port.pendingPlacementValid()) {
            best = d;
            spot = { x, y };
          }
        }
      port.cancelPlacement();
      if (!spot) continue;
      const before = new Set(w.towerList().map((t) => t.state.id));
      w.enqueue({ type: 'placeTower', towerType: type, x: spot.x, y: spot.y });
      w.tick();
      const t = w.towerList().find((q) => !before.has(q.state.id));
      if (!t) continue;
      // the dominant path first (the 4/2 rule then allows the minor path up to T2)
      const order = [
        [0, a],
        [1, b],
        [2, c],
      ].sort((p, q) => q[1] - p[1]);
      for (const [path, n] of order)
        for (let k = 0; k < n; k++) w.enqueue({ type: 'upgradeTower', towerId: t.state.id, path });
      w.tick();
    }
  }, TOWERS);
}

async function spawn(page, n) {
  await page.evaluate(
    ({ n, mix }) => {
      const port = window.__breachlineTest.port;
      for (const [type, share] of mix)
        for (let i = 0; i < Math.round(n * share); i++) port.sandboxSpawn(type, [], 0);
    },
    { n, mix: UNIT_MIX },
  );
}

async function shots(browser) {
  for (const map of MAPS) {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    await boot(page, map, GFX[0]);
    const tag = SUFFIX ? `-${SUFFIX}` : '';
    await page.screenshot({ path: join(OUT, `p7-${map}${tag}-empty.png`) });
    await page.mouse.click(108, 40); // collapse the sandbox panel
    await page.waitForTimeout(300);
    await build(page);
    await spawn(page, UNITS);
    await page.evaluate((k) => {
      const slots = window.__breachline.scene.getScene('Game').combatLights?.pool?.slots;
      if (!slots || k === 1) return;
      const spawn = slots.spawn.bind(slots);
      slots.spawn = (now, x, y, r, c, life, peak, force) =>
        spawn(now, x, y, r, c, life * k, peak, force);
    }, EXPOSURE);
    await page.evaluate(() => window.__breachlineTest.port.startOrFastForward());
    // advance the sim (the box renders slowly), then let FX run on the scene clock
    for (let i = 0; i < 8; i++) {
      await page.evaluate(() => {
        const w = window.__breachlineTest.world;
        for (let k = 0; k < 40; k++) w.tick();
      });
      await page.waitForTimeout(250);
    }
    const lit = await page.evaluate(
      () =>
        new Promise((done) => {
          let max = 0;
          let n = 0;
          const step = () => {
            max = Math.max(max, window.__breachlineTest.graphics().lights);
            if (++n < 60) requestAnimationFrame(step);
            else done(max);
          };
          requestAnimationFrame(step);
        }),
    );
    console.log(map, 'max lights over 60 frames:', lit);
    await page.screenshot({ path: join(OUT, `p7-${map}${tag}-fight.png`) });
    const gfx = await page.evaluate(() => window.__breachlineTest.graphics());
    console.log(map, JSON.stringify(gfx), 'errors:', errs.slice(0, 5));
    await page.close();
  }
}

/** Sets the graphics level before the page's scripts run (same as `boot`). */
async function setGfx(page, gfx) {
  await page.addInitScript((g) => {
    try {
      const k = 'breachline.settings.v1';
      const s = JSON.parse(localStorage.getItem(k) ?? '{}');
      s.graphics = g;
      s.settingsVersion = 2;
      localStorage.setItem(k, JSON.stringify(s));
    } catch {
      /* private mode */
    }
  }, gfx);
}

/** G7 F4: the live menu diorama and the victory / defeat panels, per viewport and gfx level. */
async function uiShots(browser) {
  const tag = SUFFIX ? `-${SUFFIX}` : '';
  const ends = MATCHEND === 'both' ? ['won', 'lost'] : MATCHEND ? [MATCHEND] : [];
  for (const vp of VIEWPORTS) {
    const def = VIEWPORT_DEFS[vp];
    if (!def) throw new Error(`unknown viewport ${vp} (desktop, pixel7)`);
    for (const gfx of GFX) {
      const jobs = [];
      if (MENU) jobs.push({ name: `p7-menu${tag}-${gfx}-${vp}`, url: '/', settle: 3000 });
      for (const end of ends) {
        jobs.push({
          name: `p7-matchend-${end}${tag}-${gfx}-${vp}`,
          url: `/?scene=hud-preview&state=${end}&summary=${end === 'won' ? 'win' : 'loss'}&touch=${def.hasTouch ? 1 : 0}`,
          settle: 5000,
        });
      }
      for (const job of jobs) {
        const ctx = await browser.newContext(def);
        const page = await ctx.newPage();
        const errs = [];
        page.on('pageerror', (e) => errs.push(e.message));
        await setGfx(page, gfx);
        await page.goto(`http://127.0.0.1:${PORT}${job.url}`);
        await page.waitForSelector('#game canvas', { timeout: 60000 });
        await page.waitForTimeout(job.settle);
        await page.screenshot({ path: join(OUT, `${job.name}.png`) });
        console.log(job.name, 'errors:', errs.slice(0, 5));
        await ctx.close();
      }
    }
  }
}

async function perf(browser) {
  const viewport = MOBILE ? { width: 844, height: 390 } : { width: 1600, height: 900 };
  for (const gfx of GFX) {
    for (const rate of THROTTLES) {
      const ctx = await browser.newContext({
        viewport,
        deviceScaleFactor: MOBILE ? 3 : 1,
        isMobile: MOBILE,
        hasTouch: MOBILE,
      });
      const page = await ctx.newPage();
      const errs = [];
      page.on('pageerror', (e) => errs.push(e.message));
      await boot(page, MAPS[0], gfx);
      await build(page);
      await spawn(page, UNITS);
      await page.evaluate(() => window.__breachlineTest.port.startOrFastForward());
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate });
      await page.waitForTimeout(1500);
      const r = await page.evaluate(
        ({ ms, target, mix }) =>
          new Promise((done) => {
            const h = window.__breachlineTest;
            const frames = [];
            const cpu = [];
            let last = performance.now();
            let top = 0;
            const end = last + ms;
            const step = () => {
              const now = performance.now();
              frames.push(now - last);
              last = now;
              const s = h.stats();
              cpu.push(s.cpuMs);
              // keep the swarm topped up (~target live units)
              if (++top % 30 === 0) {
                const live = h.world.units.count;
                for (let i = live; i < target; i += mix.length)
                  for (const [type] of mix) h.port.sandboxSpawn(type, [], 0);
              }
              if (now < end) requestAnimationFrame(step);
              else {
                const q = (a, p) => {
                  const b = [...a].sort((x, y) => x - y);
                  return b[Math.min(b.length - 1, Math.floor(p * b.length))];
                };
                const avg = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
                done({
                  frames: frames.length,
                  fps: (1000 * frames.length) / ms,
                  p50FrameMs: q(frames, 0.5),
                  p95FrameMs: q(frames, 0.95),
                  avgCpuMs: avg(cpu),
                  p95CpuMs: q(cpu, 0.95),
                  units: h.world.units.count,
                  low: h.graphics().low,
                });
              }
            };
            requestAnimationFrame(step);
          }),
        { ms: SAMPLE_MS, target: UNITS, mix: UNIT_MIX },
      );
      const round = (v) => (typeof v === 'number' ? Math.round(v * 10) / 10 : v);
      const row = Object.fromEntries(Object.entries(r).map(([k, v]) => [k, round(v)]));
      console.log(
        JSON.stringify({ gfx, throttle: rate, mobile: MOBILE, ...row, errors: errs.length }),
      );
      await ctx.close();
    }
  }
}

const server = await serve();
const channel = process.env.PW_CHANNEL;
const browser = await chromium.launch({
  ...(channel ? { channel } : {}),
  args: ['--use-gl=angle', '--ignore-gpu-blocklist'],
});
try {
  if (PERF) await perf(browser);
  else if (MENU || MATCHEND) await uiShots(browser);
  else await shots(browser);
} finally {
  await browser.close();
  server.close();
}
