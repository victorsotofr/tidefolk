import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: './tests/browser',
  fullyParallel: true,
  workers: 2,
  use: {
    channel: process.env.PLAYWRIGHT_CHANNEL,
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
