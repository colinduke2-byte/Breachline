import { expect, test } from '@playwright/test';

test('boots the shell and renders a canvas', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.locator('#game canvas')).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { __breachline?: unknown }).__breachline !== undefined,
      ),
    )
    .toBe(true);
  expect(errors).toEqual([]);
});

test('portrait shows the rotate overlay', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('#rotate-overlay')).toBeVisible();
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.locator('#rotate-overlay')).toBeHidden();
});
