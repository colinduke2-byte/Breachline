import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test, type Frame, type Page } from '@playwright/test';
import { ARTIFACT_MOUNT, serveArtifact, type StaticServer } from '../../tools/artifact/serve.ts';

/**
 * G4 F5: smoke test of the claude.ai artifact build (`npm run build:artifact` → dist-artifact/).
 * The folder is served from a sub-path (`/play/artifact/`) by tools/artifact/serve.ts, on a free
 * port per worker; the spec (re)builds it first when it is missing or older than the sources.
 *
 * 1. Top level: boot → Menu → Play → MapSelect → (Loadout) → Game → place a tower, no page
 *    errors, no console errors (so no service worker registration error), storage persists.
 * 2. Inside `<iframe sandbox="allow-scripts">` (opaque origin, the strictest artifact frame):
 *    the game boots and plays; IndexedDB and localStorage throw, so saves fall back to memory and
 *    the menu shows the "can't be saved" notice.
 * 3. Inside `<iframe sandbox="allow-scripts allow-same-origin">`: storage works, no notice.
 *
 * Run: `PW_CHANNEL=chrome PW_PORT=5293 npx playwright test tests/e2e/artifact-smoke.spec.ts`.
 */

const ROOT = resolve(import.meta.dirname, '../..');
const OUT = join(ROOT, 'dist-artifact');
const MEMORY_NOTICE = "Progress can't be saved in this browser mode.";

// Logical (1600x900) buttons: Menu Play, MapSelect Start, Loadout Start (see p3-34-loadout.spec).
const PLAY = { x: 800, y: 435 };
const MAP_START = { x: 1355, y: 834 };
const LOADOUT_START = { x: 1260, y: 844 };

function newestMtime(p: string): number {
  if (!existsSync(p)) return 0;
  const s = statSync(p);
  if (!s.isDirectory()) return s.mtimeMs;
  return readdirSync(p).reduce((m, n) => Math.max(m, newestMtime(join(p, n))), s.mtimeMs);
}

/** Builds dist-artifact/ once (a mkdir lock keeps parallel workers from building twice). */
function ensureArtifactBuild(): void {
  const inputs = [
    'src',
    'assets/atlas',
    'public',
    'index.html',
    'vite.config.ts',
    'tools/artifact',
  ];
  const fresh = (): boolean =>
    existsSync(join(OUT, 'index.html')) &&
    statSync(join(OUT, 'index.html')).mtimeMs >=
      Math.max(...inputs.map((i) => newestMtime(join(ROOT, i))));
  if (fresh()) return;
  const lock = `${OUT}.lock`;
  const t0 = Date.now();
  for (;;) {
    try {
      mkdirSync(lock);
      break;
    } catch {
      if (Date.now() - t0 > 120_000) rmSync(lock, { recursive: true, force: true });
      execFileSync('sleep', ['0.5']);
    }
  }
  try {
    if (!fresh()) execFileSync('node', ['tools/artifact/build.ts'], { cwd: ROOT, stdio: 'pipe' });
  } finally {
    rmSync(lock, { recursive: true, force: true });
  }
}

let srv: StaticServer;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  ensureArtifactBuild();
  srv = await serveArtifact(OUT);
});
test.afterAll(async () => {
  await srv?.close();
});

const url = (path: string): string => `http://127.0.0.1:${srv.port}${path}`;

/**
 * Collects page errors, console errors and failed responses (from every frame) for the whole
 * test. A failed fetch logs a generic console line; the response entry names its URL instead.
 */
function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) {
      errors.push(`console: ${m.text()}`);
    }
  });
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(`HTTP ${r.status()}: ${r.url()}`);
  });
  page.on('requestfailed', (r) => errors.push(`request failed: ${r.url()}`));
  return errors;
}

async function gameFrame(page: Page, iframe: boolean): Promise<Frame> {
  if (!iframe) return page.mainFrame();
  await expect
    .poll(() => page.frames().some((f) => f.url().includes(ARTIFACT_MOUNT)), { timeout: 20_000 })
    .toBe(true);
  return page.frames().find((f) => f.url().includes(ARTIFACT_MOUNT))!;
}

