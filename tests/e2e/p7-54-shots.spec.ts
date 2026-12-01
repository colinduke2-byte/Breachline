import { expect, test, type Page } from '@playwright/test';
import { shotDir } from './shotDir';

/* eslint-disable @typescript-eslint/no-explicit-any */
async function boot(page: Page): Promise<void> {
  await page.goto('/?map=dustfall-mine&difficulty=medium&mode=sandbox&seed=1');
  await expect
    .poll(() => page.evaluate(() => (window as any).__breachlineTest?.world !== undefined), {
      timeout: 60_000,
    })
    .toBe(true);
  await page.waitForTimeout(500);
}

async function build(page: Page, type: string, tiers: number[]): Promise<void> {
  await page.evaluate(
    ({ type }) => {
      const h = (window as any).__breachlineTest;
      h.port.beginPlacement(type);
      h.port.setGhost(300, 265);
      h.port.confirmPlacement();
    },
    { type },
  );
  await expect
    .poll(() => page.evaluate(() => (window as any).__breachlineTest.world.towerList().length))
    .toBe(1);
  for (let p = 0; p < tiers.length; p++) {
    for (let i = 0; i < (tiers[p] ?? 0); i++) {
      await page.evaluate((path) => {
        const h = (window as any).__breachlineTest;
        h.port.upgrade(h.world.towerList()[0].state.id, path);
        h.world.tick();
      }, p);
    }
  }
  await page.evaluate(() => {
    const h = (window as any).__breachlineTest;
    h.port.selectTower(h.world.towerList()[0].state.id);
  });
  await page.waitForTimeout(600);
}

test('shots: upgrade panel', async ({ page }) => {
  test.setTimeout(120_000);
  await boot(page);
  await build(page, 'rail-sniper', [5, 2, 0]);
  await page.screenshot({ path: shotDir('docs/screens/p7-54-panel.png') });
});

test('shots: fresh tower, round splash, cash popup', async ({ page }) => {
  test.setTimeout(180_000);
  await boot(page);
  await build(page, 'laser-lance', [0, 0, 0]);
  await page.screenshot({ path: shotDir('docs/screens/p7-54-fresh.png') });
  await page.evaluate(() => (window as any).__breachlineTest.port.startOrFastForward());
  for (let i = 0; i < 4; i++) {
    await page.waitForTimeout(100);
    await page.screenshot({ path: shotDir(`docs/screens/p7-54-splash-${i}.png`) });
  }
});

test('shots: cash popup', async ({ page }) => {
  test.setTimeout(180_000);
  await boot(page);
  await build(page, 'ore-extractor', [0, 0, 0]);
  await page.evaluate(() => {
    const h = (window as any).__breachlineTest;
    for (let i = 0; i < 1800; i++) h.world.tick();
  });
  await page.waitForTimeout(500);
  await page.keyboard.press('c');
  await page.waitForTimeout(300);
  await page.screenshot({ path: shotDir('docs/screens/p7-54-cash.png') });
});
