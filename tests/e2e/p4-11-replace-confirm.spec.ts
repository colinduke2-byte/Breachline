import { expect, test, type Page } from '@playwright/test';

/**
 * P4-11: with a saved match, starting a new Standard match asks "Replace your saved match?" at
 * the Loadout's Start; Cancel keeps the save and stays; Replace starts the match. The save is
 * made the way meta.spec does (play to a round end, reload). Run with
 * `PW_CHANNEL=chrome PW_PORT=4311 npx playwright test tests/e2e/p4-11-replace-confirm.spec.ts
 * --project=desktop-chromium`.
 */
const PLAY = { x: 800, y: 435 };
const MAP_START = { x: 1355, y: 834 };
const LOADOUT_START = { x: 1260, y: 844 };
const REPLACE = { x: 800 - 170, y: 450 + 170 - 76 - 40 + 38 };
const CANCEL = { x: 800 + 170, y: REPLACE.y };

async function press(page: Page, touch: boolean, p: { x: number; y: number }): Promise<void> {
  const box = await page.locator('#game canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  const q = { x: box.x + (p.x * box.width) / 1600, y: box.y + (p.y * box.height) / 900 };
  if (touch) await page.touchscreen.tap(q.x, q.y);
  else await page.mouse.click(q.x, q.y);
}

const scenes = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const g = (window as any).__breachline;
    return g ? g.scene.getScenes(true).map((s: { scene: { key: string } }) => s.scene.key) : [];
  });

const confirmOpen = (page: Page): Promise<boolean> =>
  page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const g = (window as any).__breachline;
    return g.scene.getScene('Loadout').debugState().confirmOpen;
  });

test('a saved match asks before a new one replaces it', async ({ page }, info) => {
  test.setTimeout(150_000);
  const touch = info.project.use.hasTouch === true;
  await page.goto('/?map=dustfall-mine&difficulty=easy&touch=0');
  await expect
    .poll(
      () =>
        page.evaluate(
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          () => (window as any).__breachlineTest?.world !== undefined,
        ),
      { timeout: 20_000 },
    )
    .toBe(true);
  await page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = (window as any).__breachlineTest.world;
    w.enqueue({ type: 'placeTower', towerType: 'pulse-turret', x: 1000, y: 265 });
    w.enqueue({ type: 'setSpeed', speed: 3 });
    w.enqueue({ type: 'startRound' });
  });
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const w = (window as any).__breachlineTest.world;
          return `${w.state.round}:${w.state.phase}`;
        }),
      { timeout: 60_000 },
    )
    .toBe('1:build');
  await page.waitForTimeout(600); // let the IndexedDB write land

  await page.goto('/');
  await expect.poll(() => scenes(page), { timeout: 20_000 }).toContain('Menu');
  await page.waitForTimeout(500);
  await press(page, touch, PLAY);
  await expect.poll(() => scenes(page)).toContain('MapSelect');
  await press(page, touch, MAP_START);
  await expect.poll(() => scenes(page)).toContain('Loadout');
  await page.waitForTimeout(300);
  await press(page, touch, LOADOUT_START);
  await expect.poll(() => confirmOpen(page)).toBe(true);

  await press(page, touch, CANCEL);
  await expect.poll(() => confirmOpen(page)).toBe(false);
  expect(await scenes(page)).toContain('Loadout');

  await press(page, touch, LOADOUT_START);
  await expect.poll(() => confirmOpen(page)).toBe(true);
  await press(page, touch, REPLACE);
  await expect.poll(() => scenes(page), { timeout: 20_000 }).toContain('Game');
});
