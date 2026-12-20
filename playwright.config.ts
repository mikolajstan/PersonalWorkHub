import { defineConfig, devices } from "@playwright/test";

/**
 * The smoke tests (`npm run test:e2e`): they open the app in a real browser and click through
 * it, to catch a page that no longer opens or a button that stopped working. The unit tests in
 * server/ and shared/ check the rules; these check that the screens still work.
 *
 * They start their own server on port 4330 with an in-memory database (DATABASE_PATH=:memory:),
 * so they never touch your data, live or dev, and every run starts empty. The server serves the
 * built web app, which npm start builds first if the code changed.
 *
 * The first time, install the browser: `npx playwright install chromium`.
 */
const PORT = 4330;

export default defineConfig({
  testDir: "e2e",
  // One server and one database for all tests: run them one at a time, in order.
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    timezoneId: "Europe/Warsaw",
    locale: "en-GB",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    // A Chromium that's already installed, instead of Playwright's own (optional).
    launchOptions: { executablePath: process.env.E2E_CHROMIUM_PATH || undefined },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "npm start",
    url: `http://127.0.0.1:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { DATABASE_PATH: ":memory:", PORT: String(PORT), HOST: "127.0.0.1", LOG_DIR: "" },
  },
});
