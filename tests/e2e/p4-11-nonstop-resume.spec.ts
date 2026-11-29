import { expect, test, type Page } from '@playwright/test';
import { enqueue, tickUntil } from './simDrive';

/**
 * P4-11 N1: a Nonstop match saved mid-round (the chained next round) opens paused after Continue
 * instead of ticking at once. Run with
 * `PW_CHANNEL=chrome PW_PORT=4312 npx playwright test tests/e2e/p4-11-nonstop-resume.spec.ts
 * --project=desktop-chromium`.
 */
const CONTINUE = { x: 800, y: 742 };

const worldState = (page: Page) =>
  page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = (window as any).__breachlineTest?.world;
    return w ? { round: w.state.round, phase: w.state.phase, tick: w.state.tick } : null;
  });

test('a mid-round Nonstop Continue opens paused', async ({ page }, info) => {
  test.setTimeout(150_000);
  const touch = info.project.use.hasTouch === true;
  await page.goto('/?challenge=nonstop&touch=0');
  await expect.poll(() => worldState(page), { timeout: 20_000 }).not.toBeNull();
  await enqueue(page, [
    { type: 'placeTower', towerType: 'pulse-turret', x: 1000, y: 265 },
    { type: 'startRound' },
  ]);
  // Nonstop chains: round 2 starts while round 1 is still on the field (phase 'round').
  // G5-D2: ticked from the page (deterministic) instead of waiting for the game loop.
  await tickUntil(page, { round: 2 });
  await page.waitForTimeout(800); // let the IndexedDB write land

  await page.goto('/');
  await page.waitForSelector('#game canvas');
  await page.waitForTimeout(1500);
  const box = await page.locator('#game canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  const q = {
    x: box.x + (CONTINUE.x * box.width) / 1600,
    y: box.y + (CONTINUE.y * box.height) / 900,
  };
  if (touch) await page.touchscreen.tap(q.x, q.y);
  else await page.mouse.click(q.x, q.y);
  await expect.poll(() => worldState(page), { timeout: 20_000 }).not.toBeNull();
  expect((await worldState(page))?.phase).toBe('round');
  const t0 = (await worldState(page))?.tick;
  await page.waitForTimeout(1500);
  expect((await worldState(page))?.tick).toBe(t0); // paused: no ticks
});
