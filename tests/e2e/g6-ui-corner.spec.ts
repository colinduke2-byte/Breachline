import { expect, test } from '@playwright/test';
import { tickUntil } from './simDrive';

/**
 * G6-fix-ui (Colin's Verdant Hard r72 screenshot): in a live Sandbox match with a full abilities
 * bar (6 buttons) and "Collect all" showing, the bottom-left HUD widgets never overlap, and the
 * Collect all label has no heavy stroke. Support Drops are not available in Sandbox; their row
 * comes from the same `cornerLayout` and is covered by tests/ui/g6-ui-corner.test.ts.
 * Screenshots go to the test output dir.
 *
 * Run: `PW_CHANNEL=chrome PW_PORT=5467 npx playwright test tests/e2e/g6-ui-corner.spec.ts
 * --project=desktop-chromium --project=pixel-7-landscape`.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

const ABILITY_TOWERS = [
  'rail-sniper',
  'pulse-turret',
  'arc-coil',
  'missile-battery',
  'scatter-node',
  'laser-lance',
  'drone-bay',
  'cryo-emitter',
  'inferno',
  'gravity-well',
];

test('6 abilities + Collect all: the bottom-left corner never overlaps', async ({ page }, info) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?map=verdant-hollow&difficulty=hard&mode=sandbox&seed=1');
  await expect
    .poll(() => page.evaluate(() => (window as any).__breachlineTest?.world !== undefined), {
      timeout: 60_000,
    })
    .toBe(true);
  await page.waitForTimeout(500);

  // towers on a grid; an Ore Extractor for pickups; T5 builds until the bar holds 6 abilities
  await page.evaluate((types) => {
    const h = (window as any).__breachlineTest;
    const want = ['ore-extractor', ...types];
    let k = 0;
    for (let y = 120; y < 820 && k < want.length; y += 90) {
      for (let x = 120; x < 1200 && k < want.length; x += 90) {
        h.port.beginPlacement(want[k]);
        h.port.setGhost(x, y);
        const r = h.port.placementResult();
        if (r && r.ok) {
          h.port.confirmPlacement();
          h.world.tick();
          k++;
        } else h.port.cancelPlacement();
      }
    }
  }, ABILITY_TOWERS);
  for (const build of [
    [0, 0, 0, 0, 0, 1, 1],
    [2, 2, 2, 2, 2],
  ]) {
    await page.evaluate((build) => {
      const h = (window as any).__breachlineTest;
      const groups = () =>
        new Set(h.port.getViewModel().abilities.map((a: any) => a.abilityId)).size;
      for (const t of h.world.towerList()) {
        if (t.state.type === 'ore-extractor' || groups() >= 6) continue;
        if (t.state.tiers.some((x: number) => x > 0) && build[0] === 2) continue;
        for (const p of build) {
          h.port.upgrade(t.state.id, p);
          h.world.tick();
        }
      }
    }, build);
  }
  await page.evaluate(() => (window as any).__breachlineTest.port.startOrFastForward());
  await tickUntil(page, { round: 1, phase: 'build' });
  await page.evaluate(() => (window as any).__breachlineTest.port.selectTower(null));
  await page.waitForTimeout(800);
  const vm = await page.evaluate(() => {
    const v = (window as any).__breachlineTest.port.getViewModel();
    return {
      groups: new Set(v.abilities.map((a: any) => a.abilityId)).size,
      collect: v.collectAllTotal ?? 0,
    };
  });
  expect(vm.collect).toBeGreaterThan(0);
  expect(vm.groups).toBeGreaterThanOrEqual(6);

  // interactive zones of the corner widgets, in game space (bar buttons, Collect all, drops)
  const zones = await page.evaluate(() => {
    const g = (window as any).__breachline;
    const out: { name: string; x: number; y: number; w: number; h: number; stroke?: number }[] =
      [];
    const walk = (o: any, owner: string): void => {
      const name = o.name || owner;
      if (o.type === 'Zone' && o.input?.enabled) {
        const b = o.getBounds();
        if (b.x < 1280 && b.y > 560) out.push({ name, x: b.x, y: b.y, w: b.width, h: b.height });
      }
      if (o.name === 'collect-all') {
        const t = o.list.find((c: any) => c.type === 'Text');
        out.push({ name: 'collect-label', x: 0, y: 0, w: 0, h: 0, stroke: t?.style.strokeThickness });
      }
      if (Array.isArray(o.list)) for (const c of o.list) walk(c, name);
    };
    for (const o of g.scene.getScene('Game').children.list) walk(o, '');
    return out;
  });
  const label = zones.find((z) => z.name === 'collect-label');
  expect(label?.stroke).toBe(0);
  const boxes = zones.filter((z) => z.name !== 'collect-label');
  expect(boxes.length).toBeGreaterThanOrEqual(7); // 6 bar buttons + Collect all
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i]!;
      const b = boxes[j]!;
      const hit = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      expect(hit, `${JSON.stringify(a)} overlaps ${JSON.stringify(b)}`).toBe(false);
    }
  }
  await page.screenshot({ path: info.outputPath(`g6-corner-${info.project.name}.png`) });
  const r = (await page.locator('#game canvas').boundingBox())!;
  const sx = r.width / 1600;
  await page.screenshot({
    path: info.outputPath(`g6-corner-zoom-${info.project.name}.png`),
    clip: { x: r.x, y: r.y + 560 * sx, width: 560 * sx, height: 340 * sx },
  });
  expect(errors).toEqual([]);
});
