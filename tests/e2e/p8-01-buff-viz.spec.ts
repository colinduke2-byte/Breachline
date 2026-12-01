/**
 * P8-01: map-side buff visuals. Place a Radar with Uplink (Signal Boost + Fire Control), hover a
 * Pulse ghost inside its aura (effective ring, "+N%" tag, stat icons, link line), hover a Radar
 * ghost next to a Pulse (support ghost: recipient glow + line), then select the Radar (its
 * recipients light up). Numbers come from the port's sim-backed queries (WAVE8 contract).
 */
import { expect, test, type Page } from '@playwright/test';
import { shotDir } from './shotDir';

/* eslint-disable @typescript-eslint/no-explicit-any */
async function boot(page: Page): Promise<void> {
  await page.goto('/?map=dustfall-mine&difficulty=medium&mode=sandbox&seed=1');
  await expect
    .poll(() => page.evaluate(() => (window as any).__breachlineTest?.world !== undefined), {
      timeout: 60_000,
    })
    .toBe(true);
  await page.waitForTimeout(500);
  // a valid spot near (cx, cy): the placement check is the sim's own
  await page.evaluate(() => {
    (window as any).__p801Find = (type: string, cx: number, cy: number, maxR = 200) => {
      const h = (window as any).__breachlineTest;
      h.port.beginPlacement(type);
      for (let r = 0; r < maxR; r += 6)
        for (let a = 0; a < 6.28; a += 0.4) {
          const x = Math.round(cx + r * Math.cos(a));
          const y = Math.round(cy + r * Math.sin(a));
          h.port.setGhost(x, y);
          if (h.port.placementResult().ok) {
            h.port.cancelPlacement();
            return [x, y];
          }
        }
      h.port.cancelPlacement();
      return null;
    };
  });
}

async function place(page: Page, type: string, cx: number, cy: number): Promise<number> {
  return page.evaluate(
    ({ type, cx, cy }) => {
      const h = (window as any).__breachlineTest;
      const p = (window as any).__p801Find(type, cx, cy);
      if (!p) throw new Error(`no spot for ${type}`);
      h.port.beginPlacement(type);
      h.port.setGhost(p[0], p[1]);
      h.port.confirmPlacement();
      h.world.tick();
      const list = h.world.towerList();
      return list[list.length - 1].state.id as number;
    },
    { type, cx, cy },
  );
}

async function viz(page: Page): Promise<any> {
  return page.evaluate(() => (window as any).__breachlineTest.buffViz());
}

