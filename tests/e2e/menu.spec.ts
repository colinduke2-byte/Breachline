import { expect, test, type Page } from '@playwright/test';
import { rectCentre, settingsButtonRects } from '../../src/game/ui/settings/settingsConfig';
import { shotDir } from './shotDir';

/**
 * P2-23 menu flow: Menu -> Map select -> Medium Dustfall -> game loads, back navigation, Quit to
 * menu from the pause panel, and a Sandbox match. Screenshots go to docs/screens/p2-23-*.png
 * (reviewed by hand). Run with `PW_CHANNEL=chrome npx playwright test tests/e2e/menu.spec.ts
 * --project=desktop-chromium --project=pixel-7-landscape`.
 */

// Logical (1600x900) button centres (see scenes/Menu.ts, MapSelect.ts, settings panel layout).
const PLAY = { x: 800, y: 435 };
const BACK = { x: 185, y: 834 };
const START = { x: 1355, y: 834 };
const DUSTFALL = { x: 280, y: 316 };
const MEDIUM = { x: 800, y: 614 };
const SANDBOX_MODE = { x: 505, y: 734 };
const QUIT = rectCentre(settingsButtonRects('pause').quit); // P4-30: derived, not hard-coded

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

async function scenes(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const g = (window as any).__breachline;
    return g ? g.scene.getScenes(true).map((s: { scene: { key: string } }) => s.scene.key) : [];
  });
}

async function waitScene(page: Page, key: string): Promise<void> {
  await expect.poll(() => scenes(page), { timeout: 20_000, intervals: [100] }).toContain(key);
}

interface Match {
  mode: string;
  map: string;
  difficulty: string;
  lives: number;
  towers: number;
}

async function match(page: Page): Promise<Match> {
  return page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const h = (window as any).__breachlineTest;
    const w = h.world;
    return {
      mode: w.mode,
      map: w.content.map.id,
      difficulty: w.content.difficulty.id,
      lives: w.state.lives,
      towers: w.towerList().length,
    };
  });
}

test('menu -> map select -> Medium Dustfall -> game; back; quit to menu; sandbox', async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  const touch = info.project.use.hasTouch === true;
  const shot = (name: string): string => {
    const reviewed = { 'desktop-chromium': 'desktop', 'pixel-7-landscape': 'pixel7' } as Record<
      string,
      string
    >;
    const t = reviewed[info.project.name];
    return t
      ? shotDir(`docs/screens/p2-23-${t}-${name}.png`)
      : info.outputPath(`${info.project.name}-${name}.png`);
  };

  await page.goto('/');
  await expect(page.locator('#game canvas')).toBeVisible();
  await waitScene(page, 'Menu');
  await page.waitForTimeout(300);
  await page.screenshot({ path: shot('menu') });

  // Play -> map select; Back -> menu; Play again
  await press(page, touch, PLAY.x, PLAY.y);
  await waitScene(page, 'MapSelect');
  await page.waitForTimeout(300);
  await page.screenshot({ path: shot('map-select') });
  await press(page, touch, BACK.x, BACK.y);
  await waitScene(page, 'Menu');
  await press(page, touch, PLAY.x, PLAY.y);
  await waitScene(page, 'MapSelect');

  // Medium Dustfall (explicit picks), Start
  await press(page, touch, DUSTFALL.x, DUSTFALL.y);
  await press(page, touch, MEDIUM.x, MEDIUM.y);
  await press(page, touch, START.x, START.y);
  await waitScene(page, 'Loadout'); // P3-34
  await press(page, touch, 1260, 844);
  await waitScene(page, 'Game');
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { __breachlineTest?: unknown }).__breachlineTest !== undefined,
      ),
    )
    .toBe(true);
  expect(await match(page)).toEqual({
    mode: 'standard',
    map: 'dustfall-mine',
    difficulty: 'medium',
    lives: 150,
    towers: 0,
  });
  await page.screenshot({ path: shot('game') });

  // Pause (P), Quit to menu
  await page.keyboard.press('p');
  await page.waitForTimeout(300);
  await page.screenshot({ path: shot('pause') });
  await press(page, touch, QUIT.x, QUIT.y);
  await waitScene(page, 'Menu');
  expect(await scenes(page)).not.toContain('Game');

  // Sandbox on the remembered map
  await press(page, touch, PLAY.x, PLAY.y);
  await waitScene(page, 'MapSelect');
  await press(page, touch, SANDBOX_MODE.x, SANDBOX_MODE.y);
  await press(page, touch, START.x, START.y);
  // P4-11: the match above left a save, so Sandbox asks "Replace your saved match?" -> Replace.
  await page.waitForTimeout(300);
  await press(page, touch, 630, 542);
  await waitScene(page, 'Sandbox');
  await waitScene(page, 'Game');
  await expect.poll(async () => (await match(page)).mode, { timeout: 10_000 }).toBe('sandbox');
  await page.waitForTimeout(300);
  await page.screenshot({ path: shot('sandbox') });

  // The panel swallows clicks: with a tower in hand, a click on the panel places nothing.
  const spot = await page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const port = (window as any).__breachlineTest.port;
    port.beginPlacement('pulse-turret');
    for (let y = 100; y < 700; y += 20) {
      for (let x = 40; x < 400; x += 20) {
        port.setGhost(x, y);
        if (port.pendingPlacementValid()) return { x, y };
      }
    }
    return null;
  });
  expect(spot).not.toBeNull();
  await press(page, touch, spot!.x, spot!.y);
  await page.waitForTimeout(200);
  expect((await match(page)).towers).toBe(0);

  // Sandbox closes with the match
  await page.keyboard.press('p');
  await press(page, touch, QUIT.x, QUIT.y);
  await waitScene(page, 'Menu');
  expect(await scenes(page)).not.toContain('Sandbox');
  expect(errors).toEqual([]);
});
