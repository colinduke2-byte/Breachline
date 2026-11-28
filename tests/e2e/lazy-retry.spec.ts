import { expect, test, type Page } from '@playwright/test';

/**
 * G4-fix-2 N2: a failed lazy chunk load recovers. The Research chunk is blocked with `page.route`
 * (boot prefetch and the tap both fail), the Menu shows the failure toast with a Reload button,
 * the network comes back, Reload is tapped, and Research then opens. In Chromium a second
 * `import()` of the failed URL never refetches, which is why the toast reloads the page.
 * Service workers are blocked so every chunk request goes through `page.route`.
 * Run: `PW_CHANNEL=chrome PW_PORT=5295 npx playwright test tests/e2e/lazy-retry.spec.ts`.
 */
test.use({ serviceWorkers: 'block' });

// Copies of LOAD_FAILED_TEXT / LOAD_FAILED_RELOAD (src/game/scenes/lazy.ts imports Phaser, which
// cannot load in the Playwright runner); tests/ui/g4-ui.test.ts pins the same strings.
const LOAD_FAILED_TEXT = "Couldn't load. Check your connection, then reload.";
const LOAD_FAILED_RELOAD = 'Reload';

// Menu Research button (left half of the row under Play, see p3-21-research.spec).
const RESEARCH_BTN = { x: 687, y: 550 };
// Toast Reload button centre (src/game/scenes/lazy.ts TOAST: btnY 806, btnH 64).
const RELOAD_BTN = { x: 800, y: 838 };

async function press(page: Page, touch: boolean, p: { x: number; y: number }): Promise<void> {
  const box = await page.locator('#game canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  const q = { x: box.x + (p.x * box.width) / 1600, y: box.y + (p.y * box.height) / 900 };
  if (touch) await page.touchscreen.tap(q.x, q.y);
  else await page.mouse.click(q.x, q.y);
}

const scenes = (page: Page): Promise<string> =>
  page
    .evaluate(() => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const g = (window as any).__breachline;
      return g
        ? g.scene
            .getScenes(true)
            .map((s: { scene: { key: string } }) => s.scene.key)
            .join(',')
        : '';
    })
    .catch(() => ''); // mid-navigation (the Reload) there is no context to ask

/** Every Text string in the Menu scene, including ones inside containers (the toast). */
const menuTexts = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const s = (window as any).__breachline?.scene.getScene('Menu');
    if (!s || !s.sys.isActive()) return [];
    const out: string[] = [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const walk = (list: any[]) => {
      for (const o of list) {
        if (o.type === 'Text') out.push(o.text);
        if (o.list) walk(o.list);
      }
    };
    walk(s.children.list);
    return out;
  });

test('a failed Research chunk shows Reload, and Research opens after reloading', async ({
  page,
}, info) => {
  test.setTimeout(90_000);
  const touch = info.project.use.hasTouch === true;
  let blocked = true;
  let requests = 0;
  await page.route(/\/assets\/Research-[^/]*\.js(\?.*)?$/, (route) => {
    requests++;
    return blocked ? route.abort('failed') : route.continue();
  });
  await page.goto('/');
  await expect.poll(() => scenes(page), { timeout: 30_000 }).toContain('Menu');
  await page.waitForTimeout(500);
  await press(page, touch, RESEARCH_BTN);
  await expect.poll(() => menuTexts(page), { timeout: 10_000 }).toContain(LOAD_FAILED_TEXT);
  expect(await menuTexts(page)).toContain(LOAD_FAILED_RELOAD);
  expect(await scenes(page)).not.toContain('Research');
  expect(requests).toBeGreaterThan(0);

  blocked = false;
  const reloaded = page.waitForEvent('load');
  await press(page, touch, RELOAD_BTN);
  await reloaded;
  await expect.poll(() => scenes(page), { timeout: 30_000 }).toContain('Menu');
  await page.waitForTimeout(500);
  await press(page, touch, RESEARCH_BTN);
  await expect.poll(() => scenes(page), { timeout: 15_000 }).toContain('Research');
});
