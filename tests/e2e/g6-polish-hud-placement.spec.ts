import { expect, test } from '@playwright/test';

/**
 * G6-polish (Colin's screenshot: a tower hidden behind the Q button): in a live Sandbox match with
 * an ability on the bar, a tower can't be placed under (or half under) the bottom-left HUD stack.
 * The ghost is invalid there and confirming toasts "Too close to the controls"; a spot clear of
 * the bar still places. Runs on desktop and Pixel 7 landscape (same 1600×900 logical layout).
 *
 * Run: `PW_CHANNEL=chrome PW_PORT=5468 npx playwright test tests/e2e/g6-polish-hud-placement.spec.ts
 * --project=desktop-chromium --project=pixel-7-landscape`.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

const ABILITY_TOWERS = ['rail-sniper', 'pulse-turret', 'arc-coil', 'missile-battery'];

test('no tower under the abilities bar', async ({ page }, info) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?map=verdant-hollow&difficulty=hard&mode=sandbox&seed=1');
  await expect
    .poll(() => page.evaluate(() => (window as any).__breachlineTest?.world !== undefined), {
      timeout: 60_000,
    })
    .toBe(true);
  await page.waitForTimeout(500);

  // one ability on the bar: place towers away from the corner and push path A until one appears
  const abilities = await page.evaluate((types) => {
    const h = (window as any).__breachlineTest;
    const count = () => h.port.getViewModel().abilities.length;
    let k = 0;
    for (let y = 120; y < 600 && k < types.length && count() === 0; y += 90) {
      for (let x = 300; x < 1200 && k < types.length && count() === 0; x += 90) {
        h.port.beginPlacement(types[k]);
        h.port.setGhost(x, y);
        const r = h.port.placementResult();
        if (!r || !r.ok) {
          h.port.cancelPlacement();
          continue;
        }
        h.port.confirmPlacement();
        h.world.tick();
        k++;
        const t = h.world.towerList().at(-1);
        for (let i = 0; i < 5 && count() === 0; i++) {
          h.port.upgrade(t.state.id, 0);
          h.world.tick();
          h.port.update(0);
        }
      }
    }
    return count();
  }, ABILITY_TOWERS);
  expect(abilities).toBeGreaterThan(0);
  await page.evaluate(() => (window as any).__breachlineTest.port.selectTower(null));
  await page.waitForTimeout(300);

  const r = await page.evaluate(() => {
    const h = (window as any).__breachlineTest;
    const before = h.world.towerList().length;
    // P7-20 / G7 F7: the Q slot of the ability tray (plate margin 16 + pad 8, slot 64, bottom-left)
    const q = { x: 24, y: 900 - 16 - 8 - 64, w: 64, h: 64 };
    const tryAt = (x: number, y: number) => {
      h.port.beginPlacement('pulse-turret');
      h.port.setGhost(x, y);
      const ok = h.port.placementResult()?.ok === true;
      h.port.confirmPlacement();
      h.world.tick();
      h.port.update(0);
      const toast = h.port.getViewModel().toasts.at(-1)?.text ?? null;
      const placed = h.world.towerList().length;
      h.port.cancelPlacement();
      return { ok, toast, placed };
    };
    const under = tryAt(q.x + q.w / 2, q.y + q.h / 2);
    const half = tryAt(q.x + q.w + 20, q.y + q.h / 2); // art (r 32) overlaps the tray plate
    return { before, under, half };
  });
  expect(r.under.ok).toBe(false);
  expect(r.under.toast).toBe('Too close to the controls');
  expect(r.under.placed).toBe(r.before);
  expect(r.half.ok).toBe(false);
  expect(r.half.placed).toBe(r.before);

  // the ghost drawn under the button, for the record
  await page.evaluate(() => {
    const h = (window as any).__breachlineTest;
    h.port.beginPlacement('pulse-turret');
    h.port.setGhost(60, 840);
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: info.outputPath('g6-polish-ghost-under-q.png') });
  expect(errors).toEqual([]);
});
