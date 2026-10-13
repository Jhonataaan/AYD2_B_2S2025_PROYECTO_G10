import { defineConfig, devices } from "@playwright/test";

/** Suite acotada del incremento; no reemplaza las pruebas de los otros módulos. */
export default defineConfig({
  testDir: "./tests",
  testMatch: [
    "notification-stream-unit.spec.ts",
    "notifications-realtime.spec.ts",
  ],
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
    env: { API_INTERNAL_URL: "http://127.0.0.1:3031" },
    command: "pnpm --dir ../frontend dev --hostname 127.0.0.1 --port 3018",
    url: "http://127.0.0.1:3018/login",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
