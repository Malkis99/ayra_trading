import { defineConfig, devices } from "@playwright/test";

// Real magic-link (PKCE) flow against a local fake Supabase server and a production build.
export default defineConfig({
  testDir: "./e2e-supabase",
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  // Diagnostics only (no retries, no longer timeouts): a failed test keeps its trace and a screenshot so the cause can be
  // read from the CI artifact. Its own folder, so the mock-auth run in the same job never overwrites it.
  outputDir: "test-results/supabase",
  use: {
    baseURL: "http://localhost:3001",
    headless: true,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "node e2e/fake-supabase/run-app.mjs",
    url: "http://localhost:3001/login",
    reuseExistingServer: !process.env.CI,
    timeout: 300 * 1000,
  },
});
