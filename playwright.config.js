import { defineConfig } from "@playwright/test";

// scripts/e2e-local.sh starts the backend and the built frontend, so there is no webServer.
export default defineConfig({
  testDir: "./tests",
  timeout: 90_000,
  workers: 1,
  forbidOnly: !!process.env.CI,
  // tests/utils/ui-baseline.js default export: rewrites tests/ui-baseline.json in its update modes
  globalTeardown: "./tests/utils/ui-baseline.js",
  use: {
    baseURL: "http://localhost:5173",
    headless: true,
    deviceScaleFactor: 1,
    ignoreHTTPSErrors: true,
    video: "retain-on-failure",
    screenshot: "only-on-failure",
    permissions: ["clipboard-read", "clipboard-write"]
  },
  projects: [
    {
      name: "desktop-1080",
      use: { viewport: { width: 1920, height: 1080 } }
    },
    {
      name: "phone-390",
      use: {
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true
      }
    }
  ]
});
