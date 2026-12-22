import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.spec.ts',
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:4203',
    channel: process.env['CI'] ? undefined : 'chrome',
    viewport: { width: 1280, height: 900 },
  },
  webServer: {
    command: 'npx vite build && npx vite preview --port 4203 --strictPort',
    url: 'http://localhost:4203',
    reuseExistingServer: false,
  },
});
