import { defineConfig, devices } from "@playwright/test";
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });

/**
 * Walkthrough tests: a person's path through the app, using only visible buttons and links,
 * at desktop size and at phone size (360 px). See tests/walkthrough/README.md.
 *
 * Data lives in a throwaway local PostgreSQL database (TEST_DATABASE_URL). Sign-in uses the real
 * Supabase Auth with throwaway accounts that the setup creates and the teardown deletes.
 * The app is started here from the production build ("npm run build" first), with email switched off.
 *
 *   npm run build && npm run test:walk
 */
const PORT = Number(process.env.WALK_PORT ?? 3200);
const testDb = process.env.TEST_DATABASE_URL ?? "";

export default defineConfig({
  testDir: "./tests/walkthrough",
  fullyParallel: false,
  workers: 1,
  // One retry: a test that passes on the second try is reported as "flaky" (see BUG-4 in the sweep notes), not hidden
  retries: 1,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [["list"], ["json", { outputFile: "test-results/walkthrough.json" }]],
  globalSetup: "./tests/walkthrough/global-setup.ts",
  globalTeardown: "./tests/walkthrough/global-teardown.ts",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    // Several browser windows are open in one test. Without these, a window covered by a newer one stops
    // drawing, and Playwright waits forever for its buttons to be "stable".
    launchOptions: { args: ["--disable-features=CalculateNativeWinOcclusion", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", "--disable-background-timer-throttling"] },
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    // NFR13: every walkthrough also runs at 360 px width
    { name: "phone", use: { ...devices["Desktop Chrome"], viewport: { width: 360, height: 740 } } },
  ],
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/api/v1/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    // The app uses the throwaway database and sends no email. Explicit values win over .env.local.
    env: { DATABASE_URL: testDb, DIRECT_URL: testDb, BREVO_API_KEY: "", NEXT_PUBLIC_APP_URL: `http://localhost:${PORT}` },
  },
});