test('P8-01: buffed ghost ring + icons, support ghost, selected Radar recipients', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await boot(page);
  const radar = await place(page, 'radar', 660, 770);
  // Uplink path (B): Signal Boost (x range) and Fire Control (x rate) auras
  await page.evaluate((id) => {
    const h = (window as any).__breachlineTest;
    for (let i = 0; i < 2; i++) {
      h.port.upgrade(id, 1);
      h.world.tick();
    }
  }, radar);
  const radarPos = await page.evaluate((id) => {
    const t = (window as any).__breachlineTest.world.getTower(id);
    return { x: t.state.x, y: t.state.y, range: t.loadout.range };
  }, radar);

  // 1) a Pulse ghost inside the aura
  const pulseBase = await page.evaluate(
    () => (window as any).__breachlineTest.world.content.towers.get('pulse-turret').def.base.range,
  );
  const spot = await page.evaluate(
    ({ x, y }) => (window as any).__p801Find('pulse-turret', x + 85, y + 60, 40),
    radarPos,
  );
  expect(spot).not.toBeNull();
  await page.evaluate((p) => {
    const h = (window as any).__breachlineTest;
    h.port.beginPlacement('pulse-turret');
    h.port.setGhost(p[0], p[1]);
  }, spot);
  await expect.poll(async () => (await viz(page)).icons).toBeGreaterThanOrEqual(2);
  const g = await viz(page);
  const preview = await page.evaluate(
    (p) => (window as any).__breachlineTest.port.previewPlacement('pulse-turret', p[0], p[1]),
    spot,
  );
  expect(g.ghostRing).toBeCloseTo(preview.effectiveRange, 3);
  expect(g.ghostRing).toBeGreaterThan(pulseBase);
  expect(g.ghostTag).toMatch(/^\+\d+%$/);
  expect(g.icons).toBe(Math.min(5, preview.buffs.length));
  expect(g.links).toBeGreaterThanOrEqual(1);
  await page.screenshot({ path: shotDir('docs/screens/p8-01-ghost-buffed.png') });

  // a Pulse ghost far from the Radar: base ring, no icons
  const far = await page.evaluate(() => (window as any).__p801Find('pulse-turret', 1180, 300));
  await page.evaluate((p) => {
    const h = (window as any).__breachlineTest;
    h.port.beginPlacement('pulse-turret');
    h.port.setGhost(p[0], p[1]);
  }, far);
  await expect.poll(async () => (await viz(page)).ghostRing).toBe(pulseBase);
  expect((await viz(page)).icons).toBe(0);
  expect((await viz(page)).ghostTag).toBe('');
  await page.evaluate(() => (window as any).__breachlineTest.port.cancelPlacement());

  // 2) place that Pulse, then a Radar ghost next to it: the Pulse lights up
  const pulse = await place(page, 'pulse-turret', spot[0], spot[1]);
  const spot2 = await page.evaluate(
    ({ x, y }) => (window as any).__p801Find('radar', x + 170, y - 10, 60),
    radarPos,
  );
  expect(spot2).not.toBeNull();
  await page.evaluate((p) => {
    const h = (window as any).__breachlineTest;
    h.port.beginPlacement('radar');
    h.port.setGhost(p[0], p[1]);
  }, spot2);
  const pv2 = await page.evaluate(
    (p) => (window as any).__breachlineTest.port.previewPlacement('radar', p[0], p[1]),
    spot2,
  );
  if (pv2.recipients.length > 0) {
    await expect
      .poll(async () => (await viz(page)).glows)
      .toBeGreaterThanOrEqual(pv2.recipients.length);
  } else {
    // G8 F6: a T0 Radar has no aura: the towers in its range get the neutral outline instead
    await expect.poll(async () => (await viz(page)).inRange).toBeGreaterThanOrEqual(1);
    expect((await viz(page)).glows).toBe(0);
  }
  await page.screenshot({ path: shotDir('docs/screens/p8-01-ghost-support.png') });
  await page.evaluate(() => (window as any).__breachlineTest.port.cancelPlacement());

  // 3) select the Radar: its recipients (the Pulse) glow, with link lines
  await page.evaluate((id) => (window as any).__breachlineTest.port.selectTower(id), radar);
  const rec = await page.evaluate(
    () => (window as any).__breachlineTest.port.getViewModel().selected.recipients,
  );
  expect(rec.map((r: any) => r.id)).toContain(pulse);
  await expect.poll(async () => (await viz(page)).glows).toBe(rec.length);
  expect((await viz(page)).links).toBe(rec.length);
  await page.screenshot({ path: shotDir('docs/screens/p8-01-selected-radar.png') });

  // 4) select the Pulse: its ring is the effective range
  await page.evaluate((id) => (window as any).__breachlineTest.port.selectTower(id), pulse);
  const stats = await page.evaluate(
    () => (window as any).__breachlineTest.port.getViewModel().selected.stats,
  );
  await expect.poll(async () => (await viz(page)).selectedRing).toBeCloseTo(stats.range[1], 3);
  expect(stats.range[1]).toBeGreaterThan(stats.range[0]);
  expect((await viz(page)).selectedTag).toMatch(/^\+\d+%$/);
  // G8 F1: the selected Pulse shows its buffs on the map too: icon row, link + source glow
  const selBuffs = await page.evaluate(
    () => (window as any).__breachlineTest.port.getViewModel().selected.buffs,
  );
  expect(selBuffs.some((c: any) => c.stat === 'rate' && c.sourceId === radar)).toBe(true);
  await expect.poll(async () => (await viz(page)).icons).toBe(Math.min(5, selBuffs.length));
  expect((await viz(page)).links).toBeGreaterThanOrEqual(1);
  expect((await viz(page)).glows).toBeGreaterThanOrEqual(1);
  await page.screenshot({ path: shotDir('docs/screens/p8-01-selected-pulse.png') });

  // G8 F6: a placed T0 Radar (no aura yet) outlines the towers in its range, neutral
  const radar0 = await place(page, 'radar', spot2[0], spot2[1]);
  await page.evaluate((id) => (window as any).__breachlineTest.port.selectTower(id), radar0);
  await expect.poll(async () => (await viz(page)).inRange).toBeGreaterThanOrEqual(1);
  expect(
    await page.evaluate(
      () => (window as any).__breachlineTest.port.getViewModel().selected.recipients.length,
    ),
  ).toBe(0);
});
