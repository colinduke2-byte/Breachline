import { defineConfig, devices } from '@playwright/test';

/**
 * Frame-time measurements (P4-02). NOT part of `npm run check` or `npm run test:e2e`.
 *
 *   PW_CHANNEL=chrome PW_PORT=4391 npx playwright test -c tests/perf/playwright.perf.config.ts
 *
 * Env: `PERF_OUT=path.json` writes the results; `PERF_THROTTLE=1,4` picks the CPU throttle rates
 * (CDP `Emulation.setCPUThrottlingRate`); `PERF_ONLY=r80` runs one scenario; `PERF_TOP=20` prints
 * the hottest functions of each CPU profile.
 * Runs against the production build (`vite preview`), one worker, desktop Chrome only.
 */
const PORT = Number(process.env.PW_PORT ?? 4391);
const channel = process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {};

export default defineConfig({
  testDir: '.',
  testMatch: /.*\.perf\.ts$/,
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  timeout: 400_000,
  use: { baseURL: `http://localhost:${PORT}` },
  webServer: {
    command: `npm run build && npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: true,
    timeout: 180_000,
  },
  projects: [{ name: 'perf-chrome', use: { ...devices['Desktop Chrome'], ...channel } }],
});
