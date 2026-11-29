import { expect, test, type Page } from '@playwright/test';

/**
 * Hotfix 1.0.1 (real game loop, real match-end panel):
 *  1. a standard win shows "Continue (Freeplay)"; pressing it returns the match to the build
 *     phase in freeplay and the next round starts and ticks;
 *  2. the selected hero's panel shows "Pops N";
 *  3. a lost match stays frozen, and a stray command there costs exactly one (rejected) tick.
 * Test shortcuts: the final round is reached by restoring a snapshot at `finalRound - 1` with a
 * large lives pool, and the round itself is fast-forwarded with `world.tick()` (a slow CI box
 * renders a few frames per second). The match-end panel, the Continue press and every tick after
 * the match ended run on the shipped game loop.
 * Run with `PW_CHANNEL=chrome npx playwright test tests/e2e/hotfix-freeplay.spec.ts
 * --project=desktop-chromium --project=pixel-7-landscape`.
 */

const HERO = 'commander-rook';

async function press(page: Page, touch: boolean, x: number, y: number): Promise<void> {
  const box = await page.locator('#game canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  const p = { x: box.x + (x * box.width) / 1600, y: box.y + (y * box.height) / 900 };
  if (touch) await page.touchscreen.tap(p.x, p.y);
  else await page.mouse.click(p.x, p.y);
}

interface Found {
  text: string;
  x: number;
  y: number;
  left: number;
  right: number;
}

/** Visible Text objects (any active scene) whose text starts with `prefix`, in logical px. */
async function findTexts(page: Page, prefix: string): Promise<Found[]> {
  return page.evaluate((pre) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const g = (window as any).__breachline;
    const out: { text: string; x: number; y: number; left: number; right: number }[] = [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const walk = (o: any, visible: boolean): void => {
      const v = visible && o.visible !== false && o.alpha !== 0;
      if (o.type === 'Text' && v && typeof o.text === 'string' && o.text.startsWith(pre)) {
        const b = o.getBounds();
        out.push({ text: o.text, x: b.centerX, y: b.centerY, left: b.left, right: b.right });
      }
      if (Array.isArray(o.list)) for (const c of o.list) walk(c, v);
    };
    for (const s of g.scene.getScenes(true)) for (const o of s.children.list) walk(o, true);
    return out;
  }, prefix);
}

interface Snap {
  ready: boolean;
  phase: string;
  round: number;
  tick: number;
  freeplay: boolean;
  finalRound: number;
  pending: boolean;
}

async function snap(page: Page): Promise<Snap> {
  return page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = (window as any).__breachlineTest?.world;
    if (!w)
      return {
        ready: false,
        phase: '',
        round: -1,
        tick: -1,
        freeplay: false,
        finalRound: -1,
        pending: false,
      };
    return {
      ready: true,
      phase: w.state.phase,
      round: w.state.round,
      tick: w.state.tick,
      freeplay: w.state.freeplay === true,
      finalRound: w.content.difficulty.finalRound,
      pending: w.hasPendingCommands,
    };
  });
}

async function ready(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await expect.poll(async () => (await snap(page)).ready, { timeout: 120_000 }).toBe(true);
}

/** Rewrite the live world through snapshot/restore (test shortcut). */
async function patchState(page: Page, patch: Record<string, number>): Promise<void> {
  await page.evaluate((p) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = (window as any).__breachlineTest.world;
    const s = w.snapshot();
    Object.assign(s.state, p);
    w.restore(s);
  }, patch);
}

/** Tick the world directly until `phase` (queued commands apply on the first tick). */
async function fastForward(page: Page, phase: string): Promise<void> {
  for (let i = 0; i < 400; i++) {
    const now = await page.evaluate((target) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const w = (window as any).__breachlineTest.world;
      for (let n = 0; n < 600 && w.state.phase !== target && !w.isOver; n++) w.tick();
      return w.state.phase as string;
    }, phase);
    if (now === phase) return;
    if (now === 'won' || now === 'lost') break;
  }
  throw new Error(`never reached phase "${phase}"`);
}

