/* global process */
/* eslint-disable no-console */
// Screenshots for P2-22: `PW_CHANNEL=chrome node tools/shots-p2-22.mjs [baseUrl]` (dev server running).
import { chromium } from '@playwright/test';

const base = process.argv[2] ?? 'http://localhost:5199';
const browser = await chromium.launch(
  process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {},
);
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto(`${base}/?scene=view-preview&warm=14`);
await page.waitForTimeout(2500);
await page.screenshot({ path: 'docs/screens/p2-22-overview.png' });
await page.goto(`${base}/?scene=view-preview&warm=14&run=1`);
await page.waitForTimeout(2000);
await page.screenshot({ path: 'docs/screens/p2-22-running.png' });
console.log(errors.length ? errors.join('\n') : 'no errors');
await browser.close();
