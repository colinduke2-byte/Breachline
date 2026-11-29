import { expect, test, type Page } from '@playwright/test';
import { BESTIARY_UI as B } from '../../src/game/ui/bestiary/config';
import { STATS_UI as S } from '../../src/game/ui/stats/config';
import { shotDir } from './shotDir';

/**
 * P5-65 screens: Stats (with the daily crate button), the daily crate opening, and the Bestiary.
 * Menu has no buttons for them yet (docs/requests.md "Stats and Bestiary buttons"), so the scenes
 * are started from the console. Screenshots with PW_SCREENSHOTS=1 go to docs/screens/p5-65-*.png.
 * Run: `PW_CHANNEL=chrome PW_PORT=5365 npx playwright test tests/e2e/p5-65-extras.spec.ts
 * --project=desktop-chromium --project=pixel-7-landscape`.
 */
const EXTRAS_KEY = 'breachline.extras.v1';

const SEEDED = {
  version: 1,
  stats: {
    popsByTower: { 'pulse-turret': 48210, 'rail-sniper': 20100, 'arc-coil': 8800 },
    placedByTower: { 'pulse-turret': 60 },
    heroMatches: { vega: 4, juno: 2 },
    results: {
      'dustfall-mine/medium': { won: 3, lost: 1, bestRound: 40 },
      'verdant-hollow/hard': { won: 0, lost: 2, bestRound: 37 },
    },
    playSeconds: 3 * 3600 + 420,
    bossKills: 17,
  },
  seenUnits: ['spark', 'drone', 'striker', 'racer', 'swarmer', 'carrier'],
  daily: { lastClaim: '', streak: 0, boostMatches: 0 },
};

async function press(page: Page, touch: boolean, x: number, y: number): Promise<void> {
  const box = await page.locator('#game canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  const p = { x: box.x + (x * box.width) / 1600, y: box.y + (y * box.height) / 900 };
  if (touch) await page.touchscreen.tap(p.x, p.y);
  else await page.mouse.click(p.x, p.y);
}

async function activeScenes(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const g = (window as any).__breachline;
    return g ? g.scene.getScenes(true).map((s: { scene: { key: string } }) => s.scene.key) : [];
  });
}

async function waitScene(page: Page, key: string): Promise<void> {
  await expect.poll(() => activeScenes(page), { timeout: 30_000, intervals: [100] }).toContain(key);
}

/** Starts a lazy scene from the Menu once the idle prefetch has registered it. */
async function openLazy(page: Page, key: string): Promise<void> {
  await waitScene(page, 'Menu');
  await expect
    .poll(
      () =>
        page.evaluate(
          (k) =>
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            !!(window as any).__breachline.scene.getScene(k),
          key,
        ),
      { timeout: 60_000, intervals: [200] },
    )
    .toBe(true);
  await page.evaluate((k) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (window as any).__breachline.scene.getScene('Menu').scene.start(k);
  }, key);
  await waitScene(page, key);
  await page.waitForTimeout(500);
}

async function setup(page: Page, extras: unknown): Promise<void> {
  await page.addInitScript(
    ([k, v]) => {
      if (!sessionStorage.getItem('p5-65-seeded')) {
        localStorage.setItem(k as string, v as string);
        sessionStorage.setItem('p5-65-seeded', '1');
      }
    },
    [EXTRAS_KEY, JSON.stringify(extras)],
  );
}

const tagOf = (name: string): string => (name === 'pixel-7-landscape' ? 'pixel7' : 'desktop');

test('stats screen shows the lifetime numbers and goes back to the menu', async ({
  page,
}, info) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const touch = info.project.use.hasTouch === true;
  await setup(page, { ...SEEDED, daily: { lastClaim: '2099-01-01', streak: 5, boostMatches: 0 } });
  await page.goto('/');
  await openLazy(page, 'Stats');
  if (process.env.PW_SCREENSHOTS)
    await page.screenshot({
      path: shotDir(`docs/screens/p5-65-${tagOf(info.project.name)}-stats.png`),
    });
  // the scene has drawn its panels (children beyond the backdrop) and no crate button (claimed)
  const kids = await page.evaluate(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    () => (window as any).__breachline.scene.getScene('Stats').ui.length as number,
  );
  expect(kids).toBeGreaterThan(40);
  await press(page, touch, S.back.x + S.back.w / 2, S.back.y + S.back.h / 2);
  await waitScene(page, 'Menu');
  expect(errors).toEqual([]);
});

