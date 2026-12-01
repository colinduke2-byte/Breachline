import { expect, test, type Page } from '@playwright/test';

/**
 * P8-02: the selected-tower panel's buff chips and green buffed stats. A Radar Array (path B,
 * "x range" aura) and a Pulse Turret in range of it are placed in a Sandbox match, the Pulse is
 * selected: the panel must show a "+N% range" chip, the source name in its tooltip and a green
 * "Range a → b" stats line. The panel must still fit (no overlap with the badge row).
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

interface HudHook {
  rects(): { key: string; x: number; y: number; w: number; h: number }[];
  labels(): string[];
  tip(): { key: string; lines: string[] } | null;
  highlight(): number | null;
  badgeY(): number;
  panel(): { x: number; y: number; w: number; bottom: number };
}

const hud = <T>(page: Page, fn: (h: HudHook) => T): Promise<T> =>
  page.evaluate(`(${fn.toString()})(window.__breachlineBuffHud)`) as Promise<T>;

/** Radar(s) with auras next to a Pulse; selects the Pulse. Returns the ids. */
async function setup(page: Page, many: boolean): Promise<{ radar: number; pulse: number }> {
  await boot(page);
  const radar = await place(page, 'radar', 300, 265);
  const pulse = await place(page, 'pulse-turret', 400, 265);
  expect(radar).toBeGreaterThanOrEqual(0);
  expect(pulse).toBeGreaterThanOrEqual(0);
  await page.evaluate(
    ({ radar, many }) => {
      const h = (window as any).__breachlineTest;
      h.port.upgrade(radar, 1); // B1 Signal: x range aura
      if (many) h.port.upgrade(radar, 1); // B2 Overclock Grid: + x rate aura
      h.world.tick();
    },
    { radar, many },
  );
  if (many) {
    const radar2 = await place(page, 'radar', 400, 330);
    await page.evaluate((r) => {
      const h = (window as any).__breachlineTest;
      h.port.upgrade(r, 0); // A1
      h.port.upgrade(r, 0); // A2 Target Painter: + damage aura
      h.world.tick();
    }, radar2);
  }
  await page.evaluate((pulse) => {
    const h = (window as any).__breachlineTest;
    for (let i = 0; i < 5; i++) h.world.tick();
    h.port.selectTower(pulse);
  }, pulse);
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as any).__breachlineTest.port.getViewModel().selected?.buffs?.length ?? 0,
      ),
    )
    .toBeGreaterThan(0);
  // The HUD renders the zone on its next soft refresh.
  await expect
    .poll(() => hud(page, (h) => h.rects().length), { timeout: 10_000 })
    .toBeGreaterThan(0);
  return { radar, pulse };
}

/** Logical game coords -> page px. */
async function toPage(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  const box = (await page.locator('canvas').first().boundingBox())!;
  const k = box.width / 1600;
  return { x: box.x + x * k, y: box.y + y * k };
}

async function checkFit(page: Page, minChips: number, expectMore: boolean): Promise<void> {
  const d = await hud(page, (h) => ({
    rects: h.rects(),
    labels: h.labels(),
    badgeY: h.badgeY(),
    panel: h.panel(),
  }));
  const chips = d.rects.filter((r) => r.key !== 'stats');
  expect(chips.length).toBeGreaterThanOrEqual(minChips);
  expect(d.labels.length).toBe(chips.length);
  expect(d.labels.some((l) => /range/i.test(l))).toBe(true);
  expect(d.labels.every((l) => l.length > 0)).toBe(true);
  expect(d.labels.includes('+' + d.labels.length) || !expectMore).toBe(true);
  if (expectMore) expect(d.labels[d.labels.length - 1]).toMatch(/^\+\d+$/);
  for (const r of d.rects) {
    // inside the panel
    expect(r.x).toBeGreaterThanOrEqual(d.panel.x);
    expect(r.x + r.w).toBeLessThanOrEqual(d.panel.x + d.panel.w + 0.5);
    expect(r.y + r.h).toBeLessThanOrEqual(d.panel.bottom + d.panel.y);
    // F2: touch targets
    expect(r.h).toBeGreaterThanOrEqual(44);
  }
  // chip zones do not reach into the badge row
  for (const r of chips) expect(r.y + r.h).toBeLessThanOrEqual(d.badgeY);
  // and do not overlap each other
  for (let i = 1; i < chips.length; i++) {
    expect(chips[i]!.x).toBeGreaterThanOrEqual(chips[i - 1]!.x + chips[i - 1]!.w);
  }
}

test('buffed Pulse: chips render, fit, open the tip and highlight the source', async ({
  page,
}, info) => {
  const { radar } = await setup(page, false);
  const vm = await page.evaluate(() => {
    const s = (window as any).__breachlineTest.port.getViewModel().selected;
    return {
      label: s.buffs[0].label as string,
      name: s.buffs[0].sourceName as string,
      stats: s.stats,
    };
  });
  expect(vm.label).toMatch(/range/i);
  expect(vm.name).toContain('Radar');
  expect(vm.stats.range[1]).toBeGreaterThan(vm.stats.range[0]);
  await checkFit(page, 1, false);
  const labels = await hud(page, (h) => h.labels());
  expect(labels[0]).toBe(vm.label.replace(/attack speed/i, 'speed'));
  await page.waitForTimeout(400);
  await page.screenshot({ path: info.outputPath('p8-02-panel.png') });

  const chip = (await hud(page, (h) => h.rects())).find((r) => r.key !== 'stats')!;
  const at = await toPage(page, chip.x + chip.w / 2, chip.y + chip.h / 2);
  if (info.project.use.hasTouch !== true) {
    await page.mouse.move(at.x, at.y);
  } else {
    await page.touchscreen.tap(at.x, at.y);
  }
  await expect.poll(() => hud(page, (h) => h.tip()?.key ?? null)).toBe(chip.key);
  const tip = (await hud(page, (h) => h.tip()))!;
  expect(tip.lines.join('|')).toContain('From Radar');
  expect(tip.lines.join('|')).toMatch(/range/i);
  // The map highlight fired for the Radar (P8-01 hook, same id).
  await expect.poll(() => hud(page, (h) => h.highlight())).toBe(radar);
  await page.waitForTimeout(300);
  await page.screenshot({ path: info.outputPath('p8-02-tip.png') });
});

test('buffed Pulse with several sources: +N chip, panel still fits', async ({ page }, info) => {
  await setup(page, true);
  const n = await page.evaluate(
    () => (window as any).__breachlineTest.port.getViewModel().selected.buffs.length as number,
  );
  expect(n).toBeGreaterThanOrEqual(3);
  await checkFit(page, 2, true);
  await page.waitForTimeout(400);
  await page.screenshot({ path: info.outputPath('p8-02-panel-many.png') });
  // The +N chip opens a tip listing the hidden chips.
  const more = (await hud(page, (h) => h.rects())).find((r) => r.key === 'more')!;
  const at = await toPage(page, more.x + more.w / 2, more.y + more.h / 2);
  if (info.project.use.hasTouch !== true) await page.mouse.move(at.x, at.y);
  else await page.touchscreen.tap(at.x, at.y);
  await expect.poll(() => hud(page, (h) => h.tip()?.key ?? null)).toBe('more');
  expect((await hud(page, (h) => h.tip()))!.lines.some((l) => /^From /.test(l))).toBe(true);
});
