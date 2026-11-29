import { expect, test, type Page } from '@playwright/test';
import { rectCentre, settingsActionRects } from '../../src/game/ui/settings/settingsConfig';
import { shotDir } from './shotDir';

/**
 * P4-25: "How to play" is reachable from the main menu (? button and Settings) and from the pause
 * panel; Settings has "Replay tutorial". `PW_SCREENSHOTS=1` writes docs/screens/p4-25-<shot>-<project>.png.
 * Run: PW_CHANNEL=chrome PW_PORT=4325 npx playwright test tests/e2e/p4-25-help.spec.ts
 * --project=desktop-chromium --project=pixel-7-landscape
 */

const HELP_BTN = { x: 1542, y: 58 };
const SETTINGS_BTN = { x: 687, y: 646 };
const NEXT = { x: 1322, y: 812 };
const CLOSE = { x: 800, y: 812 };
const MENU_HOW = rectCentre(settingsActionRects('menu').howTo); // P5-53: derived
const MENU_REPLAY = rectCentre(settingsActionRects('menu').replay);
const PLAY = { x: 800, y: 435 };
const START = { x: 1355, y: 834 };
const DUSTFALL = { x: 280, y: 316 };
const EASY = { x: 300, y: 614 };
const LOADOUT_START = { x: 1260, y: 844 };
const PAUSE = { x: 1562, y: 31 };
const PAUSE_HOW = rectCentre(settingsActionRects('pause').howTo);
const FLAG = 'breachline.tutorial.v1';

type P = { x: number; y: number };

async function press(page: Page, touch: boolean, p: P): Promise<void> {
  const box = await page.locator('#game canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  const x = box.x + (p.x * box.width) / 1600;
  const y = box.y + (p.y * box.height) / 900;
  if (touch) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

async function scenes(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const g = (window as any).__breachline;
    return g ? g.scene.getScenes(true).map((s: { scene: { key: string } }) => s.scene.key) : [];
  });
}
const waitScene = (page: Page, key: string) =>
  expect.poll(() => scenes(page), { timeout: 20_000, intervals: [100] }).toContain(key);

/**
 * G5-D2: screenshots only with `PW_SCREENSHOTS=1`. Each one costs 0.5-1.5 s on software-GL
 * Chromium (more on CI), and 16 of them ran this spec past its budget; the assertions don't need
 * them (a failure keeps the Playwright trace).
 */
function shooter(page: Page, info: { project: { name: string } }) {
  const tag = info.project.name === 'desktop-chromium' ? 'desktop' : 'pixel7';
  return async (name: string): Promise<void> => {
    if (!process.env.PW_SCREENSHOTS) return;
    await page.screenshot({ path: shotDir(`docs/screens/p4-25-${name}-${tag}.png`) });
  };
}

/** The Menu help panel's open state and page (G5-D2: wait on it, not on fixed timeouts). */
const helpPage = (page: Page): Promise<{ open: boolean; page: number; count: number }> =>
  page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const h = (window as any).__breachline.scene.getScene('Menu').help;
    // the Menu drops its panel (help = null) once it closes
    if (!h) return { open: false, page: -1, count: 0 };
    return { open: h.isOpen === true, page: h.page as number, count: h.pageCount as number };
  });

test('menu: ? opens the help, every page shows, Settings has How to play + Replay tutorial', async ({
  page,
}, info) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const touch = info.project.use.hasTouch === true;
  const shot = shooter(page, info);
  await page.goto('/');
  await waitScene(page, 'Menu');
  await page.waitForTimeout(400);
  await shot('0-menu');

  await press(page, touch, HELP_BTN);
  await expect
    .poll(() => helpPage(page), { timeout: 20_000 })
    .toMatchObject({ open: true, page: 0 });
  const pages = [
    '1-controls',
    '2-damage',
    '3-counters',
    '4-camo',
    '5-flying',
    '6-threats',
    '7-mechanics',
    // P5-58: towers and the challenge list got their own pages
    '8-mechanics-towers',
    '9-modes',
    '10-challenges-1',
    '11-challenges-2',
    '12-challenges-3',
  ];
  expect((await helpPage(page)).count).toBe(pages.length);
  for (const [i, name] of pages.entries()) {
    // every page must fit its content area (no clipping, no scrolling)
    const fit = await page.evaluate(() => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const h = (window as any).__breachline.scene.getScene('Menu').help;
      return {
        used: h.usedHeight as number,
        room: h.contentHeight as number,
        scale: h.scale as number,
      };
    });
    // >= 10% slack whatever font the engine resolves for system-ui (G4 F2)
    expect(fit.used, `${name} scale ${fit.scale}`).toBeLessThanOrEqual(fit.room * 0.9);
    await shot(name);
    if (i === pages.length - 1) break; // Next is dimmed on the last page
    await press(page, touch, NEXT);
    await expect.poll(async () => (await helpPage(page)).page, { timeout: 20_000 }).toBe(i + 1);
  }
  await press(page, touch, CLOSE);
  await expect.poll(async () => (await helpPage(page)).open, { timeout: 20_000 }).toBe(false);

  // Settings (menu): How to play opens, Replay tutorial clears the flag
  await page.evaluate((k) => localStorage.setItem(k, '{"done":true}'), FLAG);
  await press(page, touch, SETTINGS_BTN);
  await page.waitForTimeout(300);
  await shot('8-settings-menu');
  await press(page, touch, MENU_REPLAY);
  await page.waitForTimeout(200);
  expect(await page.evaluate((k) => localStorage.getItem(k), FLAG)).toBe('{"done":false}');
  await shot('9-settings-replayed');
  await press(page, touch, MENU_HOW);
  await page.waitForTimeout(300);
  await shot('10-help-from-settings');
  expect(errors).toEqual([]);
});

test('pause: the pause panel opens How to play and closes it with the panel', async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const touch = info.project.use.hasTouch === true;
  const shot = shooter(page, info);
  await page.addInitScript(([k]) => localStorage.setItem(k as string, '{"done":true}'), [FLAG]);
  await page.goto('/');
  await waitScene(page, 'Menu');
  await page.waitForTimeout(300);
  await press(page, touch, PLAY);
  await waitScene(page, 'MapSelect');
  await press(page, touch, DUSTFALL);
  await press(page, touch, EASY);
  await press(page, touch, START);
  await waitScene(page, 'Loadout');
  await press(page, touch, LOADOUT_START);
  await waitScene(page, 'Game');
  await page.waitForTimeout(800);
  await press(page, touch, PAUSE);
  await page.waitForTimeout(300);
  await shot('11-pause');
  await press(page, touch, PAUSE_HOW);
  await page.waitForTimeout(300);
  await shot('12-help-from-pause');
  await press(page, touch, CLOSE);
  await page.waitForTimeout(250);
  await shot('13-pause-again');
  expect(errors).toEqual([]);
});
