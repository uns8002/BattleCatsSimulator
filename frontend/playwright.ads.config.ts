import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/ads',
  timeout: 60000,
  expect: { timeout: 10000 },
  use: { channel: 'chrome' },
  webServer: {
    command: 'npm run preview -- --port 5190 --strictPort',
    url: 'http://127.0.0.1:5190',
    reuseExistingServer: false,
  },
});
