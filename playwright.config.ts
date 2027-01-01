import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: "http://localhost:3000",
    trace: "on-first-retry",
    headless: true,
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: "CI=true AYRA_E2E_ISOLATED_BUILD=1 AYRA_E2E_AUTH_MOCK=1 npm run build && CI=true AYRA_E2E_ISOLATED_BUILD=1 AYRA_E2E_AUTH_MOCK=1 npm run start",
    url: "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
    // includes the production build (slower on CI machines)
    timeout: 300 * 1000,
  },
});
