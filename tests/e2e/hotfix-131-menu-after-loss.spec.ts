/* eslint-disable @typescript-eslint/no-explicit-any -- test hooks on window are untyped */
import { expect, test } from '@playwright/test';

/**
 * 1.3.1 hotfix: on Graphics High, leaving a lost match for the menu threw in PostFx.destroy
 * (`cameras.main` is already gone at scene SHUTDOWN), which aborted Game.shutdown and left a blank
 * screen. Lose a real match on High, go to the menu, and expect the Menu scene with no page errors.
 */
test('High graphics: lose, then Menu returns to the menu with no errors', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.addInitScript(() => {
    localStorage.setItem(
      'breachline.settings.v1',
      JSON.stringify({ graphics: 'high', settingsVersion: 2 }),
    );
  });
  await page.goto('/?map=verdant-hollow&difficulty=hard&touch=0');
  await page.waitForFunction(() => (window as any).__breachlineTest !== undefined, null, {
    timeout: 60_000,
  });
  const gfx = await page.evaluate(() => (window as any).__breachlineTest.graphics());
  test.skip(!gfx.webgl, 'needs WebGL: the post stack (and the original bug) only exists there');
  expect(gfx.post).toBe(true); // the repro needs the post stack on
  const over = await page.evaluate(() => {
    const h = (window as any).__breachlineTest;
    const w = h.world;
    w.s.lives = 1;
    h.port.startOrFastForward();
    for (let i = 0; i < 20_000 && !w.isOver; i++) w.tick();
    return w.isOver as boolean;
  });
  expect(over).toBe(true);
  await page.waitForTimeout(1500);
  // leave mid boss-hit shake too (review F1: Effects.stopShake touched cameras.main at shutdown)
  await page.evaluate(() => {
    const g = (window as any).__breachline.scene.getScene('Game');
    g.effects.shaking = true;
    g.leaveToMenu();
  });
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          (window as any).__breachline.scene.getScenes(true).map((s: any) => s.scene.key),
        ),
      { timeout: 20_000 },
    )
    .toContain('Menu');
  expect(errors).toEqual([]);
});
