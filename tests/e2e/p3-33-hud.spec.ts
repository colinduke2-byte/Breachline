import { expect, test, type Page } from '@playwright/test';
import { shotDir } from './shotDir';

/**
 * P3-33: hero card, hero panel, Support Drops row and challenge banner on the HUD preview scene
 * (mock port with a fake hero, two fake drops and a fake challenge). Also boots the real Game
 * scene (standard content has no heroes/drops/challenges yet) to check nothing extra shows.
 * `PW_SCREENSHOTS=1` writes docs/screens/p3-33-<shot>-<project>.png. Run with
 * `PW_SCREENSHOTS=1 PW_CHANNEL=chrome npx playwright test tests/e2e/p3-33-hud.spec.ts
 * --project=desktop-chromium --project=pixel-7-landscape`.
 */
type Preview = {
  debugGrantCash(n: number): void;
  debugPlace(id: string, x: number, y: number): number;
  debugChallenge(on: boolean): void;
  debugBoss(on: boolean): void;
  selectTower(id: number | null): void;
  buyHeroXp(id: number): void;
  useSupportDrop(id: string): void;
  getViewModel(): { supportDrops?: { dropId: string; left: number }[]; selected: unknown };
};

function shotPath(tag: string, projectName: string, outputPath: (n: string) => string): string {
  const project = projectName === 'desktop-chromium' ? 'desktop' : 'pixel7';
  return process.env.PW_SCREENSHOTS
    ? shotDir(`docs/screens/p3-33-${tag}-${project}.png`)
    : outputPath(`p3-33-${tag}-${project}.png`);
}

async function open(page: Page, query: string): Promise<void> {
  await page.goto(`/?scene=hud-preview&${query}`);
  await page.waitForSelector('#game canvas');
  await page.waitForFunction(() => '__hudPreview' in window);
  await page.waitForTimeout(500);
}

test('hero card, panel, drops row, challenge banner', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const run = <T>(fn: (p: Preview) => T): Promise<T> =>
    page.evaluate(`(${fn.toString()})(window.__hudPreview)`) as Promise<T>;
  const shot = (tag: string) =>
    page.screenshot({ path: shotPath(tag, info.project.name, (n) => info.outputPath(n)) });

  await open(page, 'touch=0');
  await run((p) => p.debugChallenge(true));
  await page.waitForTimeout(400);
  await shot('shop-banner'); // hero card first, drops row, big banner

  await page.waitForTimeout(5200); // banner shrinks to a pill
  await shot('shop-pill');

  // use a point drop: aiming highlight
  await run((p) => p.useSupportDrop('fake-shield'));
  expect(
    await run((p) => p.getViewModel().supportDrops!.find((d) => d.dropId === 'fake-shield')!.left),
  ).toBe(1);

  // place the hero and open its panel
  const id = await run((p) => {
    p.debugGrantCash(5000);
    const i = p.debugPlace('fake-hero', 520, 420);
    p.selectTower(i);
    p.buyHeroXp(i);
    return i;
  });
  expect(id).toBeGreaterThan(0);
  await page.waitForTimeout(400);
  await shot('hero-panel');
  expect(errors).toEqual([]);
});

test('touch layout', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page, 'touch=1');
  await page.evaluate(`window.__hudPreview.debugChallenge(true)`);
  await page.waitForTimeout(400);
  await page.screenshot({
    path: shotPath('touch-banner', info.project.name, (n) => info.outputPath(n)),
  });
  expect(errors).toEqual([]);
});

test('real Game scene: no hero/drops/challenge UI without content', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?map=verdant-hollow&mode=sandbox');
  await page.waitForSelector('#game canvas');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: shotPath('game', info.project.name, (n) => info.outputPath(n)) });
  expect(errors).toEqual([]);
});
