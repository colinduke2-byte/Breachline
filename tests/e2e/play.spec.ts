import { expect, test, type Page } from '@playwright/test';
import { shotDir } from './shotDir';

/**
 * P1-03 play-through smoke: place a Pulse Turret through the real HUD (mouse on desktop, touch
 * + ✓ on mobile), start round 1, fast-forward, wait for it to end, check cash went up and round 2
 * starts. Screenshots go to docs/screens/p1-03-*.png (reviewed by hand).
 *
 * Run with system Chrome: `PW_CHANNEL=chrome npx playwright test --project=desktop-chromium
 * --project=pixel-7-landscape`.
 */

interface HookState {
  touch: boolean;
  phase: string;
  round: number;
  cash: number;
  lives: number;
  towers: number;
  units: number;
  projectiles: number;
  placing: string | null;
  selected: number | null;
  speed: number;
  confirm: { x: number; y: number } | null;
}

async function state(page: Page): Promise<HookState> {
  return page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const h = (window as any).__breachlineTest;
    const w = h.world;
    const vm = h.port.getViewModel();
    return {
      touch: h.touch,
      phase: w.state.phase,
      round: w.state.round,
      cash: w.state.cash,
      lives: w.state.lives,
      towers: w.towerList().length,
      units: w.units.count,
      projectiles: w.projectiles.count,
      placing: vm.placing,
      selected: vm.selected?.towerId ?? null,
      speed: w.state.speed,
      confirm: h.confirmButton(),
    };
  });
}

/** Logical (1600×900) → page coordinates. */
async function toPage(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  const box = await page.locator('#game canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  return { x: box.x + (x * box.width) / 1600, y: box.y + (y * box.height) / 900 };
}

async function press(page: Page, touch: boolean, x: number, y: number): Promise<void> {
  const p = await toPage(page, x, y);
  if (touch) await page.touchscreen.tap(p.x, p.y);
  else await page.mouse.click(p.x, p.y);
}

// HUD geometry (src/game/ui/hud/Hud.ts): first shop card centre, START button centre.
const SHOP_CARD_1 = { x: 1280 + 12 + 93 / 2, y: 108 + 180 / 2 };
const START_BTN = { x: 1440, y: 770 + 2 + 36 };
// A valid build spot between the first two path legs (covers both with range 160).
const SPOT = { x: 300, y: 265 };

test('place a turret, play round 1 at 3x, reach round 2', async ({ page }, info) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  // Flow comes from the project's device config (not its name); the screenshot tag is the name.
  const expectTouch = info.project.use.hasTouch === true;
  const shot = (name: string): string => {
    const reviewed = { 'desktop-chromium': 'desktop', 'pixel-7-landscape': 'pixel7' } as Record<
      string,
      string
    >;
    const t = reviewed[info.project.name];
    // Only the two hand-reviewed projects overwrite the committed screenshots.
    return t
      ? shotDir(`docs/screens/p1-03-${t}-${name}.png`)
      : info.outputPath(`${info.project.name}-${name}.png`);
  };

  await page.goto('/?seed=1');
  await expect(page.locator('#game canvas')).toBeVisible();
  await expect
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .poll(() => page.evaluate(() => (window as any).__breachlineTest !== undefined), {
      timeout: 20_000,
    })
    .toBe(true);
  // Ready = sim in build phase and the canvas laid out (WebKit mobile sizes it a beat later).
  await expect
    .poll(
      async () => {
        const box = await page.locator('#game canvas').boundingBox();
        return (await state(page)).phase === 'build' && !!box && box.width > 100 && box.height > 50;
      },
      { timeout: 20_000, intervals: [100] },
    )
    .toBe(true);
  const s0 = await state(page);
  const touch = s0.touch;
  expect(touch).toBe(expectTouch);
  expect(s0.phase).toBe('build');

  // Pick the Pulse Turret from the shop.
  await press(page, touch, SHOP_CARD_1.x, SHOP_CARD_1.y);
  await expect.poll(async () => (await state(page)).placing).toBe('pulse-turret');

  if (touch) {
    // Finger 70 px below the spot: the ghost is drawn above the finger.
    await press(page, true, SPOT.x, SPOT.y + 70);
    await expect.poll(async () => (await state(page)).confirm).not.toBeNull();
    await page.screenshot({ path: shot('placing') });
    const c = (await state(page)).confirm!;
    await press(page, true, c.x, c.y);
  } else {
    const p = await toPage(page, SPOT.x, SPOT.y);
    await page.mouse.move(p.x, p.y);
    await page.waitForTimeout(150);
    await page.screenshot({ path: shot('placing') });
    await page.mouse.click(p.x, p.y);
  }
  await expect.poll(async () => (await state(page)).towers).toBe(1);
  const afterBuy = await state(page);
  expect(afterBuy.cash).toBe(s0.cash - 200);
  expect(afterBuy.placing).toBeNull();

  // Start round 1, then fast-forward to 3x.
  await press(page, touch, START_BTN.x, START_BTN.y);
  await expect.poll(async () => (await state(page)).phase).toBe('round');
  await press(page, touch, START_BTN.x, START_BTN.y);
  await expect.poll(async () => (await state(page)).speed).toBe(2);
  await press(page, touch, START_BTN.x, START_BTN.y);
  await expect.poll(async () => (await state(page)).speed).toBe(3);

  // Mid-round screenshot with units and shots on screen.
  await expect
    .poll(
      async () => {
        const s = await state(page);
        return s.units >= 3 && s.projectiles >= 1;
      },
      { timeout: 30_000, intervals: [100] },
    )
    .toBe(true);
  await page.screenshot({ path: shot('round') });

  // Select the tower mid-round (tower panel with deltas), then deselect.
  await press(page, touch, SPOT.x, SPOT.y);
  await expect.poll(async () => (await state(page)).selected).not.toBeNull();
  await page.waitForTimeout(200);
  await page.screenshot({ path: shot('tower') });
  await press(page, touch, 640, 520);
  await expect.poll(async () => (await state(page)).selected).toBeNull();

  // Round end.
  await expect
    .poll(
      async () => {
        const s = await state(page);
        return s.round === 1 && s.phase === 'build';
      },
      { timeout: 110_000, intervals: [500] },
    )
    .toBe(true);
  const end = await state(page);
  expect(end.cash).toBeGreaterThan(afterBuy.cash);

  // Round 2 is reachable.
  await press(page, touch, START_BTN.x, START_BTN.y);
  await expect.poll(async () => (await state(page)).round).toBe(2);
  expect(errors).toEqual([]);
});