test('win, Continue (Freeplay), next round starts; hero panel shows Pops', async ({
  page,
}, info) => {
  test.setTimeout(600_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const touch = info.project.use.hasTouch === true;

  await ready(page, `/?map=dustfall-mine&difficulty=easy&hero=${HERO}&touch=0`);
  const finalRound = (await snap(page)).finalRound;

  // Place the hero on the first legal spot of a small grid, plus one turret.
  const heroAt = await page.evaluate((hero) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = (window as any).__breachlineTest.world;
    for (let y = 150; y <= 750; y += 50)
      for (let x = 150; x <= 1150; x += 50) {
        const cmd = { type: 'placeHero', heroType: hero, x, y };
        if (w.check(cmd).ok) {
          w.enqueue(cmd);
          return { x, y };
        }
      }
    return w.check({ type: 'placeHero', heroType: hero, x: 600, y: 400 });
  }, HERO);
  expect(heroAt, 'a legal hero spot').toHaveProperty('x');
  const heroId = await expect
    .poll(
      () =>
        page.evaluate(() => {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const w = (window as any).__breachlineTest.world;
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const t = w.towerList().find((t: any) => (t.state ?? t).hero);
          return t ? (t.state ?? t).id : -1;
        }),
      { timeout: 60_000 },
    )
    .toBeGreaterThan(-1)
    .then(() =>
      page.evaluate(() => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const w = (window as any).__breachlineTest.world;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const t = w.towerList().find((t: any) => (t.state ?? t).hero);
        return (t.state ?? t).id as number;
      }),
    );

  // Jump to the last round with lives to spare, then play it on the real loop.
  await patchState(page, { round: finalRound - 1, lives: 1_000_000 });
  await page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = (window as any).__breachlineTest.world;
    w.enqueue({ type: 'setSpeed', speed: 3 });
    w.enqueue({ type: 'startRound' });
  });
  await fastForward(page, 'won');
  expect((await snap(page)).round).toBe(finalRound);

  // The ended match is frozen until a command is queued.
  const t0 = (await snap(page)).tick;
  await page.waitForTimeout(1500);
  expect((await snap(page)).tick).toBe(t0);

  // Press the real button on the match-end panel.
  let btn: Found[] = [];
  await expect
    .poll(async () => (btn = await findTexts(page, 'Continue (Freeplay)')).length, {
      timeout: 60_000,
    })
    .toBe(1);
  await page.waitForTimeout(500);
  if (process.env.PW_SCREENSHOTS)
    await page.screenshot({ path: info.outputPath('hotfix-won.png') });
  await press(page, touch, btn[0]!.x, btn[0]!.y);
  await expect
    .poll(
      async () => {
        const s = await snap(page);
        return `${s.phase}:${s.freeplay}:${s.pending}`;
      },
      { timeout: 60_000 },
    )
    .toBe('build:true:false');
  await expect
    .poll(async () => (await findTexts(page, 'Continue (Freeplay)')).length, { timeout: 30_000 })
    .toBe(0);
  expect(await findTexts(page, 'VICTORY')).toEqual([]);

  // The next round starts through the port (the HUD's Start action) and ticks.
  await page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (window as any).__breachlineTest.port.startOrFastForward();
  });
  await expect
    .poll(
      async () => {
        const s = await snap(page);
        return `${s.phase}:${s.round}`;
      },
      { timeout: 60_000 },
    )
    .toBe(`round:${finalRound + 1}`);
  const t1 = (await snap(page)).tick;
  await expect.poll(async () => (await snap(page)).tick, { timeout: 60_000 }).toBeGreaterThan(t1);

  // Hero selection panel: "Pops N" with the hero's own count, clear of the level line.
  await page.evaluate((id) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (window as any).__breachlineTest.port.selectTower(id);
  }, heroId);
  let pops: Found[] = [];
  await expect
    .poll(async () => (pops = await findTexts(page, 'Pops ')).length, { timeout: 30_000 })
    .toBe(1);
  expect(pops[0]!.text).toMatch(/^Pops \d/);
  const level = await findTexts(page, 'Level ');
  expect(level.length).toBeGreaterThan(0);
  // F1: Pops has its own row below the level line and XP bar (no horizontal overlap possible).
  expect(pops[0]!.y).toBeGreaterThan(Math.max(...level.map((l) => l.y)) + 40);
  if (process.env.PW_SCREENSHOTS)
    await page.screenshot({ path: info.outputPath('hotfix-hero-pops.png') });

  expect(errors).toEqual([]);
});

test('a lost match stays frozen; a stray command costs one rejected tick', async ({ page }) => {
  test.setTimeout(600_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await ready(page, '/?map=dustfall-mine&difficulty=easy&touch=0');
  await patchState(page, { lives: 1 });
  await page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = (window as any).__breachlineTest.world;
    w.enqueue({ type: 'setSpeed', speed: 3 });
    w.enqueue({ type: 'startRound' });
  });
  await fastForward(page, 'lost');

  const t0 = (await snap(page)).tick;
  await page.waitForTimeout(2000);
  expect((await snap(page)).tick).toBe(t0);
  expect(await findTexts(page, 'Continue (Freeplay)')).toEqual([]);

  // The port refuses Continue on a loss: nothing is queued, nothing ticks.
  await page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (window as any).__breachlineTest.port.continueFreeplay();
  });
  await page.waitForTimeout(1000);
  expect(await snap(page)).toMatchObject({ phase: 'lost', tick: t0, pending: false });

  // A command queued anyway is drained by one tick, rejected, and the match stays lost.
  await page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (window as any).__breachlineTest.world.enqueue({ type: 'continueFreeplay' });
  });
  await expect.poll(async () => (await snap(page)).pending, { timeout: 60_000 }).toBe(false);
  await page.waitForTimeout(1500);
  expect(await snap(page)).toMatchObject({ phase: 'lost', tick: t0 + 1, freeplay: false });

  expect(errors).toEqual([]);
});
