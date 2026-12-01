import { expect, test, type Page } from '@playwright/test';

/**
 * G7-D1 in the real game (Graphics High):
 * - D1: a boss under focus fire gets rim flashes only (no white silhouette), under 3 a second;
 *   two T5 moments 100 ms apart produce ONE full-screen flash (shared ≥ 1 s gate).
 * - D3: an ore extractor's collect plays its FX row and a HUD cash pop-up; a radar pings.
 * Run: PW_CHANNEL=chrome PW_PORT=5495 npx playwright test tests/e2e/g7-d1-fx.spec.ts
 *   --project=desktop-chromium --project=pixel-7-landscape --workers=1
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

async function boot(page: Page): Promise<string[]> {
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
  await page.goto('/?map=verdant-hollow&difficulty=medium&mode=sandbox&touch=0&seed=5');
  await expect(page.locator('#game canvas')).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => (window as any).__breachlineTest !== undefined), {
      timeout: 30_000,
    })
    .toBe(true);
  // a helper in the page: place `type` at the nearest valid spot to (wx, wy)
  await page.evaluate(() => {
    const h = (window as any).__breachlineTest;
    (window as any).__g7place = (type: string, wx: number, wy: number): number => {
      const w = h.world;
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
  });
  return errors;
}

test('D1: boss hits are rims under 3 Hz; back-to-back T5s give one screen flash', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors = await boot(page);
  const before = await page.evaluate(() => {
    const h = (window as any).__breachlineTest;
    const place = (window as any).__g7place;
    h.port.sandboxSpawn('titan', [], 0);
    const w = h.world;
    for (let i = 0; i < 120; i++) w.tick(); // walk it onto the map
    const u = w.units;
    const x = u.x[u.count - 1];
    const y = u.y[u.count - 1];
    // focus fire around where the boss is (it walks slowly)
    for (const [t, dx, dy] of [
      ['pulse-turret', 60, 60],
      ['laser-lance', -60, 60],
      ['arc-coil', 60, -60],
      ['pulse-turret', -60, -60],
    ] as const)
      place(t, x + dx, y + dy);
    h.port.startOrFastForward();
    const fx = (window as any).__breachline.scene.getScene('Game').combatFx;
    return { flashes: fx.hits.flashes, rims: fx.hits.rimFlashes, t: performance.now() };
  });
  await page.waitForTimeout(5000);
  const after = await page.evaluate(() => {
    const fx = (window as any).__breachline.scene.getScene('Game').combatFx;
    return { flashes: fx.hits.flashes, rims: fx.hits.rimFlashes, t: performance.now() };
  });
  const secs = (after.t - before.t) / 1000;
  expect(after.flashes - before.flashes).toBe(0); // the only unit is a boss: no silhouette
  expect(after.rims - before.rims).toBeGreaterThan(0); // it was hit, and showed it
  expect((after.rims - before.rims) / secs).toBeLessThan(3);

  // two T5 moments 100 ms apart (two different tower types): one full-screen flash
  const gate = await page.evaluate(async () => {
    const h = (window as any).__breachlineTest;
    const w = h.world;
    const place = (window as any).__g7place;
    const fx = (window as any).__breachline.scene.getScene('Game').combatFx;
    const a = place('missile-battery', 360, 500);
    const b = place('cryo-emitter', 900, 500);
    const allowed0 = fx.screenFlashes.allowed;
    const denied0 = fx.screenFlashes.denied;
    for (let k = 0; k < 5; k++) w.enqueue({ type: 'upgradeTower', towerId: a, path: 0 });
    w.tick();
    await new Promise((r) => setTimeout(r, 100));
    for (let k = 0; k < 5; k++) w.enqueue({ type: 'upgradeTower', towerId: b, path: 0 });
    w.tick();
    return {
      t5: [fx.juice.hasPlayedUltimate(a), fx.juice.hasPlayedUltimate(b)],
      allowed: fx.screenFlashes.allowed - allowed0,
      denied: fx.screenFlashes.denied - denied0,
    };
  });
  expect(gate.t5).toEqual([true, true]);
  expect(gate.allowed).toBe(1);
  expect(gate.denied).toBe(1);
  await page.waitForTimeout(300);
  expect(errors).toEqual([]);
});

test('D3: ore collect plays its FX and a HUD cash pop-up; a radar pings', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = await boot(page);
  const ids = await page.evaluate(() => {
    const place = (window as any).__g7place;
    return { ore: place('ore-extractor', 300, 500), radar: place('radar', 800, 600) };
  });
  expect(ids.ore).toBeGreaterThanOrEqual(0);
  expect(ids.radar).toBeGreaterThanOrEqual(0);
  // a round long enough for the extractor's first pickups
  await page.evaluate(() => {
    const h = (window as any).__breachlineTest;
    for (let i = 0; i < 30; i++) h.port.sandboxSpawn('plated', [], 0);
    h.port.startOrFastForward();
    const w = h.world;
    for (let i = 0; i < 60 * 8; i++) w.tick();
  });
  await page.waitForTimeout(3500); // radar pings run on the render clock
  const r = await page.evaluate(
    ({ ore }) => {
      const h = (window as any).__breachlineTest;
      const g = (window as any).__breachline.scene.getScene('Game');
      const before = g.combatFx.orePayouts;
      const popups0 = g.hud.popups.count;
      h.world.enqueue({ type: 'collectTower', towerId: ore });
      h.world.tick();
      return {
        payouts: g.combatFx.orePayouts - before,
        popups: g.hud.popups.count - popups0,
        pings: g.combatFx.radarPings,
      };
    },
    { ore: ids.ore },
  );
  expect(r.payouts).toBeGreaterThan(0);
  expect(r.popups).toBeGreaterThan(0);
  expect(r.pings).toBeGreaterThan(0);
  await page.waitForTimeout(300);
  expect(errors).toEqual([]);
});
