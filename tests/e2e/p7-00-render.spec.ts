import { expect, test, type Page } from '@playwright/test';
import { canvasFallbackAllowed } from './renderEngine';

/**
 * P7-00: a sandbox match boots on Graphics High (post stack on, combat lights) and on Low (post
 * stack off), runs a short fight with towers firing, and the graphics level switches live, with
 * no page errors on any of them.
 * Run: PW_CHANNEL=chrome PW_PORT=5470 npx playwright test tests/e2e/p7-00-render.spec.ts
 * --project=desktop-chromium --project=pixel-7-landscape
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

async function boot(page: Page, graphics: 'high' | 'low'): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.addInitScript((g) => {
    localStorage.setItem(
      'breachline.settings.v1',
      JSON.stringify({ graphics: g, settingsVersion: 2 }),
    );
  }, graphics);
  await page.goto('/?map=verdant-hollow&difficulty=medium&mode=sandbox&touch=0&seed=3');
  await expect(page.locator('#game canvas')).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => (window as any).__breachlineTest !== undefined), {
      timeout: 30_000,
    })
    .toBe(true);
  return errors;
}

/** Places 3 towers, spawns a swarm, runs the fight; returns the layers popped. */
async function fight(page: Page): Promise<number> {
  await page.evaluate(() => {
    const h = (window as any).__breachlineTest;
    const w = h.world;
    (window as any).__p7pops = 0;
    w.events.on('layerPopped', () => ((window as any).__p7pops += 1));
    // the nearest valid spot to each wish (placement checked through the port, like a player)
    for (const [type, wx, wy] of [
      ['pulse-turret', 520, 380],
      ['missile-battery', 360, 360],
      ['laser-lance', 860, 230],
    ] as const) {
      let best = Infinity;
      let spot: { x: number; y: number } | null = null;
      h.port.beginPlacement(type);
      for (let y = 100; y < 800; y += 20)
        for (let x = 80; x < 1200; x += 20) {
          const d = (x - wx) ** 2 + (y - wy) ** 2;
          if (d >= best) continue;
          h.port.setGhost(x, y);
          if (h.port.pendingPlacementValid()) {
            best = d;
            spot = { x, y };
          }
        }
      h.port.cancelPlacement();
      if (spot) w.enqueue({ type: 'placeTower', towerType: type, x: spot.x, y: spot.y });
      w.tick();
    }
    for (let i = 0; i < 30; i++) h.port.sandboxSpawn('plated', [], 0);
    h.port.startOrFastForward();
  });
  // run the sim fast (the e2e box renders slowly), with real frames in between
  for (let k = 0; k < 6; k++) {
    await page.evaluate(() => {
      const w = (window as any).__breachlineTest.world;
      for (let i = 0; i < 60; i++) w.tick();
    });
    await page.waitForTimeout(200);
  }
  return page.evaluate(() => (window as any).__p7pops as number);
}

test('Graphics High: post stack on, combat runs with lights, no page errors', async ({
  page,
}, testInfo) => {
  test.setTimeout(150_000);
  const errors = await boot(page, 'high');
  const g0 = await page.evaluate(() => (window as any).__breachlineTest.graphics());
  expect(g0.setting).toBe('high');
  expect(g0.low).toBe(false);
  // The post stack needs WebGL. Chromium and WebKit render with WebGL in every e2e project.
  // Firefox on a GPU-less Linux CI box blocks software WebGL, so Phaser falls back to Canvas:
  // there the post stack must be inert (and the fight below must still run with no errors).
  if (!canvasFallbackAllowed(testInfo.project.name)) expect(g0.webgl).toBe(true);
  expect(g0.post).toBe(g0.webgl);
  const pops = await fight(page);
  const counts = await page.evaluate(() => (window as any).__breachlineTest.counts());
  expect(counts.towers).toBeGreaterThanOrEqual(2);
  expect(pops).toBeGreaterThan(0);
  // switch to Low live: the post stack turns off
  await page.evaluate(() => {
    (window as any).__breachline.scene.getScene('Game').settings.set({ graphics: 'low' });
  });
  await page.waitForTimeout(300);
  const g1 = await page.evaluate(() => (window as any).__breachlineTest.graphics());
  expect(g1.low).toBe(true);
  expect(g1.post).toBe(false);
  expect(errors).toEqual([]);
});

test('Graphics Low: post stack off, combat runs, no page errors', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = await boot(page, 'low');
  const g0 = await page.evaluate(() => (window as any).__breachlineTest.graphics());
  expect(g0.low).toBe(true);
  expect(g0.post).toBe(false);
  const pops = await fight(page);
  expect(pops).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});
