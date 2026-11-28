import { defineConfig, devices } from '@playwright/test';

/**
 * Smoke tests only (`npm run test:e2e`). NOT part of `npm run check`.
 * Browsers must be installed first: `npx playwright install --with-deps`.
 */
const PORT = Number(process.env.PW_PORT ?? 4173);
/** Optional: `PW_CHANNEL=chrome` runs the Chromium projects on an installed Google Chrome. */
const channel = process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {};

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `npm run build && npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'], ...channel } },
    { name: 'desktop-firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'desktop-webkit', use: { ...devices['Desktop Safari'] } },
    { name: 'iphone-13-landscape', use: { ...devices['iPhone 13 landscape'] } },
    { name: 'pixel-7-landscape', use: { ...devices['Pixel 7 landscape'], ...channel } },
  ],
});