const activeScenes = (f: Frame): Promise<string> =>
  f.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const g = (window as any).__breachline;
    return g
      ? g.scene
          .getScenes(true)
          .map((s: { scene: { key: string } }) => s.scene.key)
          .join(',')
      : '';
  });

/**
 * How presses reach the game. 'native' = Playwright's real input (mouse click or touchscreen tap).
 * 'synthetic' = touchstart/touchend dispatched on the canvas from inside the frame, used only after
 * `pressAndProve` has shown that a native tap never reached the frame's document (a harness
 * limit, see below); it still goes through Phaser's real TouchManager listeners.
 */
interface Input {
  touch: boolean;
  mode: 'native' | 'synthetic';
  /** Evidence collected when the native tap was not delivered (logged and annotated). */
  evidence?: string;
}

function logicalToPage(
  box: { x: number; y: number; width: number; height: number },
  p: { x: number; y: number },
) {
  return { x: box.x + (p.x * box.width) / 1600, y: box.y + (p.y * box.height) / 900 };
}

async function press(page: Page, f: Frame, input: Input, p: { x: number; y: number }) {
  const box = await f.locator('#game canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  const q = logicalToPage(box, p);
  if (!input.touch) await page.mouse.click(q.x, q.y);
  else if (input.mode === 'native') await page.touchscreen.tap(q.x, q.y);
  else await syntheticTap(f, p);
}

/** touchstart + touchend on the canvas at logical point `p`, dispatched inside the frame. */
const syntheticTap = (f: Frame, p: { x: number; y: number }) =>
  f.evaluate(async ({ x, y }) => {
    const canvas = document.querySelector('#game canvas') as HTMLCanvasElement;
    const r = canvas.getBoundingClientRect();
    const cx = r.left + (x * r.width) / 1600;
    const cy = r.top + (y * r.height) / 900;
    const touch = {
      identifier: 7,
      target: canvas,
      clientX: cx,
      clientY: cy,
      pageX: cx + window.scrollX,
      pageY: cy + window.scrollY,
      screenX: cx,
      screenY: cy,
      radiusX: 1,
      radiusY: 1,
      force: 1,
    };
    // A plain Event with TouchList-like fields: the Touch/TouchEvent constructors are not
    // available in every engine, and Phaser only reads changedTouches[i].{identifier,pageX,pageY}.
    const fire = (type: string, active: boolean) => {
      const e = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperties(e, {
        changedTouches: { value: [touch] },
        touches: { value: active ? [touch] : [] },
        targetTouches: { value: active ? [touch] : [] },
      });
      canvas.dispatchEvent(e);
    };
    fire('touchstart', true);
    await new Promise((ok) => setTimeout(ok, 80));
    fire('touchend', false);
  }, p);

/** Starts counting DOM input events that reach the frame's window (capture phase). */
interface Seen {
  counts: Record<string, number>;
  /** First touchstart's client point and the canvas rect at that moment (frame CSS px). */
  touch?: { x: number; y: number; target: string };
  canvas?: { x: number; y: number; w: number; h: number };
}

/** Starts recording DOM input events that reach the frame's window (capture phase). */
const recordInput = (f: Frame) =>
  f.evaluate(() => {
    const seen: Seen = { counts: {} };
    (window as unknown as { __inputSeen?: Seen }).__inputSeen = seen;
    for (const type of [
      'touchstart',
      'touchend',
      'pointerdown',
      'pointerup',
      'mousedown',
      'click',
    ]) {
      window.addEventListener(
        type,
        (e) => {
          seen.counts[type] = (seen.counts[type] ?? 0) + 1;
          if (type === 'touchstart' && !seen.touch) {
            const t = (e as TouchEvent).changedTouches[0];
            const el = t?.target as Element | undefined;
            seen.touch = t && { x: t.clientX, y: t.clientY, target: el?.tagName ?? String(el) };
            const r = document.querySelector('#game canvas')!.getBoundingClientRect();
            seen.canvas = { x: r.left, y: r.top, w: r.width, h: r.height };
          }
        },
        { capture: true, passive: true },
      );
    }
  });

/**
 * What the frame saw since `recordInput` (counts, the touch point, and that point in logical game
 * px), where Phaser put its touch pointer, the frame's touch feature detection, and the host
 * page's layout width and visual-viewport scale (a mobile host without a viewport meta lays out
 * at 980 px and scales down).
 */
async function inputReport(page: Page, f: Frame, expected: { x: number; y: number }) {
  const host = await page.evaluate(() => ({
    innerWidth: window.innerWidth,
    scale: window.visualViewport?.scale ?? null,
  }));
  const frame = await f.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const g = (window as any).__breachline;
    const seen = (window as unknown as { __inputSeen?: Seen }).__inputSeen ?? { counts: {} };
    const t = seen.touch;
    const c = seen.canvas;
    const r1 = (n: number) => Math.round(n);
    const p = g?.input?.pointers?.[1];
    return {
      seen: seen.counts,
      touchLogical:
        t && c ? { x: r1(((t.x - c.x) * 1600) / c.w), y: r1(((t.y - c.y) * 900) / c.h) } : null,
      touchTarget: t?.target ?? null,
      phaserPointer: p ? { x: r1(p.downX), y: r1(p.downY) } : null,
      ontouchstart: 'ontouchstart' in document.documentElement,
      maxTouchPoints: navigator.maxTouchPoints,
      phaserTouchManager: !!g?.input?.touch?.enabled,
      frameInnerWidth: window.innerWidth,
    };
  });
  return { expected, ...frame, host };
}

