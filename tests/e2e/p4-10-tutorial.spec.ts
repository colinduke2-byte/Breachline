import { expect, test, type Page } from '@playwright/test';
import { towerPanelRects } from '../../src/game/ui/hud/towerPanelLayout';
import { pathCardRects } from '../../src/game/ui/hud/upgradePanelGeometry';
import { rectCentre, settingsButtonRects } from '../../src/game/ui/settings/settingsConfig';
import { shotDir } from './shotDir';
import { tickFor } from './simDrive';

/**
 * P4-10: the tutorial appears on a fresh profile's first Easy Dustfall game, can be completed
 * through the real HUD, and can be skipped; it never reappears once done; Credits replays it.
 * `PW_SCREENSHOTS=1` writes docs/screens/p4-10-<shot>-<project>.png. Run with
 * `PW_CHANNEL=chrome PW_PORT=4290 npx playwright test tests/e2e/p4-10-tutorial.spec.ts
 * --project=desktop-chromium --project=pixel-7-landscape`.
 */

const QUIT = rectCentre(settingsButtonRects('pause').quit);
const PLAY = { x: 800, y: 435 };
const START = { x: 1355, y: 834 };
const DUSTFALL = { x: 280, y: 316 };
const EASY = { x: 300, y: 614 };
const LOADOUT_START = { x: 1260, y: 844 };
const CREDITS_BTN = { x: 800 + 134, y: 608 + 38 };
const REPLAY = { x: 800 - 170, y: 700 };
const SHOP_CARD_1 = { x: 1280 + 12 + 93 / 2, y: 301 }; // Pulse Turret (the hero row is above it)
const START_BTN = { x: 1440, y: 770 + 2 + 36 };
// G5 F1: derived from the HUD's own layout (a fresh profile's tower has the XP widget, 2 paths)
// Panel geometry (pinned to `TUTORIAL_UI.hud` by tests/ui/g5-fit.test.ts; @data/tutorial reads
// package.json, which Playwright's loader cannot import).
const H = { panelX: 1280, pad: 12, innerW: 296, midY: 108, midBottom: 762, cardGap: 8 };
const PANEL = towerPanelRects(
  { hasTargeting: true, canCollect: false, hasTargetModes: true, hasXp: true },
  { midY: H.midY, midBottom: H.midBottom, pad: H.pad, innerW: H.innerW, cardGap: H.cardGap },
);
const TARGET_BTN = { x: 1440, y: (PANEL.target?.y ?? 0) + 24 };
const CARD_1 = pathCardRects(
  2,
  H.panelX + H.pad,
  PANEL.cardsTop,
  PANEL.cardsBottom,
  H.innerW,
  H.cardGap,
)[0];
const UPGRADE_1 = { x: 1500, y: (CARD_1?.y ?? 0) + 8 + 20 }; // the cost button of the first upgrade card
const SPOT = { x: 300, y: 265 };

type Hook = {
  tutorial(): {
    active: boolean;
    step: string | null;
    buttons: { next: P; skip: P } | null;
  };
};
type P = { x: number; y: number };

async function press(page: Page, touch: boolean, x: number, y: number): Promise<void> {
  const box = await page.locator('#game canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  const p = { x: box.x + (x * box.width) / 1600, y: box.y + (y * box.height) / 900 };
  if (touch) await page.touchscreen.tap(p.x, p.y);
  else await page.mouse.click(p.x, p.y);
}

async function scenes(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const g = (window as any).__breachline;
    return g ? g.scene.getScenes(true).map((s: { scene: { key: string } }) => s.scene.key) : [];
  });
}

async function waitScene(page: Page, key: string): Promise<void> {
  await expect.poll(() => scenes(page), { timeout: 20_000, intervals: [100] }).toContain(key);
}

const tut = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __breachlineTest: Hook }).__breachlineTest.tutorial(),
  );

const state = (page: Page) =>
  page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const h = (window as any).__breachlineTest;
    const w = h.world;
    return {
      touch: h.touch as boolean,
      phase: w.state.phase as string,
      towers: w.towerList().length as number,
      speed: w.state.speed as number,
      confirm: h.confirmButton() as P | null,
      tower: (w.towerList()[0]?.state ?? null) as P | null,
    };
  });

const flag = (page: Page) => page.evaluate(() => localStorage.getItem('breachline.tutorial.v1'));

/** Menu -> Easy Dustfall -> Loadout -> Game. */
async function startEasyDustfall(page: Page, touch: boolean): Promise<void> {
  await waitScene(page, 'Menu');
  await page.waitForTimeout(300);
  await press(page, touch, PLAY.x, PLAY.y);
  await waitScene(page, 'MapSelect');
  await press(page, touch, DUSTFALL.x, DUSTFALL.y);
  await press(page, touch, EASY.x, EASY.y);
  await press(page, touch, START.x, START.y);
  await waitScene(page, 'Loadout');
  await press(page, touch, LOADOUT_START.x, LOADOUT_START.y);
  await waitScene(page, 'Game');
  await expect
    .poll(() => page.evaluate(() => '__breachlineTest' in window), { timeout: 20_000 })
    .toBe(true);
  await page.waitForTimeout(500);
}

