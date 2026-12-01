import { expect, test, type Page } from '@playwright/test';
import { shotDir } from './shotDir';

/**
 * P7-52 bosses as events: in a sandbox match, several bosses at once get ONE entrance (siren
 * banner + name cards), the stacked HP bars show one row per boss (at most 4), and killing them
 * plays the death sequence, the last one as the finale. On Graphics High and Low, no page errors.
 * Run: PW_CHANNEL=chrome PW_PORT=5502 npx playwright test tests/e2e/p7-52-boss.spec.ts
 * --project=desktop-chromium --project=pixel-7-landscape --workers=1
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

async function boot(page: Page, graphics: 'high' | 'low'): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript((g) => {
    localStorage.setItem(
      'breachline.settings.v1',
      JSON.stringify({ graphics: g, settingsVersion: 2 }),
    );
  }, graphics);
  await page.goto('/?map=verdant-hollow&difficulty=medium&mode=sandbox&touch=0&seed=3');
  await expect(page.locator('#game canvas')).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => (window as any).__breachlineBossFx !== undefined), {
      timeout: 30_000,
    })
    .toBe(true);
  return errors;
}

const probe = (page: Page, key: string): Promise<number | boolean> =>
  page.evaluate((k) => (window as any).__breachlineBossFx[k](), key);

for (const graphics of ['high', 'low'] as const) {
  test(`boss entrance, stacked bars and death (${graphics})`, async ({ page }, info) => {
    test.setTimeout(180_000);
    const errors = await boot(page, graphics);
    await page.evaluate(() => {
      const p = (window as any).__breachlineTest.port;
      p.sandboxSpawn('titan', [], 0);
      p.sandboxSpawn('hive-queen', [], 0);
      p.sandboxSpawn('carrier', [], 0);
    });
    await expect.poll(() => probe(page, 'entrances'), { timeout: 30_000 }).toBe(1);
    await expect.poll(() => probe(page, 'bars'), { timeout: 30_000 }).toBe(3);
    expect(await probe(page, 'entrances')).toBe(1); // one siren for three bosses
    if (graphics === 'high' && info.project.name === 'desktop-chromium')
      await page.screenshot({ path: shotDir('docs/screens/p7-52-boss-e2e.png') });
    // more bosses than rows: 4 rows (and a "+N" pill)
    await page.evaluate(() => {
      const p = (window as any).__breachlineTest.port;
      p.sandboxSpawn('dreadnought', [], 0);
      p.sandboxSpawn('dreadnought', [], 0);
    });
    await expect.poll(() => probe(page, 'bars'), { timeout: 30_000 }).toBe(4);
    // kill every boss layer through the damage pipeline: deaths play, the last is the finale
    await page.evaluate(() => {
      const w = (window as any).__breachlineTest.world;
      const sym = Object.getOwnPropertySymbols(Object.getPrototypeOf(w)).find(
        (s) => s.description === 'breachline.world.internals',
      ) as symbol;
      const kill = (): void => {
        const u = w.units;
        for (let i = 0; i < u.count; i++) {
          if (!u.alive[i] || !w.content.units[u.type[i]].def.boss) continue;
          w[sym]().hit(
            i,
            {
              amount: 1,
              type: 'kinetic',
              bypassImmunity: [],
              vsBoss: 1,
              vsFlying: 1,
              ignoreFortified: true,
            },
            u.hp[i],
            -1,
          );
        }
      };
      (window as any).__p752kill = kill;
    });
    await expect
      .poll(
        async () => {
          await page.evaluate(() => (window as any).__p752kill());
          return page.evaluate(() => (window as any).__breachlineBossDeaths().finales as number);
        },
        { timeout: 60_000 },
      )
      .toBeGreaterThan(0);
    const d = await page.evaluate(() => (window as any).__breachlineBossDeaths());
    expect(d.deaths).toBeGreaterThan(5);
    await expect.poll(() => probe(page, 'bars'), { timeout: 30_000 }).toBe(0);
    expect(errors).toEqual([]);
  });
}