/**
 * G4-fix-2 N1: presses `p` (which must leave `scene`) and proves where a failure lies. With touch,
 * if the native tap does not change the scene, the frame's own capture listeners say whether any
 * input reached its document:
 *   - touch events arrived but the game ignored them → a real input bug: the test fails;
 *   - nothing arrived → the tap never entered the frame (a Playwright/engine routing limit, not
 *     something the page can handle): the rest of the run uses synthetic in-frame touches, so the
 *     game's touch path in the opaque-origin frame is still exercised, and the evidence is logged.
 */
async function pressAndProve(
  page: Page,
  f: Frame,
  input: Input,
  p: { x: number; y: number },
  scene: string,
) {
  if (input.touch && input.mode === 'native') await recordInput(f);
  await press(page, f, input, p);
  if (!input.touch || input.mode === 'synthetic') return;
  const left = await expect
    .poll(async () => !(await activeScenes(f)).includes(scene), { timeout: 4_000 })
    .toBe(true)
    .then(
      () => true,
      () => false,
    );
  if (left) return;
  const report = await inputReport(page, f, p);
  const evidence = JSON.stringify(report);
  const reached = Object.keys(report.seen).length > 0;
  expect(reached, `native tap reached the frame but the game ignored it: ${evidence}`).toBe(false);
  input.mode = 'synthetic';
  input.evidence = evidence;
  console.log(
    `[artifact] native tap not delivered into the frame; using in-frame touches: ${evidence}`,
  );
  test.info().annotations.push({ type: 'tap-routing', description: evidence });
  await press(page, f, input, p);
}

/** What the frame's storage APIs do: 'ok' or the error name. */
const probeStorage = (f: Frame) =>
  f.evaluate(async () => {
    const ls = (() => {
      try {
        localStorage.setItem('breachline.probe', '1');
        localStorage.removeItem('breachline.probe');
        return 'ok';
      } catch (e) {
        return (e as Error).name || 'error';
      }
    })();
    const idb = await new Promise<string>((done) => {
      try {
        const r = indexedDB.open('breachline-probe', 1);
        r.onsuccess = () => {
          r.result.close();
          done('ok');
        };
        r.onerror = () => done(r.error?.name ?? 'error');
      } catch (e) {
        done((e as Error).name || 'error');
      }
    });
    return { localStorage: ls, indexedDB: idb };
  });

