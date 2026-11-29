import { expect, test } from '@playwright/test';
import { shotDir } from './shotDir';

/**
 * G5-D2 D4: in the Sandbox shop (every hero offered, so several hero rows) no tower card's name
 * may overlap its price. Reads the real Phaser Text bounds (the engine's fonts) inside each shop
 * card container. `PW_SCREENSHOTS=1` writes docs/screens/g5-d4-shop-<project>.png.
 * Run: PW_CHANNEL=chrome PW_PORT=5482 npx playwright test tests/e2e/g5-d4-shop-fit.spec.ts
 * --project=desktop-chromium --project=pixel-7-landscape
 */

interface CardTexts {
  h: number;
  hero: boolean;
  texts: { text: string; top: number; bottom: number; left: number; right: number }[];
}

test('sandbox shop: names and prices never overlap', async ({ page }, info) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?map=dustfall-mine&difficulty=easy&mode=sandbox&touch=0');
  await expect
    .poll(
      () =>
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        page.evaluate(() => (window as any).__breachlineTest?.world !== undefined),
      { timeout: 60_000 },
    )
    .toBe(true);
  const heroes = await page.evaluate(
    () =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (window as any).__breachlineTest.port.getViewModel().shop.filter((s: any) => s.isHero).length,
  );
  test.skip(heroes < 2, 'fewer than two heroes: the shop grid is not squeezed');
  await page.waitForTimeout(800);

  // Shop cards: containers in the Game scene holding exactly one "$"-price or lock label and
  // a name Text above it (Hud.renderShop builds each card as one Container).
  const cards: CardTexts[] = await page.evaluate(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const g = (window as any).__breachline;
    const out: CardTexts[] = [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const walk = (o: any): void => {
      if (o.type === 'Container' && Array.isArray(o.list)) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const texts = o.list.filter((c: any) => c.type === 'Text' && c.visible !== false);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const zone = o.list.find((c: any) => c.type === 'Zone');
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const price = texts.filter((t: any) => /^\$|^Lvl |^Locked/.test(t.text));
        if (zone && price.length === 1 && texts.length >= 2 && zone.width < 200) {
          out.push({
            h: zone.height,
            hero: false,
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            texts: texts.map((t: any) => {
              const b = t.getBounds();
              return { text: t.text, top: b.top, bottom: b.bottom, left: b.left, right: b.right };
            }),
          });
        }
        for (const c of o.list) walk(c);
      }
    };
    for (const o of g.scene.getScene('Game').children.list) walk(o);
    return out;
  });
  expect(cards.length).toBeGreaterThanOrEqual(3);
  for (const c of cards) {
    const price = c.texts.find((t) => /^\$|^Lvl |^Locked/.test(t.text))!;
    const name = c.texts.find((t) => t !== price && t.top < price.top && t.text.length > 1);
    if (!name) continue;
    // Text boxes include the stroke and the font's ascent/descent, so box contact is the limit.
    expect(name.bottom, `${name.text.replace(/\n/g, ' ')} (card h ${c.h})`).toBeLessThanOrEqual(
      price.top + 0.5,
    );
  }
  if (process.env.PW_SCREENSHOTS) {
    const tag = info.project.name === 'desktop-chromium' ? 'desktop' : 'pixel7';
    await page.screenshot({ path: shotDir(`docs/screens/g5-d4-shop-${tag}.png`) });
  }
  expect(errors).toEqual([]);
});
