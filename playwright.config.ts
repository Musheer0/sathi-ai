import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4174',
    headless: true,
  },
  webServer: {
    command: 'pnpm dev:pages',
    url: 'http://127.0.0.1:4174/test-pages/simple.html',
    reuseExistingServer: true,
    timeout: 30_000,
  },
})
