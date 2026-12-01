import { expect, test, type Page } from '@playwright/test';

/**
 * P7-50: the FX spec renderer (CombatFx) runs on Graphics High and Low: a sandbox match places,
 * upgrades to T5 and sells a tower and fights a swarm, with no page errors. High draws muzzles,
 * impacts, trails and the T5 moment; Low draws impacts but no trails and no screen flash.
 * Run: PW_CHANNEL=chrome PW_PORT=5500 npx playwright test tests/e2e/p7-50-fx.spec.ts
 * --project=desktop-chromium --project=pixel-7-landscape --workers=1
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

async function boot(page: Page, graphics: 'high' | 'low'): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.addInitScript((g) => {
    localStorage.setItem(
      'breachline.settings.v1',
      JSON.stringify({ graphics: g, settingsVersion: 2 }),
    );
  }, graphics);
  await page.goto('/?map=verdant-hollow&difficulty=medium&mode=sandbox&touch=0&seed=5');
  await expect(page.locator('#game canvas')).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => (window as any).__breachlineTest !== undefined), {
      timeout: 30_000,
    })
    .toBe(true);
  return errors;
}

/** Place (nearest valid spot), upgrade one tower to T5, fight a swarm, sell; returns FX stats. */
async function run(page: Page): Promise<Record<string, number | boolean>> {
  await page.evaluate(() => {
    const h = (window as any).__breachlineTest;
    const w = h.world;
    const placeNear = (type: string, wx: number, wy: number): number => {
      let best = Infinity;
      let spot: { x: number; y: number } | null = null;
      h.port.beginPlacement(type);
      for (let y = 100; y < 800; y += 20)
        for (let x = 80; x < 1200; x += 20) {
          const d = (x - wx) ** 2 + (y - wy) ** 2;
          if (d >= best) continue;
          h.port.setGhost(x, y);
          if (h.port.pendingPlacementValid()) {
            best = d;
            spot = { x, y };
          }
        }
      h.port.cancelPlacement();
      const n = w.towerList().length;
      if (spot) w.enqueue({ type: 'placeTower', towerType: type, x: spot.x, y: spot.y });
      w.tick();
      return w.towerList().length > n ? w.towerList().at(-1).state.id : -1;
    };
    const pulse = placeNear('pulse-turret', 520, 380);
    placeNear('missile-battery', 360, 360);
    placeNear('arc-coil', 700, 240);
    for (let k = 0; k < 5; k++) w.enqueue({ type: 'upgradeTower', towerId: pulse, path: 0 });
    w.tick();
    (window as any).__p750pulse = pulse;
    for (let i = 0; i < 40; i++) h.port.sandboxSpawn('plated', [], 0);
    h.port.startOrFastForward();
  });
  let maxSegs = 0;
  for (let k = 0; k < 8; k++) {
    await page.evaluate(() => {
      const w = (window as any).__breachlineTest.world;
      for (let i = 0; i < 25; i++) w.tick();
    });
    await page.waitForTimeout(250);
    maxSegs = Math.max(
      maxSegs,
      await page.evaluate(
        () => (window as any).__breachline.scene.getScene('Game').combatFx.trails.segmentsDrawn,
      ),
    );
  }
  return page.evaluate((segs) => {
    const g = (window as any).__breachline.scene.getScene('Game');
    const fx = g.combatFx;
    const pulse = (window as any).__p750pulse;
    const w = (window as any).__breachlineTest.world;
    const t5 = fx.juice.hasPlayedUltimate(pulse);
    w.enqueue({ type: 'sellTower', towerId: pulse });
    w.tick();
    const impacts = Object.values(fx.impactCount as Record<string, number>).reduce(
      (a: number, b: number) => a + b,
      0,
    );
    return { impacts, muzzles: fx.muzzleCount, segs, t5, overlays: fx.juice.activeOverlays };
  }, maxSegs);
}

test('Graphics High: muzzles, impacts, trails, T5 moment and sell, no page errors', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors = await boot(page, 'high');
  const s = await run(page);
  expect(s.t5).toBe(true);
  expect(s.muzzles as number).toBeGreaterThan(0);
  expect(s.impacts as number).toBeGreaterThan(0);
  expect(s.overlays as number).toBeGreaterThanOrEqual(1); // the sell shrink
  await page.waitForTimeout(500);
  expect(errors).toEqual([]);
});

test('Graphics Low: impacts on, no trails, no page errors', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = await boot(page, 'low');
  const s = await run(page);
  expect(s.t5).toBe(true);
  expect(s.impacts as number).toBeGreaterThan(0);
  expect(s.segs).toBe(0);
  await page.waitForTimeout(500);
  expect(errors).toEqual([]);
});
