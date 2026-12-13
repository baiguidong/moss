import { defineConfig, devices } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const output = fileURLToPath(new URL('../../../output/mobile-regression/', import.meta.url));
export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.mjs',
  outputDir: output + 'results',
  reporter: [['list'], ['html', { outputFolder: output + 'report', open: 'never' }]],
  workers: 1,
  timeout: 45_000,
  use: { locale: 'zh-CN', actionTimeout: 6500, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    { name: 'android-narrow', use: { ...devices['Pixel 7'], viewport: { width: 320, height: 640 }, deviceScaleFactor: 2 } },
    { name: 'iphone', use: { ...devices['iPhone 13'], colorScheme: 'dark' } },
    { name: 'android-landscape', use: { ...devices['Pixel 7 landscape'], viewport: { width: 800, height: 360 } } },
  ],
});
