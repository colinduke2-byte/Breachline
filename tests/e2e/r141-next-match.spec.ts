/* eslint-disable @typescript-eslint/no-explicit-any -- test hooks on window are untyped */
import { expect, test } from '@playwright/test';

/**
 * 1.4.1: Phaser reuses the Game scene, and quitting from the pause panel left it paused, so the
 * next match never ran. Pause, quit, start another match, press Space and expect the sim to tick.
 */
test('a match started after quitting from the pause panel runs', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    localStorage.setItem(
      'breachline.settings.v1',
      JSON.stringify({ graphics: 'low', settingsVersion: 2 }),
    );
  });
  const ready = () =>
    page.waitForFunction(() => (window as any).__breachlineTest !== undefined, null, {
      timeout: 60_000,
    });
  await page.goto('/?map=verdant-hollow&difficulty=medium&touch=0');
  await ready();
  await page.keyboard.press('p');
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as any).__breachline.scene.getScene('Game').settingsPanel.isOpen as boolean,
      ),
    )
    .toBe(true);
  await page.evaluate(() => {
    const g = (window as any).__breachline.scene.getScene('Game');
    g.settingsPanel.opts.onQuit();
  });
  await page.waitForFunction(() => (window as any).__breachline.scene.isActive('Menu'));
  await page.evaluate(() => {
    const w = window as any;
    w.__breachlineTest = undefined;
    w.__breachline.scene.getScene('Menu').scene.start('Game', {
      config: { mapId: 'verdant-hollow', difficultyId: 'medium', mode: 'standard' },
    });
  });
  await ready();
  await page.keyboard.press(' ');
  await expect
    .poll(() => page.evaluate(() => (window as any).__breachlineTest.world.state.tick as number), {
      timeout: 20_000,
    })
    .toBeGreaterThan(10);
  expect(errors).toEqual([]);
});
