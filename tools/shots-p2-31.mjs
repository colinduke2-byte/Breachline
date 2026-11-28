/* global process */
/* eslint-disable no-console */
// Screenshots for P2-31: `PW_CHANNEL=chrome node tools/shots-p2-31.mjs [baseUrl]` (dev server running).
import { chromium } from '@playwright/test';

const base = process.argv[2] ?? 'http://localhost:5199';
const browser = await chromium.launch(
  process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {},
);
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const out = (n) => `docs/screens/p2-31-${n}.png`;

async function open(query = '') {
  await page.goto(`${base}/?scene=view-preview&fx=1${query}`);
  await page.waitForFunction(() => window.__fxPreview, null, { timeout: 15000 });
}
// Wait until the FX kind index `k` is live, freeze the FX clock and the sim, shoot, release.
async function shoot(name, k, settleMs = 0) {
  await page.waitForFunction((kk) => window.__fxPreview.fx.activeByKind()[kk] > 0, k, {
    timeout: 20000,
  });
  if (settleMs) await page.waitForTimeout(settleMs);
  await page.evaluate(() => window.__fxPreview.hold(true));
  await page.waitForTimeout(150);
  await page.screenshot({ path: out(name) });
  await page.evaluate(() => window.__fxPreview.hold(false));
}

await open();
await page.waitForTimeout(3000);
await shoot('chain', 1);
await shoot('beam', 2);
await shoot('burst', 3);
await shoot('ramp', 4, 1500);
await page.evaluate(() => window.__fxPreview.cast('orbital', 700, 150));
await shoot('orbital', 5);
await page.evaluate(() => window.__fxPreview.cast('maelstrom'));
await shoot('maelstrom', 6);
await page.waitForTimeout(700);
await page.evaluate(() => window.__fxPreview.cast('tempest'));
await page.waitForTimeout(40);
await page.evaluate(() => window.__fxPreview.hold(true));
await page.waitForTimeout(150);
await page.screenshot({ path: out('tempest-flash') });
await page.evaluate(() => window.__fxPreview.hold(false));
await page.waitForTimeout(1200);
await page.evaluate(() => window.__fxPreview.cast('absolute-zero'));
await page.waitForTimeout(350);
await page.evaluate(() => window.__fxPreview.hold(true));
await page.waitForTimeout(150);
await page.screenshot({ path: out('absolute-zero') });
await page.evaluate(() => window.__fxPreview.hold(false));
await page.waitForTimeout(1500);
await page.screenshot({ path: out('statuses') });
await open('&low=1');
await page.waitForTimeout(3000);
await page.evaluate(() => window.__fxPreview.cast('tempest'));
await page.waitForTimeout(40);
await shoot('low-chain', 1);
console.log(errors.length ? errors.join('\n') : 'no errors');
await browser.close();
