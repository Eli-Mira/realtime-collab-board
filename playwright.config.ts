import { defineConfig, devices } from '@playwright/test'

const WEB_URL = 'http://localhost:3000'
const API_URL = 'http://localhost:4000'

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: WEB_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'npm run dev -w @collab/api',
      url: `${API_URL}/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: {
        PORT: '4000',
        HOST: '127.0.0.1',
        REPO: 'memory',
        CORS_ORIGIN: WEB_URL,
        LOG_LEVEL: 'warn',
      },
    },
    {
      command: 'npm run dev -w @collab/web',
      url: WEB_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
  ],
})
