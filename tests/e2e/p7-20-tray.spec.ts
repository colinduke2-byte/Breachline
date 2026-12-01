import { expect, test, type Page } from '@playwright/test';
import { copyFileSync, mkdirSync } from 'node:fs';

/**
 * P7-20: the slim ability tray in a live Sandbox match. With more ability types than slots the
 * tray shows 5 slots + a pager; every slot is a full touch target, nothing overlaps Collect all,
 * Q fires the first slot, the pager (tap) turns the page, and placement is rejected between two
 * slots (the whole plate). Screenshots go to the test output dir (and /tmp/vis when it exists).
 *
 * Run: `PW_CHANNEL=chrome PW_PORT=5472 npx playwright test tests/e2e/p7-20-tray.spec.ts
 * --project=desktop-chromium --project=pixel-7-landscape --workers=1`.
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

interface Zone {
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

async function cornerZones(page: Page): Promise<Zone[]> {
  return page.evaluate(() => {
    const g = (window as any).__breachline;
    const out: { name: string; x: number; y: number; w: number; h: number }[] = [];
    const walk = (o: any, owner: string): void => {
      const name = o.name || owner;
      if (o.type === 'Zone' && o.input?.enabled) {
        const b = o.getBounds();
        if (b.x < 1280 && b.y > 560) out.push({ name, x: b.x, y: b.y, w: b.width, h: b.height });
      }
      if (Array.isArray(o.list)) for (const c of o.list) walk(c, name);
    };
    for (const o of g.scene.getScene('Game').children.list) walk(o, '');
    return out;
  });
}

test('slim ability tray: paging, hotkeys, no overlaps, placement rejected', async ({
  page,
}, info) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?map=verdant-hollow&difficulty=hard&mode=sandbox&seed=1');
  await expect
    .poll(() => page.evaluate(() => (window as any).__breachlineTest?.world !== undefined), {
      timeout: 60_000,
    })
    .toBe(true);
  await page.waitForTimeout(500);

  // ore for Collect all, then ability towers pushed up path A, then B, until >= 8 types
  const groups = await page.evaluate((types) => {
    const h = (window as any).__breachlineTest;
    const count = () => {
      h.port.update(0);
      return new Set(h.port.getViewModel().abilities.map((a: any) => a.abilityId)).size;
    };
    const placedTowers = () => h.world.towerList().length;
    const want = ['ore-extractor', ...types];
    let k = 0;
    for (let y = 120; y < 760 && k < want.length; y += 90) {
      for (let x = 160; x < 1200 && k < want.length; x += 90) {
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
    for (const path of [0, 1]) {
      for (const t of h.world.towerList()) {
        if (t.state.type === 'ore-extractor' || count() >= 8) continue;
        if (t.state.tiers.some((x: number) => x > 0)) continue;
        for (let i = 0; i < 5; i++) {
          h.port.upgrade(t.state.id, path);
          h.world.tick();
        }
      }
    }
    return { groups: count(), towers: placedTowers() };
  }, ABILITY_TOWERS);
  expect(groups.groups).toBeGreaterThanOrEqual(7);

  // a round for ore pickups; let cooldowns run so slots are ready
  await page.evaluate(() => {
    const h = (window as any).__breachlineTest;
    h.port.startOrFastForward();
    h.world.tick(); // the start command applies on the next tick
    for (let i = 0; i < 60 * 90 && h.world.state.phase === 'round'; i++) h.world.tick();
    h.port.selectTower(null);
  });
  await page.waitForTimeout(800);

  const zones = await cornerZones(page);
  const slots = zones.filter((z) => z.name.startsWith('ability-') && z.name !== 'ability-pager');
  const pager = zones.find((z) => z.name === 'ability-pager');
  expect(slots).toHaveLength(5);
  expect(pager).toBeDefined();
  expect(zones.some((z) => z.name === 'collect-all')).toBe(true);
  for (const z of zones) expect(Math.min(z.w, z.h)).toBeGreaterThanOrEqual(44);
  for (let i = 0; i < zones.length; i++)
    for (let j = i + 1; j < zones.length; j++) {
      const a = zones[i]!;
      const b = zones[j]!;
      const hit = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      expect(hit, `${a.name} overlaps ${b.name}`).toBe(false);
    }
  // the tray is compact: it ends well left of the play area's middle
  const right = Math.max(...[...slots, pager!].map((z) => z.x + z.w));
  expect(right).toBeLessThan(640);

  await page.screenshot({ path: info.outputPath(`p7-20-tray-${info.project.name}.png`) });
  const box = (await page.locator('#game canvas').boundingBox())!;
  const sx = box.width / 1600;
  const zoom = info.outputPath(`p7-20-tray-zoom-${info.project.name}.png`);
  await page.screenshot({
    path: zoom,
    clip: { x: box.x, y: box.y + 560 * sx, width: 640 * sx, height: 340 * sx },
  });
  try {
    mkdirSync('/tmp/vis', { recursive: true });
    copyFileSync(
      info.outputPath(`p7-20-tray-${info.project.name}.png`),
      `/tmp/vis/p7-20-tray-${info.project.name}.png`,
    );
    copyFileSync(zoom, `/tmp/vis/p7-20-tray-zoom-${info.project.name}.png`);
  } catch {
    // screenshots for humans only
  }

  // Q fires the first slot: its ability is used (cooldown starts) or aim mode opens
  const first = slots[0]!.name.slice('ability-'.length);
  const before = await page.evaluate((id) => {
    const v = (window as any).__breachlineTest.port.getViewModel();
    return v.abilities.filter((a: any) => a.abilityId === id && a.ready).length;
  }, first);
  expect(before).toBeGreaterThan(0);
  await page.keyboard.press('q');
  await page.evaluate(() => (window as any).__breachlineTest.world.tick());
  const after = await page.evaluate((id) => {
    const v = (window as any).__breachlineTest.port.getViewModel();
    return {
      ready: v.abilities.filter((a: any) => a.abilityId === id && a.ready).length,
      aiming: v.aiming?.abilityId ?? null,
    };
  }, first);
  expect(after.ready < before || after.aiming === first).toBe(true);
  await page.evaluate(() => (window as any).__breachlineTest.port.cancelPlacement());

  // tap the pager: the next page shows other ability types
  await page.mouse.click(
    box.x + (pager!.x + pager!.w / 2) * sx,
    box.y + (pager!.y + pager!.h / 2) * sx,
  );
  await page.waitForTimeout(400);
  const page2 = (await cornerZones(page)).filter(
    (z) => z.name.startsWith('ability-') && z.name !== 'ability-pager',
  );
  expect(page2.length).toBeGreaterThan(0);
  expect(page2.map((z) => z.name)).not.toEqual(slots.map((z) => z.name));

  // placement between slot 1 and 2 (the gap inside the plate) is rejected
  const gap = {
    x: (slots[0]!.x + slots[0]!.w + slots[1]!.x) / 2,
    y: slots[0]!.y + slots[0]!.h / 2,
  };
  const placed = await page.evaluate((p) => {
    const h = (window as any).__breachlineTest;
    h.port.beginPlacement('pulse-turret');
    h.port.setGhost(p.x, p.y);
    const ok = h.port.placementResult()?.ok === true;
    h.port.cancelPlacement();
    return ok;
  }, gap);
  expect(placed).toBe(false);
  expect(errors).toEqual([]);
});
