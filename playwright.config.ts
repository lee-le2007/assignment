import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;

// Runs against the static export in `out/` (build it first: `npm run e2e` does both).
export default defineConfig({
  testDir: "e2e",
  testMatch: "**/*.e2e.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `python3 -m http.server ${PORT} --bind 127.0.0.1 -d out`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: false,
  },
});
