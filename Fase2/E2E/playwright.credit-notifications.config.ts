import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  testMatch: "credit-notifications-live.spec.ts",
  timeout: 90_000,
  workers: 1,
  retries: 0,
  reporter: "list",
  use: { baseURL: "http://127.0.0.1:3018", trace: "retain-on-failure" },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        channel: process.env.PLAYWRIGHT_CHANNEL,
      },
    },
  ],
  webServer: {
    command: "pnpm --dir ../frontend dev --hostname 127.0.0.1 --port 3018",
    env: { API_INTERNAL_URL: "http://127.0.0.1:3017" },
    url: "http://127.0.0.1:3018/login",
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
