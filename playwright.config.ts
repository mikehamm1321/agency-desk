import { defineConfig, devices } from "@playwright/test";

// Chromium is preinstalled in the build container; @playwright/test is pinned to the same version (1.63.0).
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 30_000,
  retries: 0,
  reporter: [["line"]],
  use: { baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3100", trace: "off" },
  // Runs against the production build that `scripts/check.mjs --full` has just made.
  webServer: process.env.E2E_BASE_URL ? undefined : {
    command: "pnpm -C apps/web start --port 3100",
    url: "http://localhost:3100",
    reuseExistingServer: false,
    timeout: 60_000,
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
});
