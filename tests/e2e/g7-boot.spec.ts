import { expect, test, type Page } from '@playwright/test';
import { shotDir } from './shotDir';

/**
 * G7 F8: Boot loads no map background (only the small thumbnails), Map Select draws its cards
 * from the thumbnails and prefetches the picked map's background, and a match shows its
 * background (no veil left over) both through the menus and through a direct deep link.
 * Run with `PW_CHANNEL=chrome npx playwright test tests/e2e/g7-boot.spec.ts
 * --project=desktop-chromium --project=pixel-7-landscape`.
 */

const PLAY = { x: 800, y: 435 };
const START = { x: 1355, y: 834 };
const SANDBOX_MODE = { x: 505, y: 734 };
/** Second map card (cards: 460 wide, 40 gap, centred; thumbnail band at y 116-411). */
const CARD_1 = { x: 800, y: 260 };

async function press(page: Page, touch: boolean, x: number, y: number): Promise<void> {
  const box = await page.locator('#game canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  const px = box.x + (x * box.width) / 1600;
  const py = box.y + (y * box.height) / 900;
  if (touch) await page.touchscreen.tap(px, py);
  else await page.mouse.click(px, py);
}

async function scenes(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const g = (window as any).__breachline;
    return g ? g.scene.getScenes(true).map((s: { scene: { key: string } }) => s.scene.key) : [];
  });
}

async function waitScene(page: Page, key: string): Promise<void> {
  await expect.poll(() => scenes(page), { timeout: 30_000, intervals: [100] }).toContain(key);
}

/** Loaded texture keys with a prefix. */
async function textureKeys(page: Page, prefix: string): Promise<string[]> {
  return page.evaluate(
    (p) =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ((window as any).__breachline.textures.getTextureKeys() as string[])
        .filter((k) => k.startsWith(p))
        .sort(),
    prefix,
  );
}

/** The Game scene's background state: the bg image key drawn (if any) and whether a veil is up. */
async function bgState(page: Page): Promise<{ map: string; image: string | null; veil: boolean }> {
  return page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const g = (window as any).__breachline;
    const s = g.scene.getScene('Game');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const list = s.children.list as any[];
    const img = list.find((o) => o.type === 'Image' && /^bg-/.test(o.texture?.key ?? ''));
    return {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      map: (window as any).__breachlineTest?.world.content.map.backgroundKey ?? '',
      image: img ? (img.texture.key as string) : null,
      veil: list.some((o) => o.name === 'bg-veil'),
    };
  });
}

test('boot skips backgrounds; map select thumbs + prefetch; match shows its background', async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  const touch = info.project.use.hasTouch === true;
  const tag = info.project.name === 'pixel-7-landscape' ? 'pixel7' : 'desktop';

  await page.goto('/');
  await waitScene(page, 'Menu');
  expect(await textureKeys(page, 'bg-')).toEqual([]);
  expect((await textureKeys(page, 'thumb-bg-')).length).toBeGreaterThanOrEqual(7);

  await press(page, touch, PLAY.x, PLAY.y);
  await waitScene(page, 'MapSelect');
  await press(page, touch, CARD_1.x, CARD_1.y);
  const picked = await page.evaluate(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    () => (window as any).__breachline.scene.getScene('MapSelect').cfg.mapId as string,
  );
  // The picked map's background is prefetched, and it is the only one resident.
  await expect.poll(() => textureKeys(page, 'bg-'), { timeout: 15_000 }).toHaveLength(1);
  await page.waitForTimeout(300);
  await page.screenshot({ path: shotDir(`docs/screens/g7-boot-${tag}-mapselect.png`) });

  await press(page, touch, SANDBOX_MODE.x, SANDBOX_MODE.y);
  await press(page, touch, START.x, START.y);
  await waitScene(page, 'Game');
  await expect.poll(() => bgState(page), { timeout: 15_000 }).toMatchObject({ veil: false });
  const st = await bgState(page);
  expect(st.image).not.toBeNull();
  expect(st.image).toBe(st.map);
  expect(st.map).toContain(picked);
  await page.waitForTimeout(300);
  await page.screenshot({ path: shotDir(`docs/screens/g7-boot-${tag}-match.png`) });
  expect(errors).toEqual([]);
});

test('a deep link straight into a match loads its background behind the veil', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?map=cinder-rift&mode=sandbox');
  await waitScene(page, 'Game');
  await expect
    .poll(() => bgState(page), { timeout: 30_000 })
    .toEqual({ map: 'bg-cinder-rift', image: 'bg-cinder-rift', veil: false });
  expect(await textureKeys(page, 'bg-')).toEqual(['bg-cinder-rift']);
  expect(errors).toEqual([]);
});
