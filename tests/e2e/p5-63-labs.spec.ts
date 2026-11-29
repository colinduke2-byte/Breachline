import { expect, test, type Page } from '@playwright/test';
import { LABS_UI as U } from '../../src/game/ui/labs/config';
import { shotDir } from './shotDir';

/**
 * P5-63 Tower Labs: open the Labs scene (no Menu button yet, see docs/requests.md), give Shards,
 * buy two Pulse Lab levels with real clicks, start a Standard match and see the buff on a placed
 * Pulse Turret; a Challenge match gets none.
 * Run: PW_CHANNEL=chrome PW_PORT=5363 npx playwright test tests/e2e/p5-63-labs.spec.ts
 * --project=desktop-chromium --project=pixel-7-landscape
 */
async function press(page: Page, touch: boolean, x: number, y: number): Promise<void> {
  const box = await page.locator('#game canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  const p = { x: box.x + (x * box.width) / 1600, y: box.y + (y * box.height) / 900 };
  if (touch) await page.touchscreen.tap(p.x, p.y);
  else await page.mouse.click(p.x, p.y);
}

const rateOfPlacedPulse = (page: Page): Promise<number> =>
  page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = (window as any).__breachlineTest.world;
    w.enqueue({ type: 'placeTower', towerType: 'pulse-turret', x: 300, y: 495 });
    w.tick();
    return w.getTower(w.towerList()[0].id).buffs.rateMul as number;
  });

test('buy Lab levels, then the buff shows on a tower in a Standard match only', async ({
  page,
}, info) => {
  test.setTimeout(150_000);
  const touch = info.project.name.includes('pixel');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto('/');
  await expect(page.locator('#game canvas')).toBeVisible();
  // the lazy chunk registers after boot
  await expect
    .poll(
      () =>
        page.evaluate(
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          () => !!(window as any).__breachline?.scene.getScene('Labs'),
        ),
      { timeout: 30_000 },
    )
    .toBe(true);
  await page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const g = (window as any).__breachline;
    g.scene.getScenes(true).forEach((s: { scene: { key: string } }) => g.scene.stop(s.scene.key));
    g.scene.start('Labs');
  });
  const scene = `window.__breachline.scene.getScene('Labs')`;
  await expect.poll(() => page.evaluate(`!!${scene}.model`), { timeout: 20_000 }).toBe(true);
  await page.evaluate(
    `(() => { const h = ${scene}.host; h.commit({ ...h.profile, shards: 500 }); ${scene}.refresh(); })()`,
  );

  // Pulse Foundry is the first card; select it, then buy twice
  const c = (await page.evaluate(`${scene}.cardCenter(0)`)) as { x: number; y: number };
  await press(page, touch, c.x, c.y);
  const b = (await page.evaluate(`${scene}.buyCenter()`)) as { x: number; y: number };
  await press(page, touch, b.x, b.y);
  await press(page, touch, b.x, b.y);
  expect(await page.evaluate(`${scene}.host.labs['pulse-turret']`)).toBe(2);
  expect(await page.evaluate(`${scene}.host.profile.shards`)).toBe(500 - 25 - 45);
  expect(U.detail.x).toBeGreaterThan(0);
  if (process.env.PW_SCREENSHOTS && info.project.name === 'desktop-chromium') {
    await page.screenshot({ path: shotDir('docs/screens/p5-63-labs.png') });
  }

  // persisted: wait for the write, then a Standard match (fresh document)
  await page.evaluate(`${scene}.host.flush()`);
  await page.goto('/?map=dustfall-mine&difficulty=medium&touch=0');
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            (window as unknown as { __breachlineTest?: unknown }).__breachlineTest !== undefined,
        ),
      { timeout: 30_000 },
    )
    .toBe(true);
  // Pulse Lab 1 and 2: +3% rate (level 2 is range)
  expect(await rateOfPlacedPulse(page)).toBeCloseTo(1.03, 6);

  // a Challenge match: Labs forced off
  await page.goto('/?map=dustfall-mine&mode=challenge&challenge=austerity&touch=0');
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            (window as unknown as { __breachlineTest?: unknown }).__breachlineTest !== undefined,
        ),
      { timeout: 30_000 },
    )
    .toBe(true);
  expect(await rateOfPlacedPulse(page)).toBe(1);
  expect(errors).toEqual([]);
});
