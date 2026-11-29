import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: './tests/browser',
  fullyParallel: true,
  // GitHub runners have two cores and render WebGL in software. Run one test at a time there with wider timeouts.
  workers: process.env.CI ? 1 : 2,
  timeout: process.env.CI ? 90_000 : 30_000,
  expect: { timeout: process.env.CI ? 15_000 : 5_000 },
  retries: process.env.CI ? 1 : 0,
  use: {
    channel: process.env.PLAYWRIGHT_CHANNEL,
    // GPU-less CI machines need Chromium's software WebGL, which is no longer enabled automatically.
    launchOptions: process.env.CI ? { args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] } : {},
    baseURL: process.env.TEST_BASE_URL || 'http://127.0.0.1:5179',
  },
  webServer: process.env.TEST_BASE_URL
    ? undefined
    : {
        command: 'node --experimental-strip-types tests/browser/serve.mjs',
        url: 'http://127.0.0.1:5179',
        reuseExistingServer: !process.env.CI,
      },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    {
      name: 'mobile',
      use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium' },
    },
  ],
});
