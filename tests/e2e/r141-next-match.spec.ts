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
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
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

test('held keys buy once, and Tab and / never reach the browser', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/?map=verdant-hollow&difficulty=medium&touch=0');
  await page.waitForFunction(() => (window as any).__breachlineTest !== undefined, null, {
    timeout: 60_000,
  });
  const r = await page.evaluate(() => {
    const h = (window as any).__breachlineTest;
    const w = h.world;
    w.s.cash = 100_000;
    w.unlocks.unlockAll = true;
    for (let x = 80; x < 1200 && w.towerList().length === 0; x += 40)
      for (let y = 120; y < 800 && w.towerList().length === 0; y += 40) {
        const cmd = { type: 'placeTower', towerType: 'pulse-turret', x, y };
        if (w.check(cmd).ok) {
          w.enqueue(cmd);
          w.tick();
        }
      }
    const t = w.towerList()[0];
    h.port.selectTower(t.state.id);
    const game = (window as any).__breachline;
    const press = (key: string, repeat: boolean, ctrlKey = false): boolean => {
      const ev = new KeyboardEvent('keydown', { key, repeat, ctrlKey, cancelable: true });
      game.scene.getScene('Game').input.keyboard.emit('keydown', ev);
      return ev.defaultPrevented;
    };
    const prevented = [press('/', false), press('/', true), press('/', true), press('Tab', true)];
    const ctrlTab = press('Tab', false, true);
    w.tick();
    return { tiers: [...t.state.tiers], prevented, ctrlTab };
  });
  expect(r).toEqual({ tiers: [0, 0, 1], prevented: [true, true, true, true], ctrlTab: false });
});

for (const how of ['not an image', 'failed request'])
  test(`map art that does not load (${how}) never blocks the map`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.route(/bg-verdant-hollow.*\.png/, (r) =>
      how === 'failed request'
        ? r.abort()
        : r.fulfill({ status: 200, contentType: 'text/html', body: '<p>nope</p>' }),
    );
    await page.goto('/');
    await page.waitForFunction(() => (window as any).__breachline?.scene?.isActive('Menu'), null, {
      timeout: 60_000,
    });
    await page.evaluate(() =>
      (window as any).__breachline.scene.getScene('Menu').scene.start('Game', {
        config: { mapId: 'verdant-hollow', difficultyId: 'medium', mode: 'standard' },
      }),
    );
    await page.waitForFunction(() => (window as any).__breachlineTest !== undefined, null, {
      timeout: 60_000,
    });
    await expect
      .poll(
        () =>
          page.evaluate(
            () =>
              (window as any).__breachline.scene.getScene('Game').children.getByName('bg-veil') ===
              null,
          ),
        { timeout: 20_000 },
      )
      .toBe(true);
  });