/** True when IndexedDB `breachline` / `kv` holds a profile. */
const savedProfile = (f: Frame): Promise<boolean> =>
  f.evaluate(
    () =>
      new Promise<boolean>((done) => {
        const open = indexedDB.open('breachline');
        open.onerror = () => done(false);
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains('kv')) {
            db.close();
            done(false);
            return;
          }
          const get = db.transaction('kv').objectStore('kv').get('profile');
          get.onsuccess = () => {
            db.close();
            done(typeof get.result === 'string');
          };
          get.onerror = () => done(false);
        };
      }),
  );

/** Every Text object's string in the active Menu scene. */
const menuTexts = (f: Frame): Promise<string[]> =>
  f.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const s = (window as any).__breachline?.scene.getScene('Menu');
    if (!s || !s.sys.isActive()) return [];
    return s.children.list
      .filter((o: { type: string }) => o.type === 'Text')
      .map((o: { text: string }) => o.text);
  });

/** Menu → Play → MapSelect → Start → (Loadout → Start) → Game, then places one tower. */
async function playToFirstTower(
  page: Page,
  f: Frame,
  input: Input,
  opts: { checkHotkey?: boolean } = {},
): Promise<void> {
  await expect.poll(() => activeScenes(f), { timeout: 30_000 }).toContain('Menu');
  await page.waitForTimeout(300);
  await pressAndProve(page, f, input, PLAY, 'Menu');
  await expect.poll(() => activeScenes(f), { timeout: 10_000 }).toContain('MapSelect');
  if (opts.checkHotkey) {
    // autoFocus is off (no focus without user activation); the first click must still give the
    // frame keyboard focus, so Esc on MapSelect goes back to the Menu.
    await page.waitForTimeout(300);
    await page.keyboard.press('Escape');
    await expect.poll(() => activeScenes(f), { timeout: 10_000 }).toContain('Menu');
    await page.waitForTimeout(300);
    await press(page, f, input, PLAY);
    await expect.poll(() => activeScenes(f), { timeout: 10_000 }).toContain('MapSelect');
  }
  await page.waitForTimeout(300);
  await press(page, f, input, MAP_START);
  await expect.poll(() => activeScenes(f), { timeout: 10_000 }).toMatch(/Loadout|Game/);
  if ((await activeScenes(f)).includes('Loadout')) {
    await page.waitForTimeout(300);
    await press(page, f, input, LOADOUT_START);
  }
  await expect.poll(() => activeScenes(f), { timeout: 20_000 }).toContain('Game');
  await expect
    .poll(() =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      f.evaluate(() => (window as any).__breachlineTest?.world !== undefined),
    )
    .toBe(true);
  const placed = await f.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const h = (window as any).__breachlineTest;
    for (let y = 70; y < 860; y += 60) {
      for (let x = 70; x < 1220; x += 60) {
        h.port.beginPlacement('pulse-turret');
        h.port.setGhost(x, y);
        const r = h.port.placementResult();
        if (r && r.ok) {
          h.port.confirmPlacement();
          return true;
        }
        h.port.cancelPlacement();
      }
    }
    return false;
  });
  expect(placed).toBe(true);
  await expect
    .poll(() =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      f.evaluate(() => (window as any).__breachlineTest.world.towerList().length),
    )
    .toBe(1);
}

test('artifact build: sub-path boot, menu, match, tower; no SW error; saves persist', async ({
  page,
}, info) => {
  test.setTimeout(90_000);
  const errors = watchErrors(page);
  const touch = info.project.use.hasTouch === true;
  await page.goto(url(`${ARTIFACT_MOUNT}index.html`));
  const f = await gameFrame(page, false);
  expect(await probeStorage(f)).toEqual({ localStorage: 'ok', indexedDB: 'ok' });
  const input: Input = { touch, mode: 'native' };
  await playToFirstTower(page, f, input, { checkHotkey: !touch });
  // At top level a native tap must always work (no frame boundary to route through).
  expect(input.mode).toBe('native');
  expect(
    await page.evaluate(async () =>
      'serviceWorker' in navigator ? (await navigator.serviceWorker.getRegistrations()).length : 0,
    ),
  ).toBe(0);
  // The profile written on first boot is in IndexedDB after a reload.
  await page.reload();
  await expect.poll(() => activeScenes(f), { timeout: 30_000 }).toContain('Menu');
  await expect.poll(() => savedProfile(f), { timeout: 10_000 }).toBe(true);
  expect(errors).toEqual([]);
});

