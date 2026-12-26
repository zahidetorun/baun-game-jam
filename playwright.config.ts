import { defineConfig, devices } from "@playwright/test";

const env = {
  DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://jam:jam@localhost:5432/jam_test",
  APP_URL: "http://localhost:3100",
  SEED_PASSWORD: "e2e-icin-uzun-parola",
  STORAGE_DIR: "./test-results-storage",
  GAME_ORIGIN: "http://127.0.0.1:3101",
  GAME_PORT: "3101",
};
const launchOptions = { executablePath: process.env.PLAYWRIGHT_CHROMIUM || undefined };

export default defineConfig({
  testDir: "tests/e2e",
  workers: 1,
  reporter: [["list"], ["html", { open: "never" }]],
  use: { baseURL: env.APP_URL, locale: "tr-TR", launchOptions },
  projects: [
    { name: "masaustu", use: { ...devices["Desktop Chrome"], launchOptions } },
    {
      name: "mobil",
      use: { ...devices["Pixel 7"], launchOptions },
      testMatch: /public|kayit|izolasyon|basvuru|topluluk|gezinti|yoklama/,
    },
  ],
  webServer: [
    { command: "npm run games", port: 3101, env, reuseExistingServer: false },
    {
      command:
        "npx tsx tests/e2e/reset.ts && npm run db:migrate && npm run db:seed && npm run build && npx next start -p 3100",
      url: env.APP_URL,
      env,
      timeout: 180_000,
      reuseExistingServer: false,
    },
  ],
});
