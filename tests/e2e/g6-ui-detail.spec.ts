import { expect, test, type Page } from '@playwright/test';

/**
 * G6-fix-ui (G6 F1): the upgrade detail of the compact 3-path cards. In a Sandbox match a Rail
 * Sniper is upgraded to 5-2-0; tapping (touch) or clicking (mouse) each card BODY opens the
 * detail popover, which must hold the tier's authored description (read from the data), stay
 * inside 1600×900 and have a ≥ 44 px close button. MAXED / capped cards name the owned tier.
 * On desktop, hovering a card opens the detail and leaving it closes it. Hold-to-repeat on the
 * buy button still buys several tiers and never opens the detail.
 *
 * Run: `PW_CHANNEL=chrome PW_PORT=5466 npx playwright test tests/e2e/g6-ui-detail.spec.ts
 * --project=desktop-chromium --project=pixel-7-landscape`. Screenshots go to the test's output
 * dir (test-results/), never docs/screens.
 */

const TOWER = 'rail-sniper';
const SPOT = { x: 300, y: 265 };

/* eslint-disable @typescript-eslint/no-explicit-any */

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

async function boot(page: Page): Promise<void> {
  await page.goto('/?map=dustfall-mine&difficulty=medium&mode=sandbox&seed=1');
  await expect
    .poll(() => page.evaluate(() => (window as any).__breachlineTest?.world !== undefined), {
      timeout: 60_000,
    })
    .toBe(true);
  await page.waitForTimeout(500);
}

/** Places the tower, buys `tiers` (path by path, one tick between buys), selects it. */
async function placeAndBuild(page: Page, tiers: number[]): Promise<number> {
  await page.evaluate(
    ({ type, spot }) => {
      const h = (window as any).__breachlineTest;
      h.port.beginPlacement(type);
      h.port.setGhost(spot.x, spot.y);
      h.port.confirmPlacement();
    },
    { type: TOWER, spot: SPOT },
  );
  await expect
    .poll(() => page.evaluate(() => (window as any).__breachlineTest.world.towerList().length))
    .toBe(1);
  for (let p = 0; p < tiers.length; p++) {
    for (let i = 0; i < (tiers[p] ?? 0); i++) {
      await page.evaluate((path) => {
        const h = (window as any).__breachlineTest;
        h.port.upgrade(h.world.towerList()[0].state.id, path);
        h.world.tick();
      }, p);
    }
  }
  const id = await page.evaluate(() => {
    const h = (window as any).__breachlineTest;
    const id = h.world.towerList()[0].state.id;
    h.port.selectTower(id);
    return id as number;
  });
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as any).__breachlineTest.port
          .getViewModel()
          .selected?.paths.map((s: any) => s.owned),
      ),
    )
    .toEqual(tiers);
  await page.waitForTimeout(400);
  return id;
}

/** Game-space bounds of a named display object (the path card body zones, the popover). */
const boundsOf = (page: Page, name: string): Promise<Box | null> =>
  page.evaluate((name) => {
    const g = (window as any).__breachline;
    let found: any = null;
    const walk = (o: any): void => {
      if (found) return;
      if (o.name === name && o.active !== false) found = o;
      if (Array.isArray(o.list)) for (const c of o.list) walk(c);
    };
    for (const o of g.scene.getScene('Game').children.list) walk(o);
    if (!found) return null;
    const b = found.getBounds();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  }, name);

/** All Text strings inside the popover (null when it is closed). */
const detailTexts = (page: Page): Promise<string[] | null> =>
  page.evaluate(() => {
    const g = (window as any).__breachline;
    let box: any = null;
    const walk = (o: any): void => {
      if (box) return;
      if (o.name === 'upgrade-detail') box = o;
      if (Array.isArray(o.list)) for (const c of o.list) walk(c);
    };
    for (const o of g.scene.getScene('Game').children.list) walk(o);
    if (!box) return null;
    const out: string[] = [];
    const texts = (o: any): void => {
      if (o.type === 'Text') out.push(String(o.text).replace(/\n/g, ' '));
      if (Array.isArray(o.list)) for (const c of o.list) texts(c);
    };
    texts(box);
    return out;
  });