test('daily crate: open it from Stats, get shards, the streak starts, a second claim is refused', async ({
  page,
}, info) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const touch = info.project.use.hasTouch === true;
  await setup(page, SEEDED);
  await page.goto('/');
  await openLazy(page, 'Stats');
  const shards = (): Promise<number> =>
    page.evaluate(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      () => (window as any).__breachline.scene.getScene('Stats').meta.profile.shards as number,
    );
  const before = await shards();
  await press(page, touch, S.crateBtn.x + S.crateBtn.w / 2, S.crateBtn.y + S.crateBtn.h / 2);
  // the overlay is up: tap the crate, wait for the lid, tap Continue
  await page.waitForTimeout(400);
  await press(page, touch, 800, 480);
  await page.waitForTimeout(900);
  if (process.env.PW_SCREENSHOTS)
    await page.screenshot({
      path: shotDir(`docs/screens/p5-65-${tagOf(info.project.name)}-crate.png`),
    });
  await press(page, touch, 800, 696);
  await page.waitForTimeout(500);
  expect(await shards()).toBeGreaterThan(before);
  const daily = await page.evaluate(
    (k) =>
      JSON.parse(localStorage.getItem(k) ?? '{}').daily as { lastClaim: string; streak: number },
    EXTRAS_KEY,
  );
  expect(daily.streak).toBe(1);
  expect(daily.lastClaim).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  // claimed: the button is gone, so tapping where it was does nothing
  const after = await shards();
  await press(page, touch, S.crateBtn.x + S.crateBtn.w / 2, S.crateBtn.y + S.crateBtn.h / 2);
  await page.waitForTimeout(400);
  expect(await shards()).toBe(after);
  expect(errors).toEqual([]);
});

test('bestiary: silhouettes for unmet units, details for met ones, Towers tab, back', async ({
  page,
}, info) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const touch = info.project.use.hasTouch === true;
  await setup(page, SEEDED);
  await page.goto('/');
  await openLazy(page, 'Bestiary');
  const state = (): Promise<{ tab: string; page: number; selected: number }> =>
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    page.evaluate(() => (window as any).__breachline.scene.getScene('Bestiary').state);
  expect(await state()).toEqual({ tab: 'units', page: 0, selected: 0 });
  if (process.env.PW_SCREENSHOTS)
    await page.screenshot({
      path: shotDir(`docs/screens/p5-65-${tagOf(info.project.name)}-bestiary.png`),
    });
  // select the 2nd tile (a met unit), then the 16th (not met)
  const tile = (i: number): [number, number] => [
    B.grid.x + B.grid.pad + (i % B.grid.cols) * (B.grid.tile + B.grid.gap) + B.grid.tile / 2,
    B.grid.y +
      B.grid.pad +
      Math.floor(i / B.grid.cols) * (B.grid.tile + B.grid.gap) +
      B.grid.tile / 2,
  ];
  await press(page, touch, ...tile(1));
  expect((await state()).selected).toBe(1);
  await press(page, touch, ...tile(15));
  expect((await state()).selected).toBe(15);
  if (process.env.PW_SCREENSHOTS)
    await page.screenshot({
      path: shotDir(`docs/screens/p5-65-${tagOf(info.project.name)}-bestiary-unmet.png`),
    });
  // Towers tab
  await press(
    page,
    touch,
    B.tabs.x + B.tabs.w + B.tabs.gap + B.tabs.w / 2,
    B.tabs.y + B.tabs.h / 2,
  );
  expect(await state()).toEqual({ tab: 'towers', page: 0, selected: 0 });
  await press(page, touch, ...tile(10)); // a wave-5 tower (11th)
  expect((await state()).selected).toBe(10);
  if (process.env.PW_SCREENSHOTS)
    await page.screenshot({
      path: shotDir(`docs/screens/p5-65-${tagOf(info.project.name)}-bestiary-towers.png`),
    });
  await press(page, touch, B.back.x + B.back.w / 2, B.back.y + B.back.h / 2);
  await waitScene(page, 'Menu');
  expect(errors).toEqual([]);
});
