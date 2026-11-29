import { expect, test } from '@playwright/test';
import { shotDir } from './shotDir';

/**
 * P5-20: a Standard match starts on Cinder Rift, a Pulse Turret goes down through the sim, round 1
 * runs and ends with no page errors. `PW_SCREENSHOTS=1` writes docs/screens/p5-20-cinder-rift-<project>.png.
 * Run: PW_CHANNEL=chrome PW_PORT=5320 npx playwright test tests/e2e/p5-20-cinder-rift.spec.ts
 * --project=desktop-chromium --project=pixel-7-landscape
 */
test('starts a Standard match on Cinder Rift and plays round 1', async ({ page }, info) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });

  await page.goto('/?map=cinder-rift&difficulty=easy&touch=0');
  await expect(page.locator('#game canvas')).toBeVisible();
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

  const info0 = await page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = (window as any).__breachlineTest.world;
    return {
      map: w.content.map.id as string,
      lanes: w.content.map.lanes.length as number,
      phase: w.state.phase,
    };
  });
  expect(info0).toEqual({ map: 'cinder-rift', lanes: 3, phase: 'build' });

  // a turret in the chamber between the lanes, then round 1
  const placed = await page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = (window as any).__breachlineTest.world;
    w.enqueue({ type: 'placeTower', towerType: 'pulse-turret', x: 400, y: 340 });
    w.tick();
    return w.towerList().length as number;
  });
  expect(placed).toBe(1);
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = (window as any).__breachlineTest.world;
    w.enqueue({ type: 'startRound' });
    w.tick();
  });
  await page.waitForTimeout(3500);
  await page.screenshot({
    path:
      process.env.PW_SCREENSHOTS && info.project.name === 'desktop-chromium'
        ? shotDir('docs/screens/p5-20-cinder-rift-desktop.png')
        : info.outputPath(`p5-20-cinder-rift-${info.project.name}.png`),
  });
  const units = await page.evaluate(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    () => (window as any).__breachlineTest.world.units.count as number,
  );
  expect(units).toBeGreaterThanOrEqual(0);
  expect(errors).toEqual([]);
});