/** Game (1600×900) point → page point. */
async function toPage(page: Page, gx: number, gy: number): Promise<{ x: number; y: number }> {
  const r = (await page.locator('#game canvas').boundingBox())!;
  return { x: r.x + (gx / 1600) * r.width, y: r.y + (gy / 900) * r.height };
}

async function tapAt(page: Page, touch: boolean, gx: number, gy: number): Promise<void> {
  const p = await toPage(page, gx, gy);
  if (touch) await page.touchscreen.tap(p.x, p.y);
  else await page.mouse.click(p.x, p.y);
  await page.waitForTimeout(250);
}

/** Taps a card's body (left part, below the pips: never the buy button). */
async function tapCard(page: Page, touch: boolean, path: number): Promise<void> {
  const b = (await boundsOf(page, `path-card-${path}`))!;
  expect(b, `card ${path}`).not.toBeNull();
  await tapAt(page, touch, b.x + 60, b.y + b.h - 18);
}

const tierData = (page: Page, path: number, tier: number) =>
  page.evaluate(
    ({ type, path, tier }) => {
      const def = (window as any).__breachlineTest.world.content.towers.get(type).def;
      const t = def.paths[path].tiers[tier - 1];
      return { name: t.name as string, description: t.description as string };
    },
    { type: TOWER, path, tier },
  );

const norm = (s: string): string => s.replace(/\s+/g, ' ').trim();

test('5-2-0: every card opens a detail with its description; MAXED names the T5', async ({
  page,
}, info) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const touch = info.project.name.includes('pixel');
  await boot(page);
  await placeAndBuild(page, [5, 2, 0]);

  // MAXED card A shows the T5's name on the card itself
  const a5 = await tierData(page, 0, 5);
  const cardTexts = await page.evaluate(() => {
    const g = (window as any).__breachline;
    const out: string[] = [];
    const walk = (o: any): void => {
      if (o.type === 'Text') out.push(String(o.text).replace(/\n/g, ' '));
      if (Array.isArray(o.list)) for (const c of o.list) walk(c);
    };
    for (const o of g.scene.getScene('Game').children.list) walk(o);
    return out;
  });
  expect(cardTexts.map(norm)).toContain(norm(`T5 ${a5.name}`));
  // ...and the first words of its description
  const firstWord = a5.description.split(/\s+/)[0]!;
  expect(cardTexts.some((t) => t !== a5.description && t.startsWith(firstWord))).toBe(true);

  // A (MAXED): T5 name + description
  await tapCard(page, touch, 0);
  let texts = (await detailTexts(page))!;
  expect(texts, 'detail A open').not.toBeNull();
  expect(texts.map(norm)).toContain(norm(a5.description));
  expect(texts.map(norm)).toContain(norm(`T5 ${a5.name}`));
  await page.screenshot({ path: info.outputPath(`g6-detail-A-maxed-${info.project.name}.png`) });

  // the popover fits the screen and its close button is a full touch target
  const box = (await boundsOf(page, 'upgrade-detail'))!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.w).toBeLessThanOrEqual(1280); // left of the side panel
  expect(box.y + box.h).toBeLessThanOrEqual(900);
  const close = (await boundsOf(page, 'upgrade-detail-close'))!;
  expect(Math.min(close.w, close.h)).toBeGreaterThanOrEqual(44);

  // B (capped at T2): the locked T3 with its description and the crosspath reason
  await tapCard(page, touch, 1);
  const b3 = await tierData(page, 1, 3);
  texts = (await detailTexts(page))!;
  expect(texts.map(norm)).toContain(norm(b3.description));
  expect(texts.some((t) => t.startsWith('Capped at T2'))).toBe(true);
  expect(texts.some((t) => t.startsWith('Owned: T2'))).toBe(true);
  await page.screenshot({ path: info.outputPath(`g6-detail-B-capped-${info.project.name}.png`) });

  // C (closed): T1 description and "Path closed"
  await tapCard(page, touch, 2);
  const c1 = await tierData(page, 2, 1);
  texts = (await detailTexts(page))!;
  expect(texts.map(norm)).toContain(norm(c1.description));
  expect(texts.some((t) => t.startsWith('Path closed'))).toBe(true);
  await page.screenshot({ path: info.outputPath(`g6-detail-C-closed-${info.project.name}.png`) });

  // tapping the same card again closes it; the close button closes it too
  await tapCard(page, touch, 2);
  expect(await detailTexts(page)).toBeNull();
  await tapCard(page, touch, 1);
  expect(await detailTexts(page)).not.toBeNull();
  const cb = (await boundsOf(page, 'upgrade-detail-close'))!;
  await tapAt(page, touch, cb.x + cb.w / 2, cb.y + cb.h / 2);
  expect(await detailTexts(page)).toBeNull();
  // the tower stays selected (the close tap never reached the map)
  expect(
    await page.evaluate(
      () => (window as any).__breachlineTest.port.getViewModel().selected !== null,
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
});

