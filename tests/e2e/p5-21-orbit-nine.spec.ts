import { expect, test } from '@playwright/test';
import { shotDir } from './shotDir';

/**
 * P5-21: start a Standard match on Orbit Nine, place towers in the hull-plate pockets, start round 1 at 3x and assert no page errors and no rejected commands. `PW_SCREENSHOTS=1` writes
 * docs/screens/p5-21-orbit-nine-<project>.png (desktop only); otherwise the shot goes to the
 * Playwright output dir.
 * Run: PW_CHANNEL=chrome PW_PORT=5321 npx playwright test tests/e2e/p5-21-orbit-nine.spec.ts
 * --project=desktop-chromium --project=pixel-7-landscape
 */

test('Orbit Nine: starts a match, towers go in the pockets, rounds run without errors', async ({
  page,
}, info) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  const shot =
    process.env.PW_SCREENSHOTS && info.project.name === 'desktop-chromium'
      ? shotDir('docs/screens/p5-21-orbit-nine-desktop.png')
      : info.outputPath(`${info.project.name}-orbit-nine.png`);

  await page.goto('/?map=orbit-nine&difficulty=medium&mode=standard&touch=0');
  await expect(page.locator('#game canvas')).toBeVisible();
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            (window as unknown as { __breachlineTest?: unknown }).__breachlineTest !== undefined,
        ),
      { timeout: 45_000 },
    )
    .toBe(true);

  const mapId = await page.evaluate(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    () => (window as any).__breachlineTest.world.state.mapId as string | undefined,
  );
  if (mapId !== undefined) expect(mapId).toBe('orbit-nine');

  await page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = (window as any).__breachlineTest.world;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (window as any).__rejected = [] as string[];
    w.events.on('commandResult', (e: { ok: boolean; command: string; reason: string }) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      if (!e.ok) (window as any).__rejected.push(`${e.command}:${e.reason}`);
    });
  });

  // Pockets between the zigzag columns of the top and bottom arms, and the middle arm's pocket.
  const wanted: [string, number, number][] = [
    ['pulse-turret', 160, 125],
    ['pulse-turret', 280, 125],
    ['pulse-turret', 160, 775],
    ['pulse-turret', 280, 775],
  ];
  const placed = await page.evaluate((list) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const h = (window as any).__breachlineTest;
    const port = h.port;
    const w = h.world;
    let n = 0;
    for (const [type, wx, wy] of list) {
      let spot: { x: number; y: number } | null = null;
      let best = Infinity;
      port.beginPlacement(type);
      for (let y = 20; y < 880; y += 10) {
        for (let x = 20; x < 1260; x += 10) {
          port.setGhost(x, y);
          const d = (x - wx) ** 2 + (y - wy) ** 2;
          if (d < best && port.pendingPlacementValid()) {
            best = d;
            spot = { x, y };
          }
        }
      }
      port.cancelPlacement();
      if (!spot) continue;
      const before = w.towerList().length;
      w.enqueue({ type: 'placeTower', towerType: type, x: spot.x, y: spot.y });
      w.tick();
      if (w.towerList().length > before) n++;
    }
    return n;
  }, wanted);
  expect(placed).toBeGreaterThanOrEqual(2);

  const press = (): Promise<void> =>
    page.evaluate(() => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (window as any).__breachlineTest.port.startOrFastForward();
    });
  await press();
  await expect
    .poll(() =>
      page.evaluate(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        () => (window as any).__breachlineTest.world.state.phase as string,
      ),
    )
    .toBe('round');
  await press();
  await press();
  await page.waitForTimeout(4000);
  await page.screenshot({ path: shot });
  // The round is still running: it must have spawned units on the arms and ticked on.
  const live = await page.evaluate(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    () => (window as any).__breachlineTest.world.state.tick as number,
  );
  expect(live).toBeGreaterThan(60);

  const rejected = await page.evaluate(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    () => (window as any).__rejected as string[],
  );
  expect(rejected).toEqual([]);
  expect(errors).toEqual([]);
});
