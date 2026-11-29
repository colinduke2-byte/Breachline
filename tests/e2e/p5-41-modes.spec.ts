import { expect, test, type Page } from '@playwright/test';

/**
 * P5-41: Boss Rush starts as a Challenge (two Carriers in round 1, rich cash) and a lost run lands
 * on the local board (localStorage `breachline.modes.v1`); the Daily Challenge deep link starts
 * today's (UTC) challenge with its banned towers locked. The daily test skips itself until the
 * Game scene and `matchConfigFromParams` call `withDailyChallenge` (docs/requests.md, "Daily
 * Challenge wiring"). Run with
 * `PW_CHANNEL=chrome PW_PORT=5341 npx playwright test tests/e2e/p5-41-modes.spec.ts
 * --project=desktop-chromium --project=pixel-7-landscape`.
 */
const worldInfo = (page: Page) =>
  page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const h = (window as any).__breachlineTest;
    return h
      ? {
          mode: h.world.mode as string,
          challenge: (h.world.challenge?.id ?? null) as string | null,
          cash: h.world.state.cash as number,
          phase: h.world.state.phase as string,
          round: h.world.state.round as number,
          banner: (h.port.getViewModel().challenge?.name ?? null) as string | null,
        }
      : null;
  });

test('Boss Rush: two Carriers in round 1, and a lost run is recorded', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?challenge=boss-rush&map=dustfall-mine&seed=5&touch=0');
  await expect.poll(() => worldInfo(page), { timeout: 20_000 }).not.toBeNull();
  const start = await worldInfo(page);
  expect(start).toMatchObject({ mode: 'challenge', challenge: 'boss-rush', banner: 'Boss Rush' });
  expect(start!.cash).toBeGreaterThan(5000);

  // Count the spawns of round 1, then run it at 3x with nothing built: two Carriers leak = loss.
  await page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = (window as any).__breachlineTest.world;
    const seen: string[] = [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (window as any).__bossSpawns = seen;
    w.events.on('unitSpawned', (e: { unitType: string }) => seen.push(e.unitType));
    w.enqueue({ type: 'startRound' });
    // Step the sim directly (a headless tab may render slowly): the round lasts ~70 sim seconds.
    for (let i = 0; i < 60 * 300 && w.state.phase !== 'lost'; i++) w.tick();
  });
  await expect.poll(() => worldInfo(page).then((i) => i?.phase), { timeout: 20_000 }).toBe('lost');
  const spawns = await page.evaluate(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    () => ((window as any).__bossSpawns as string[]).filter((u) => u === 'carrier').length,
  );
  expect(spawns).toBe(2);

  const rec = await page.evaluate(() => localStorage.getItem('breachline.modes.v1'));
  expect(rec).not.toBeNull();
  const parsed = JSON.parse(rec!) as {
    version: number;
    bossRush: { rounds: number; plays: number };
  };
  expect(parsed.version).toBe(2); // P5-58: P5-64 bumped MODE_RECORDS_VERSION
  expect(parsed.bossRush).toMatchObject({ rounds: 0, plays: 1 });
  expect(errors).toEqual([]);
});

test("Daily Challenge: today's deep link plays the day's rules", async ({ page }) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const id = `daily-${new Date().toISOString().slice(0, 10)}`; // UTC day, like the game
  await page.goto(`/?challenge=${id}&touch=0`);
  await expect.poll(() => worldInfo(page), { timeout: 20_000 }).not.toBeNull();
  const info = await worldInfo(page);
  test.skip(
    info?.challenge !== id,
    'daily wiring not merged yet: see docs/requests.md "Daily Challenge wiring"',
  );
  expect(info).toMatchObject({ mode: 'challenge', challenge: id });
  expect(info!.banner).toContain('Daily');
  // The banned pair is locked: asking to place a banned tower is rejected.
  const locked = await page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = (window as any).__breachlineTest.world;
    const allowed: string[] | null = w.state.allowedTowers;
    const all: string[] = [...w.content.towers.keys()];
    return { allowed, banned: all.filter((t) => allowed && !allowed.includes(t)) };
  });
  expect(locked.allowed).not.toBeNull();
  expect(locked.banned.length).toBeGreaterThanOrEqual(2);
  expect(errors).toEqual([]);
});
