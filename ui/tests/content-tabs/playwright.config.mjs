import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  outputDir: '../../../output/content-tabs',
  workers: 1,
  retries: 0,
  timeout: 60000,
  use: { channel: 'chrome', screenshot: 'on', trace: 'retain-on-failure' },
  projects: [
    { name: 'web', use: { viewport: { width: 1500, height: 860 } } },
    { name: 'mobile', use: { viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true } },
  ],
});
