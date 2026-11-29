import { expect, test, type Page } from '@playwright/test';
import { RESEARCH_UI as U } from '../../src/game/ui/research/config';
import { shotDir } from './shotDir';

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

const tab = (i: number): [number, number] => [
  U.tabs.x + i * U.tabs.pitch + U.tabs.w / 2,
  U.tabs.y + U.tabs.h / 2,
];

const scene = `window.__breachline.scene.getScene('Research')`;
async function branchOf(page: Page): Promise<string> {
  return page.evaluate(`${scene}.branch`) as Promise<string>;
}
async function scrollOf(page: Page): Promise<number> {
  return page.evaluate(`${scene}.scroll`) as Promise<number>;
}
async function nodeXY(page: Page, id: string): Promise<{ x: number; y: number }> {
  return page.evaluate(`${scene}.nodeScreenPos(${JSON.stringify(id)})`) as Promise<{
    x: number;
    y: number;
  }>;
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

test('research scene: tabs, pan, buy, respec with confirm, back', async ({ page }, info) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const touch = info.project.use.hasTouch === true;
  const tag = info.project.name === 'pixel-7-landscape' ? 'pixel7' : 'desktop';
  const shot = async (name: string): Promise<void> => {
    if (process.env.PW_SCREENSHOTS)
      await page.screenshot({ path: shotDir(`docs/screens/p3-21-${tag}-${name}.png`) });
  };

  await page.goto('/');
  await waitScene(page, 'Menu');
  await page.waitForTimeout(400);
  await shot('menu');
  await press(page, touch, RESEARCH_BTN.x, RESEARCH_BTN.y);
  await waitScene(page, 'Research');
  await expect
    .poll(
      () =>
        page.evaluate(
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          () => !!(window as any).__breachline.scene.getScene('Research').model,
        ),
      { timeout: 60_000 },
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

  // The default selection is Calibrated Barrels; buy it.
  await press(page, touch, BUY.x, BUY.y);
  expect((await snap(page)).research).toEqual(['kinetic-1']);
  await press(page, touch, 1100 - 0, 100); // empty area: no effect
  await shot('bought-one');

  // Branch tabs: Logistics, then pick the root and Core Regen with real clicks.
  await press(page, touch, ...tab(3));
  expect(await branchOf(page)).toBe('logistics');
  const logi = await nodeXY(page, 'logistics-1');
  await press(page, touch, logi.x, logi.y);
  expect((await snap(page)).selected).toBe('logistics-1');
  await press(page, touch, BUY.x, BUY.y);
  const regen = await nodeXY(page, 'logistics-2');
  await press(page, touch, regen.x, regen.y);
  expect((await snap(page)).selected).toBe('logistics-2');
  await press(page, touch, BUY.x, BUY.y);
  expect((await snap(page)).research).toEqual(['kinetic-1', 'logistics-1', 'logistics-2']);

  // Pan: dragging the tree scrolls it (and does not select a node); the wheel works too.
  await press(page, touch, ...tab(2));
  expect(await branchOf(page)).toBe('tech');
  expect(await scrollOf(page)).toBe(0);
  if (!touch) {
    const box = (await page.locator('#game canvas').boundingBox())!;
    const sx = box.x + (600 * box.width) / 1600;
    const sy = (y: number) => box.y + (y * box.height) / 900;
    const before = (await snap(page)).selected;
    await page.mouse.move(sx, sy(760));
    await page.mouse.down();
    await page.mouse.move(sx, sy(600), { steps: 6 });
    await page.mouse.move(sx, sy(400), { steps: 6 });
    await page.mouse.up();
    expect(await scrollOf(page)).toBeGreaterThan(100);
    expect((await snap(page)).selected).toBe(before);
    await page.mouse.move(sx, sy(500));
    await page.mouse.wheel(0, 2000);
    await page.waitForTimeout(100);
  } else {
    await page.evaluate(() => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (window as any).__breachline.scene.getScene('Research').setScroll(1e6);
    });
  }
  const maxScroll = await scrollOf(page);
  expect(maxScroll).toBeGreaterThan(100);
  // A locked capstone: selecting works, buying is refused, nothing changes.
  const cap = await nodeXY(page, 'tech-10');
  expect(cap.y).toBeGreaterThan(U.viewport.y);
  expect(cap.y).toBeLessThan(U.viewport.y + U.viewport.h);
  await press(page, touch, cap.x, cap.y);
  expect((await snap(page)).selected).toBe('tech-10');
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
