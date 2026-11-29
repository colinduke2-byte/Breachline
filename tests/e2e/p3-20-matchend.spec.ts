import { expect, test } from '@playwright/test';
import { shotDir } from './shotDir';

/**
 * P3-20: match-end rewards screen (won / lost / sandbox) on the HUD preview scene, which feeds the
 * real `MatchEndSummary` fixtures. Asserts no page errors; `PW_SCREENSHOTS=1` writes
 * docs/screens/p3-20-<variant>-<project>.png. Run with
 * `PW_SCREENSHOTS=1 PW_CHANNEL=chrome npx playwright test tests/e2e/p3-20-matchend.spec.ts
 * --project=desktop-chromium --project=pixel-7-landscape`.
 */
const VARIANTS = [
  { tag: 'won', url: 'state=won&summary=win' },
  { tag: 'lost', url: 'state=lost&summary=loss' },
  { tag: 'sandbox', url: 'state=won&summary=sandbox' },
];

for (const v of VARIANTS) {
  test(`match end: ${v.tag}`, async ({ page }, info) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`/?scene=hud-preview&${v.url}&touch=0`);
    await page.waitForSelector('#game canvas');
    await page.waitForTimeout(4000); // XP bar animation
    const project = info.project.name === 'desktop-chromium' ? 'desktop' : 'pixel7';
    const path = process.env.PW_SCREENSHOTS
      ? shotDir(`docs/screens/p3-20-${v.tag}-${project}.png`)
      : info.outputPath(`p3-20-${v.tag}-${project}.png`);
    await page.screenshot({ path });
    expect(errors).toEqual([]);
  });
}
