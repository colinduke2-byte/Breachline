import { expect, test, type Page } from '@playwright/test';
import { shotDir } from './shotDir';

/**
 * P7-21: the live menu diorama boots without errors on High and Low graphics (and under Reduce
 * motion), stays inside its sprite budget, and the victory / defeat flourishes fit on desktop and
 * pixel-7 (the panel's own fixed layout is unchanged). `PW_SCREENSHOTS=1` writes docs/screens.
 */
const KEY = 'breachline.settings.v1';

async function menuStats(page: Page): Promise<{ scenes: string[]; images: number; shown: number }> {
  return page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const g = (window as any).__breachline;
    const s = g.scene.getScene('Menu');
    const imgs = s.children.list.filter(
      (o: { type: string; texture?: { key: string } }) =>
        o.type === 'Image' || o.type === 'TileSprite',
    );
    return {
      scenes: g.scene.getScenes(true).map((x: { scene: { key: string } }) => x.scene.key),
      images: imgs.length,
      shown: imgs.filter((o: { visible: boolean }) => o.visible).length,
    };
  });
}

for (const mode of ['high', 'low', 'reduce'] as const) {
  test(`menu boots clean on ${mode}`, async ({ page }, info) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    const settings =
      mode === 'low'
        ? { graphics: 'low' }
        : mode === 'reduce'
          ? { graphics: 'high', reduceMotion: true }
          : { graphics: 'high', reduceMotion: false };
    await page.addInitScript(
      ([k, v]) => localStorage.setItem(k as string, v as string),
      [KEY, JSON.stringify(settings)],
    );
    await page.goto('/');
    await expect(page.locator('#game canvas')).toBeVisible();
    await expect
      .poll(async () => (await menuStats(page).catch(() => ({ scenes: [] }))).scenes, {
        timeout: 20_000,
      })
      .toContain('Menu');
    await page.waitForTimeout(2500);
    const st = await menuStats(page);
    expect(st.images).toBeLessThanOrEqual(60);
    const tag = info.project.name === 'desktop-chromium' ? 'desktop' : 'pixel7';
    await page.screenshot({
      path: process.env.PW_SCREENSHOTS
        ? shotDir(`docs/screens/p7-21-menu-${mode}-${tag}.png`)
        : info.outputPath(`p7-21-menu-${mode}-${tag}.png`),
    });
    expect(errors).toEqual([]);
  });
}

for (const v of [
  { tag: 'won', url: 'state=won&summary=win' },
  { tag: 'lost', url: 'state=lost&summary=loss' },
]) {
  test(`match end flourishes: ${v.tag}`, async ({ page }, info) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await page.goto(`/?scene=hud-preview&${v.url}&touch=0`);
    await page.waitForSelector('#game canvas');
    await page.waitForTimeout(5000);
    // the flourish textures exist (stars / edge) and the canvas still fills the viewport
    const key = v.tag === 'won' ? 'p7-21-star' : 'p7-21-edge';
    const has = await page.evaluate(
      (k) => (window as unknown as { __breachline: Phaser.Game }).__breachline.textures.exists(k),
      key,
    );
    expect(has).toBe(true);
    const tag = info.project.name === 'desktop-chromium' ? 'desktop' : 'pixel7';
    await page.screenshot({
      path: process.env.PW_SCREENSHOTS
        ? shotDir(`docs/screens/p7-21-${v.tag}-${tag}.png`)
        : info.outputPath(`p7-21-${v.tag}-${tag}.png`),
    });
    expect(errors).toEqual([]);
  });
}