test('artifact in <iframe sandbox="allow-scripts">: plays, saves fall back to memory with the notice', async ({
  page,
}, info) => {
  test.setTimeout(90_000);
  const errors = watchErrors(page);
  const touch = info.project.use.hasTouch === true;
  await page.goto(url('/host-sandboxed.html'));
  const f = await gameFrame(page, true);
  await expect.poll(() => activeScenes(f), { timeout: 30_000 }).toContain('Menu');
  const storage = await probeStorage(f);
  console.log(
    `[artifact] sandbox="allow-scripts" (${info.project.name}): ${JSON.stringify(storage)}`,
  );
  expect(storage.localStorage).not.toBe('ok');
  expect(storage.indexedDB).not.toBe('ok');
  await expect.poll(() => menuTexts(f), { timeout: 10_000 }).toContain(MEMORY_NOTICE);
  const input: Input = { touch, mode: 'native' };
  await playToFirstTower(page, f, input, { checkHotkey: !touch });
  // G4-delta-3 M2: native taps reach the sandboxed frame on every touch project now, so the
  // synthetic fallback must not let a regression of that kind pass with only a log line.
  expect(input.mode).toBe('native');
  expect(errors).toEqual([]);
});

test('artifact in <iframe sandbox="allow-scripts allow-same-origin">: storage works, no notice', async ({
  page,
}, info) => {
  test.setTimeout(90_000);
  const errors = watchErrors(page);
  await page.goto(url('/host-same-origin.html'));
  const f = await gameFrame(page, true);
  await expect.poll(() => activeScenes(f), { timeout: 30_000 }).toContain('Menu');
  const storage = await probeStorage(f);
  console.log(
    `[artifact] sandbox="allow-scripts allow-same-origin" (${info.project.name}): ${JSON.stringify(storage)}`,
  );
  expect(storage).toEqual({ localStorage: 'ok', indexedDB: 'ok' });
  await page.waitForTimeout(500);
  expect(await menuTexts(f)).not.toContain(MEMORY_NOTICE);
  expect(errors).toEqual([]);
});

/**
 * G4-fix-2 diagnostic (touch projects, never gates on the tap): the same sandboxed frame in a host
 * page WITHOUT a viewport meta. The real artifact viewer is a mobile-ready page with one; this
 * records where a native tap lands in the frame (`touchLogical`) against where it was aimed
 * (`expected`) and where Phaser put the pointer, plus the host's layout width / scale, so a CI log
 * shows whether iPhone WebKit misroutes taps into a frame of a scaled (980 px) host page.
 */
test('diagnostic: tap routing into a sandboxed frame of a host without viewport meta', async ({
  page,
}, info) => {
  test.skip(info.project.use.hasTouch !== true, 'touch routing diagnostic');
  test.setTimeout(60_000);
  await page.goto(url('/host-sandboxed-nometa.html'));
  const f = await gameFrame(page, true);
  await expect.poll(() => activeScenes(f), { timeout: 30_000 }).toContain('Menu');
  await page.waitForTimeout(300);
  await recordInput(f);
  await press(page, f, { touch: true, mode: 'native' }, PLAY);
  await page.waitForTimeout(2_000);
  const report = { ...(await inputReport(page, f, PLAY)), scene: await activeScenes(f) };
  const line = JSON.stringify(report);
  console.log(`[artifact] no-meta host tap (${info.project.name}): ${line}`);
  info.annotations.push({ type: 'no-meta-tap', description: line });
});
