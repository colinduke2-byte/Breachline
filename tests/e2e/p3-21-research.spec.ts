import { expect, test, type Page } from '@playwright/test';
import { RESEARCH_UI as U } from '../../src/game/ui/research/config';

/**
 * P3-21 research scene: Menu -> Research -> buy nodes with real clicks/taps -> reset with confirm
 * -> Back. Screenshots (reviewed by hand) go to docs/screens/p3-21-*.png with PW_SCREENSHOTS=1.
 * Run: `PW_SCREENSHOTS=1 PW_CHANNEL=chrome npx playwright test tests/e2e/p3-21-research.spec.ts
 * --project=desktop-chromium --project=pixel-7-landscape`.
 */
// Research is the left half of the row under Play (menu column x 580, w 440, half 214).
const RESEARCH_BTN = { x: 687, y: 550 };
const BUY = { x: U.detail.x + U.detail.w / 2, y: U.detail.y + U.detail.h - U.buyBtn.h / 2 - 28 };
const RESET = { x: U.resetBtn.x + U.resetBtn.w / 2, y: U.resetBtn.y + U.resetBtn.h / 2 };
const CONFIRM_RESET = { x: 960, y: 550 };
const BACK = { x: U.backBtn.x + U.backBtn.w / 2, y: U.backBtn.y + U.backBtn.h / 2 };

async function press(page: Page, touch: boolean, x: number, y: number): Promise<void> {
  const box = await page.locator('#game canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  const p = { x: box.x + (x * box.width) / 1600, y: box.y + (y * box.height) / 900 };
  if (touch) await page.touchscreen.tap(p.x, p.y);
  else await page.mouse.click(p.x, p.y);
}

async function waitScene(page: Page, key: string): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const g = (window as any).__breachline;
          return g
            ? g.scene.getScenes(true).map((s: { scene: { key: string } }) => s.scene.key)
            : [];
        }),
      { timeout: 20_000, intervals: [100] },
    )
    .toContain(key);
}

interface Snap {
  research: string[];
  level: number;
  selected: string | null;
  available: number;
}

async function snap(page: Page): Promise<Snap> {
  return page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const s = (window as any).__breachline.scene.getScene('Research');
    return {
      research: [...s.host.profile.research],
      level: s.host.profile.level,
      selected: s.selected,
      available: s.model.points.available,
    };
  });
}

test('research scene: select, buy, reset with confirm, back', async ({ page }, info) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const touch = info.project.use.hasTouch === true;
  const tag = info.project.name === 'pixel-7-landscape' ? 'pixel7' : 'desktop';
  const shot = async (name: string): Promise<void> => {
    if (process.env.PW_SCREENSHOTS)
      await page.screenshot({ path: `docs/screens/p3-21-${tag}-${name}.png` });
  };

  await page.goto('/');
  await waitScene(page, 'Menu');
  await page.waitForTimeout(400);
  await shot('menu');
  await press(page, touch, RESEARCH_BTN.x, RESEARCH_BTN.y);
  await waitScene(page, 'Research');
  await expect
    .poll(() =>
      page.evaluate(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        () => !!(window as any).__breachline.scene.getScene('Research').model,
      ),
    )
    .toBe(true);
  await page.waitForTimeout(300);
  expect((await snap(page)).available).toBe(1); // fresh profile: level 1 = 1 point
  await shot('fresh');

  // Give the profile level 4 (4 points), as after a few games.
  await page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const s = (window as any).__breachline.scene.getScene('Research');
    s.host.commit({ ...s.host.profile, level: 4, xp: 1300 });
    s.refresh();
  });
  expect((await snap(page)).available).toBe(4);

  // The default selection is Calibrated Barrels; buy it, then a locked node says why.
  await press(page, touch, BUY.x, BUY.y);
  expect((await snap(page)).research).toEqual(['kinetic-1']);
  await press(page, touch, 1100 - 0, 100); // empty area: no effect
  await shot('bought-one');
  // Forward Depot (logistics root) then Core Regenerator
  const nodeXY = (col: number, row: number) => ({
    x: U.columns.x + U.columns.pitch / 2 + col * U.columns.pitch,
    y: U.firstRowY + row * U.rowPitch,
  });
  const logi = nodeXY(3, 0);
  await press(page, touch, logi.x, logi.y);
  expect((await snap(page)).selected).toBe('logistics-1');
  await press(page, touch, BUY.x, BUY.y);
  const regen = nodeXY(3, 1);
  await press(page, touch, regen.x - U.pairDx, regen.y);
  expect((await snap(page)).selected).toBe('logistics-2');
  await press(page, touch, BUY.x, BUY.y);
  expect((await snap(page)).research).toEqual(['kinetic-1', 'logistics-1', 'logistics-2']);
  // A locked capstone: buying is refused, nothing changes.
  const cap = nodeXY(2, 3);
  await press(page, touch, cap.x, cap.y);
  expect((await snap(page)).selected).toBe('tech-5');
  await press(page, touch, BUY.x, BUY.y);
  expect((await snap(page)).research).toHaveLength(3);
  await shot('tree');

  // Reset with confirm: cancel keeps, confirm refunds.
  await press(page, touch, RESET.x, RESET.y);
  await page.waitForTimeout(200);
  await shot('confirm');
  await press(page, touch, 640, 550); // Cancel
  expect((await snap(page)).research).toHaveLength(3);
  await press(page, touch, RESET.x, RESET.y);
  await press(page, touch, CONFIRM_RESET.x, CONFIRM_RESET.y);
  const after = await snap(page);
  expect(after.research).toEqual([]);
  expect(after.available).toBe(4);
  await shot('reset');

  await press(page, touch, BACK.x, BACK.y);
  await waitScene(page, 'Menu');
  expect(errors).toEqual([]);
});