test('frame time with ~300 units on screen', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'perf note: desktop only');
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?seed=1&stress=320&debug=1&touch=0');
  await expect
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .poll(() => page.evaluate(() => (window as any).__breachlineTest !== undefined), {
      timeout: 20_000,
    })
    .toBe(true);
  await page.waitForTimeout(4000); // past boot warm-up: a clean 60-frame window
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const idle = await page.evaluate(() => (window as any).__breachlineTest.stats());
  // G4-fix-2 N3: the turrets go in only once the swarm is on screen. Until then nothing pops,
  // so the live count depends only on sim ticks (320 spawns, 0.03 s apart), not on how fast the
  // runner turns frames; the old version raced two turrets against wall-clock spawning.
  const ff = () =>
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    page.evaluate(() => (window as any).__breachlineTest.port.startOrFastForward());
  await ff();
  await expect.poll(async () => (await state(page)).phase).toBe('round');
  await ff();
  await expect.poll(async () => (await state(page)).speed).toBe(2);
  await ff();
  await expect.poll(async () => (await state(page)).speed).toBe(3);
  await expect
    .poll(async () => (await state(page)).units, { timeout: 30_000, intervals: [100] })
    .toBeGreaterThanOrEqual(280);
  // Two turrets through the port (same actions the HUD calls), so the window includes firing.
  await page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const h = (window as any).__breachlineTest;
    for (const [x, y] of [
      [300, 265],
      [950, 265],
    ]) {
      h.port.beginPlacement('pulse-turret');
      h.port.setGhost(x, y);
      h.port.confirmPlacement();
    }
  });
  await expect
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .poll(() => page.evaluate(() => (window as any).__breachlineTest.counts().towers))
    .toBe(2);
  // G4-delta-3 M3: wait until the turrets have actually fired (a pop) before the stats window, so
  // the printed frame time is for a firing load and not an idle-tower one on a slow runner.
  await expect
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .poll(() => page.evaluate(() => (window as any).__breachlineTest.counts().projectiles), {
      timeout: 30_000,
      intervals: [100],
    })
    .toBeGreaterThan(0);
  await page.waitForTimeout(1500); // fill the 60-frame stats window at full load
  const s = await state(page);
  const stats = await page.evaluate(() =>
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (window as any).__breachlineTest.stats(),
  );
  console.log(
    `[perf] idle (0 towers, 0 units): fps=${idle.fps.toFixed(1)} frame=${idle.frameMs.toFixed(2)}ms ` +
      `cpu=${idle.cpuMs.toFixed(2)}ms`,
  );
  console.log(
    `[perf] units=${s.units} projectiles=${s.projectiles} speed=${s.speed} ` +
      `fps=${stats.fps.toFixed(1)} frame=${stats.frameMs.toFixed(2)}ms ` +
      `cpu=${stats.cpuMs.toFixed(2)}ms (max ${stats.maxCpuMs.toFixed(2)}) sim=${stats.simMs.toFixed(2)}ms`,
  );
  await page.screenshot({ path: shotDir('docs/screens/p1-03-desktop-stress.png') });
  expect(stats.samples).toBeGreaterThan(30);
  expect(errors).toEqual([]);
});
