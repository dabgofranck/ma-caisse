import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4173/',
    ...devices['Pixel 5'],
    viewport: { width: 360, height: 780 },
    locale: 'fr-FR',
    timezoneId: 'Africa/Abidjan',
    serviceWorkers: 'allow',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'android-360', use: { browserName: 'chromium' } }],
  webServer: {
    command: 'npm run preview',
    url: 'http://localhost:4173/',
    reuseExistingServer: false,
  },
});
