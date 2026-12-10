import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.E2E_BASE_URL || "http://localhost:5173";
const apiURL = process.env.E2E_API_URL || "http://localhost:3000";
const startWeb = process.env.E2E_WEB_SERVER === "1";

export default defineConfig({
  testDir: "./specs",
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: [["list"], ["html", { open: "never", outputFolder: "../playwright-report" }]],
  timeout: 90_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    locale: "he-IL",
  },
  projects: [{ name: "chromium", use: { ...devices["Pixel 7"] } }],
  webServer: startWeb
    ? {
        command: "npm run dev:web",
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
        cwd: "..",
      }
    : undefined,
  metadata: { apiURL },
});
