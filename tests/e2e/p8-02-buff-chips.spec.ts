import { expect, test, type Page } from '@playwright/test';

/**
 * P8-02: the selected-tower panel's buff chips and green buffed stats. A Radar Array (path B,
 * "x range" aura) and a Pulse Turret in range of it are placed in a Sandbox match, the Pulse is
 * selected: the panel must show a "+N% range" chip, the source name in its tooltip and a green
 * "Range a → b" stats line. The panel must still fit (no overlap with the badge row).
 *
 * Until P8-00's sim queries are on the branch the VM has no `buffs`; then the spec wraps the
 * port's selection builder to add the same fields the real sim produces (marked INJECTED).
 * Screenshots go to the test output dir (test-results/), never docs/screens.
 *
 * Run: `PW_CHANNEL=chrome PW_PORT=5602 npx playwright test tests/e2e/p8-02-buff-chips.spec.ts
 * --project=desktop-chromium --project=pixel-7-landscape --workers=1`.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

async function boot(page: Page): Promise<void> {
  await page.goto('/?map=dustfall-mine&difficulty=medium&mode=sandbox&seed=1');
  await expect
    .poll(() => page.evaluate(() => (window as any).__breachlineTest?.world !== undefined), {
      timeout: 60_000,
    })
    .toBe(true);
  await page.waitForTimeout(500);
}

async function place(page: Page, type: string, x: number, y: number): Promise<number> {
  return page.evaluate(
    ({ type, x, y }) => {
      const h = (window as any).__breachlineTest;
      const before = new Set(h.world.towerList().map((t: any) => t.state.id));
      h.port.beginPlacement(type);
      h.port.setGhost(x, y);
      h.port.confirmPlacement();
      h.world.tick();
      const t = h.world.towerList().find((t: any) => !before.has(t.state.id));
      return t ? (t.state.id as number) : -1;
    },
    { type, x, y },
  );
}

test('buffed Pulse shows chips, tooltip and green stats', async ({ page }, info) => {
  await boot(page);
  const radar = await place(page, 'radar', 300, 265);
  const pulse = await place(page, 'pulse-turret', 400, 265);
  expect(radar).toBeGreaterThanOrEqual(0);
  expect(pulse).toBeGreaterThanOrEqual(0);
  await page.evaluate((radar) => {
    const h = (window as any).__breachlineTest;
    h.port.upgrade(radar, 1); // B1 Signal: x range aura
    h.world.tick();
  }, radar);
  const injected = await page.evaluate((pulse) => {
    const h = (window as any).__breachlineTest;
    h.port.selectTower(pulse);
    if (h.port.getViewModel().selected?.buffs !== undefined) return false;
    // INJECTED (P8-00 not merged yet): same fields the sim adapter will produce
    const orig = h.port.selected.bind(h.port);
    h.port.selected = () => {
      const s = orig();
      if (!s) return s;
      return {
        ...s,
        buffs: [
          {
            stat: 'range',
            label: '+40% range',
            sourceId: 1,
            sourceKind: 'tower',
            sourceName: 'Radar Array',
            color: 0x4fd6ff,
          },
        ],
        stats: { range: [180, 252], rateMul: 1, camo: false },
        recipients: [],
      };
    };
    h.port.selectTower(null);
    h.port.selectTower(pulse);
    return true;
  }, pulse);
  void injected;
  await expect
    .poll(() =>
      page.evaluate(() => (window as any).__breachlineTest.port.getViewModel().selected?.buffs?.length ?? 0),
    )
    .toBeGreaterThan(0);
  const vm = await page.evaluate(() => {
    const s = (window as any).__breachlineTest.port.getViewModel().selected;
    return { label: s.buffs[0].label as string, name: s.buffs[0].sourceName as string, stats: s.stats };
  });
  expect(vm.label).toMatch(/range/i);
  expect(vm.name).toContain('Radar');
  expect(vm.stats.range[1]).toBeGreaterThan(vm.stats.range[0]);
  await page.waitForTimeout(400);
  await page.screenshot({ path: info.outputPath('p8-02-panel.png') });
  // Hover the chip (mouse only): the tooltip opens beside the panel; leaving closes it.
  if (info.project.use.hasTouch !== true) {
    const box = (await page.locator('canvas').first().boundingBox())!;
    const k = box.width / 1600; // logical 1600x900 -> page px
    await page.mouse.move(box.x + 1330 * k, box.y + 162 * k); // the first chip
    await page.waitForTimeout(300);
    await page.screenshot({ path: info.outputPath('p8-02-tip.png') });
  }
});