function shooter(
  page: Page,
  info: { project: { name: string }; outputPath: (n: string) => string },
) {
  const tag = info.project.name === 'desktop-chromium' ? 'desktop' : 'pixel7';
  return (name: string) =>
    page.screenshot({
      path: process.env.PW_SCREENSHOTS
        ? shotDir(`docs/screens/p4-10-${name}-${tag}.png`)
        : info.outputPath(`p4-10-${name}-${tag}.png`),
    });
}

test('tutorial: fresh profile, complete all five steps, never again', async ({ page }, info) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const touch = info.project.use.hasTouch === true;
  const shot = shooter(page, info);

  await page.goto('/');
  await startEasyDustfall(page, touch);
  expect(await flag(page)).toBeNull();
  expect((await tut(page)).step).toBe('place');
  await shot('1-card');

  await press(page, touch, SHOP_CARD_1.x, SHOP_CARD_1.y);
  await page.waitForTimeout(300);
  await shot('2-ghost');
  if (touch) {
    await press(page, true, SPOT.x, SPOT.y + 70);
    await expect.poll(async () => (await state(page)).confirm).not.toBeNull();
    const c = (await state(page)).confirm!;
    await press(page, true, c.x, c.y);
  } else {
    await press(page, false, SPOT.x, SPOT.y);
  }
  await expect.poll(async () => (await tut(page)).step).toBe('start');
  await shot('3-start');

  await press(page, touch, START_BTN.x, START_BTN.y);
  await expect.poll(async () => (await tut(page)).step).toBe('upgrade');
  await shot('4-select');

  const t = (await state(page)).tower!;
  await press(page, touch, t.x, t.y);
  await page.waitForTimeout(300);
  await shot('5-upgrade');
  // Cash comes from pops: fast-forward is not needed, but wait until an upgrade is affordable.
  await expect
    .poll(
      async () => {
        await tickFor(page, 120); // 2 sim-seconds of pops per attempt, no wall-clock wait
        await press(page, touch, UPGRADE_1.x, UPGRADE_1.y);
        return (await tut(page)).step;
      },
      { timeout: 60_000, intervals: [200] },
    )
    .toBe('target');
  await shot('6-target');

  await press(page, touch, TARGET_BTN.x, TARGET_BTN.y);
  await expect.poll(async () => (await tut(page)).step).toBe('speed');
  await shot('7-speed');

  await press(page, touch, START_BTN.x, START_BTN.y); // round runs: this is the 1x -> 2x button
  await expect.poll(async () => (await state(page)).speed, { timeout: 10_000 }).toBeGreaterThan(1);
  await page.waitForTimeout(400);
  await shot('8-done');
  await expect.poll(async () => (await tut(page)).active, { timeout: 10_000 }).toBe(false);
  expect(JSON.parse((await flag(page)) ?? '{}')).toEqual({ done: true });

  // A second Easy Dustfall game: no tutorial.
  await page.reload();
  await startEasyDustfall(page, touch);
  expect((await tut(page)).active).toBe(false);
  expect(errors).toEqual([]);
});

test('tutorial: skip, then Credits replays it', async ({ page }, info) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const touch = info.project.use.hasTouch === true;
  const shot = shooter(page, info);

  await page.goto('/');
  await startEasyDustfall(page, touch);
  expect((await tut(page)).active).toBe(true);
  const b = (await tut(page)).buttons!;
  await press(page, touch, b.skip.x, b.skip.y);
  await expect.poll(async () => (await tut(page)).active).toBe(false);
  expect(JSON.parse((await flag(page)) ?? '{}')).toEqual({ done: true });
  expect((await state(page)).towers).toBe(0); // the tap on Skip placed nothing

  // Back to the menu, open Credits, replay.
  await page.keyboard.press('p');
  await page.waitForTimeout(300);
  await press(page, touch, QUIT.x, QUIT.y); // Quit to menu (P4-30: derived layout)
  await waitScene(page, 'Menu');
  await page.waitForTimeout(300);
  await press(page, touch, CREDITS_BTN.x, CREDITS_BTN.y);
  await page.waitForTimeout(400);
  await shot('9-credits');
  await press(page, touch, REPLAY.x, REPLAY.y);
  await page.waitForTimeout(300);
  await shot('10-credits-replay');
  expect(JSON.parse((await flag(page)) ?? '{}')).toEqual({ done: false });
  expect(errors).toEqual([]);
});
