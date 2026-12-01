import { expect, test, type Page } from '@playwright/test';
import { canvasFallbackAllowed } from './renderEngine';

/**
 * G7 F1 in a real page.
 * - Graphics Auto (`?autogfx=1` forces it on under automation) measures from the BUILD phase:
 *   software GL is far too slow for the post stack, so Auto drops to Low without a round ever
 *   starting, saves the device hint, and the next launch starts on Low straight away.
 * Run: PW_CHANNEL=chrome PW_PORT=5490 npx playwright test tests/e2e/g7-auto-graphics.spec.ts
 * --project=desktop-chromium --project=pixel-7-landscape --workers=1
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

const HINT_KEY = 'breachline.autoGraphics.v1';

async function waitHook(page: Page): Promise<void> {
  await expect(page.locator('#game canvas')).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => (window as any).__breachlineTest?.world !== undefined), {
      timeout: 30_000,
    })
    .toBe(true);
}

test('Auto drops during the build phase, persists, and the next launch starts on Low', async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?map=verdant-hollow&difficulty=medium&touch=0&seed=3&autogfx=1');
  await waitHook(page);
  await page.evaluate((k) => localStorage.removeItem(k), HINT_KEY);
  const g0 = await page.evaluate(() => (window as any).__breachlineTest.graphics());
  expect(g0.setting).toBe('auto');
  expect(g0.autoActive).toBe(true);
  if (!g0.webgl) {
    // Canvas fallback (allowed on Firefox only): no post stack, whatever Auto decides
    expect(canvasFallbackAllowed(testInfo.project.name)).toBe(true);
    for (let k = 0; k < 16; k++) {
      // 8 s: warm-up + two of Auto's windows, so a drop or a cap probe can happen
      const g = await page.evaluate(() => (window as any).__breachlineTest.graphics());
      expect(g.post).toBe(false);
      await page.waitForTimeout(500);
    }
    expect(await page.evaluate(() => (window as any).__breachlineTest.world.state.phase)).toBe(
      'build',
    );
    // a device hint that says Low still starts the next launch on Low
    await page.evaluate(
      (k) => localStorage.setItem(k, JSON.stringify({ v: 1, low: true, drops: 1, at: Date.now() })),
      HINT_KEY,
    );
    await page.reload();
    await waitHook(page);
    const gc = await page.evaluate(() => (window as any).__breachlineTest.graphics());
    expect(gc.webgl).toBe(false);
    expect(gc.low).toBe(true);
    expect(gc.post).toBe(false);
    expect(gc.autoDrops).toBe(1);
    expect(errors).toEqual([]);
    return;
  }
  // never start a round: Auto must decide in the build phase
  await expect
    .poll(() => page.evaluate(() => (window as any).__breachlineTest.graphics().low), {
      timeout: 60_000,
      intervals: [500],
    })
    .toBe(true);
  const phase = await page.evaluate(() => (window as any).__breachlineTest.world.state.phase);
  expect(phase).not.toBe('round');
  const g1 = await page.evaluate(() => (window as any).__breachlineTest.graphics());
  expect(g1.post).toBe(false);
  expect(g1.autoDrops).toBe(1);
  const hint = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), HINT_KEY);
  expect(hint).toMatchObject({ v: 1, low: true, drops: 1 });

  // next launch: Low from the first frame (no stutter episode), no second drop counted
  await page.reload();
  await waitHook(page);
  const g2 = await page.evaluate(() => (window as any).__breachlineTest.graphics());
  expect(g2.low).toBe(true);
  expect(g2.post).toBe(false);
  expect(g2.autoDrops).toBe(1);
  expect(errors).toEqual([]);
});
