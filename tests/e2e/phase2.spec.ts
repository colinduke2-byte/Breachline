import { expect, test, type Page } from '@playwright/test';
import { shotDir } from './shotDir';

/**
 * G2b F7: Phase 2 towers on the two new maps, in Sandbox. For each map: boot a sandbox match
 * directly (`?map=&mode=sandbox`), place three different Phase 2 towers (Laser with Split Beam,
 * Arc Coil, Cryo Emitter), spawn units through the same port commands the Sandbox panel sends
 * (`sandboxSpawn`, a real boss, the Carrier, on Rimeholm), run round 1 at 3x and assert no page
 * errors, no rejected command and, where a boss is spawned, that the boss bar view model shows it.
 * Screenshots go to the Playwright output dir; set `PW_SCREENSHOTS=1` to write the desktop ones to
 * docs/screens/g2b-*.png instead (for the hand-reviewed set).
 *
 * Run with `PW_CHANNEL=chrome npx playwright test tests/e2e/phase2.spec.ts
 * --project=desktop-chromium --project=pixel-7-landscape`.
 */

interface Plan {
  map: string;
  /** [tower type, upgrade path 0 count, upgrade path 1 count, wanted x, wanted y] (nearest valid spot is used) */
  towers: [string, number, number, number, number][];
  spawns: [string, number][];
  tag: string;
  /** Unit id of a `boss: true` unit among `spawns` (the boss bar must show up). */
  boss?: string;
  /** ms into round 1 (at 3x) for the screenshot */
  shotMs: number;
}

const PLANS: Plan[] = [
  {
    map: 'verdant-hollow',
    towers: [
      ['laser-lance', 0, 1, 560, 175],
      ['arc-coil', 1, 0, 740, 360],
      ['cryo-emitter', 1, 0, 560, 330],
    ],
    spawns: [
      ['striker', 4],
      ['spark', 4],
    ],
    tag: 'verdant',
    shotMs: 6500,
  },
  {
    map: 'rimeholm-colony',
    towers: [
      ['laser-lance', 0, 1, 560, 260],
      ['rail-sniper', 1, 0, 800, 380],
      ['missile-battery', 0, 1, 560, 500],
    ],
    spawns: [
      ['carrier', 1],
      ['striker', 4],
    ],
    boss: 'carrier',
    tag: 'rimeholm',
    shotMs: 3500,
  },
];

async function scatterPlace(page: Page, towers: Plan['towers']): Promise<void> {
  const out = await page.evaluate((list) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const h = (window as any).__breachlineTest;
    const port = h.port;
    const w = h.world;
    const placed: number[] = [];
    for (const [type, a, b, wx, wy] of list) {
      let spot: { x: number; y: number } | null = null;
      let best = Infinity;
      port.beginPlacement(type);
      for (let y = 80; y < 820; y += 10) {
        for (let x = 380; x < 1240; x += 10) {
          port.setGhost(x, y);
          const d = (x - wx) ** 2 + (y - wy) ** 2;
          if (d < best && port.pendingPlacementValid()) {
            best = d;
            spot = { x, y };
          }
        }
      }
      port.cancelPlacement();
      if (!spot) return { error: `no spot for ${type}` };
      w.enqueue({ type: 'placeTower', towerType: type, x: spot.x, y: spot.y });
      w.tick();
      const t = w.towerList().find((q: { state: { type: string } }) => q.state.type === type);
      if (!t) return { error: `${type} not placed` };
      for (let k = 0; k < a; k++) w.enqueue({ type: 'upgradeTower', towerId: t.state.id, path: 0 });
      for (let k = 0; k < b; k++) w.enqueue({ type: 'upgradeTower', towerId: t.state.id, path: 1 });
      w.tick();
      placed.push(t.state.id);
    }
    return { placed };
  }, towers);
  expect(out).toEqual({ placed: expect.any(Array) });
}

for (const plan of PLANS) {
  test(`sandbox on ${plan.map}: 3 Phase 2 towers, spawns, a round, no errors`, async ({
    page,
  }, info) => {
    test.setTimeout(150_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    const shot = (name: string): string =>
      process.env.PW_SCREENSHOTS && info.project.name === 'desktop-chromium'
        ? shotDir(`docs/screens/g2b-${plan.tag}-${name}.png`)
        : info.outputPath(`${info.project.name}-${plan.tag}-${name}.png`);

    await page.goto(`/?map=${plan.map}&difficulty=medium&mode=sandbox&touch=0`);
    await expect(page.locator('#game canvas')).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (window as unknown as { __breachlineTest?: unknown }).__breachlineTest !== undefined,
        ),
      )
      .toBe(true);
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

    await scatterPlace(page, plan.towers);

    const spawned = await page.evaluate((spawns) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const port = (window as any).__breachlineTest.port;
      let ok = 0;
      for (const [unit, n] of spawns)
        for (let i = 0; i < n; i++) if (port.sandboxSpawn(unit, [], 0).ok) ok++;
      return ok;
    }, plan.spawns);
    expect(spawned).toBe(plan.spawns.reduce((s, [, n]) => s + n, 0));

    // Round 1 at 3x, then watch a while.
    const press = (): Promise<void> =>
      page.evaluate(() => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (window as any).__breachlineTest.port.startOrFastForward();
      });
    await press(); // start the round
    await expect
      .poll(() =>
        page.evaluate(
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          () => (window as any).__breachlineTest.world.state.phase as string,
        ),
      )
      .toBe('round');
    if (plan.boss) {
      // Boss bar: the HUD view model carries the boss while it is alive (not null, HP > 0).
      await expect
        .poll(() =>
          page.evaluate(
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            () => (window as any).__breachlineTest.port.getViewModel().boss as unknown,
          ),
        )
        .toMatchObject({ hp: expect.any(Number), maxHp: expect.any(Number) });
      const bar = await page.evaluate(
        () =>
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (window as any).__breachlineTest.port.getViewModel().boss as {
            hp: number;
            maxHp: number;
          },
      );
      expect(bar.hp).toBeGreaterThan(0);
      expect(bar.maxHp).toBeGreaterThanOrEqual(bar.hp);
      // G3 F6: the boss track is playing while the boss is alive.
      const music = await page.evaluate(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        () => (window as any).__breachlineTest.musicMode() as string | null,
      );
      expect(music).toBe('boss');
    }
    await press(); // 2x
    await press(); // 3x
    await page.waitForTimeout(plan.shotMs);
    await page.screenshot({ path: shot('match') });
    await expect
      .poll(
        () =>
          page.evaluate(
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            () => (window as any).__breachlineTest.world.state.phase as string,
          ),
        { timeout: 120_000, intervals: [500] },
      )
      .toBe('build');

    const info2 = await page.evaluate(() => ({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      rejected: (window as any).__rejected as string[],
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      towers: (window as any).__breachlineTest.world.towerList().length,
    }));
    expect(info2.rejected).toEqual([]);
    expect(info2.towers).toBe(plan.towers.length);
    expect(errors).toEqual([]);
  });
}