test('0-0-0: T1 detail with stat deltas; hold-to-repeat still buys without opening it', async ({
  page,
}, info) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const touch = info.project.name.includes('pixel');
  await boot(page);
  await placeAndBuild(page, [0, 0, 0]);
  const a1 = await tierData(page, 0, 1);
  await tapCard(page, touch, 0);
  const texts = (await detailTexts(page))!;
  expect(texts.map(norm)).toContain(norm(a1.description));
  expect(texts.map(norm)).toContain(norm(`T1 ${a1.name}`));
  expect(texts.some((t) => t.startsWith('$'))).toBe(true);
  await page.screenshot({ path: info.outputPath(`g6-detail-A1-${info.project.name}.png`) });
  await tapCard(page, touch, 0); // close

  // hold the path-B buy button (right end of the card's top row)
  const b = (await boundsOf(page, 'path-card-1'))!;
  const p = await toPage(page, b.x + b.w - 60, b.y + 8 + 22);
  if (touch) {
    const cdp = await page.context().newCDPSession(page);
    const pt = [{ x: p.x, y: p.y, id: 1 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt });
    await page.waitForTimeout(2500);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await page.waitForTimeout(2500);
    await page.mouse.up();
  }
  await page.waitForTimeout(400);
  const owned = await page.evaluate(
    () => (window as any).__breachlineTest.port.getViewModel().selected.paths[1].owned as number,
  );
  expect(owned).toBeGreaterThanOrEqual(2);
  // touch: no detail at all; mouse: at most the hover peek (never pinned by the buy release)
  if (touch) expect(await detailTexts(page)).toBeNull();
  else {
    await page.mouse.move(10, 10);
    await page.waitForTimeout(300);
    expect(await detailTexts(page)).toBeNull();
  }
  expect(errors).toEqual([]);
});

test('desktop hover: entering a card peeks its detail, leaving closes it', async ({
  page,
}, info) => {
  test.skip(info.project.name.includes('pixel'), 'mouse only');
  test.setTimeout(120_000);
  await boot(page);
  await placeAndBuild(page, [2, 0, 0]);
  const b = (await boundsOf(page, 'path-card-2'))!;
  const p = await toPage(page, b.x + 60, b.y + b.h - 18);
  await page.mouse.move(p.x - 300, p.y);
  await page.mouse.move(p.x, p.y, { steps: 4 });
  await expect.poll(() => detailTexts(page)).not.toBeNull();
  const c1 = await tierData(page, 2, 1);
  expect((await detailTexts(page))!.map(norm)).toContain(norm(c1.description));
  await page.screenshot({ path: info.outputPath(`g6-detail-hover-${info.project.name}.png`) });
  await page.mouse.move(p.x - 400, p.y, { steps: 4 });
  await expect.poll(() => detailTexts(page)).toBeNull();
});
