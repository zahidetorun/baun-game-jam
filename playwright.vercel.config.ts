import { defineConfig, devices } from "@playwright/test";

/**
 * Uygulamayı Vercel'deki düzenle dener: işçi ve oyun süreci yok, dosyalar Blob'da (tests/blob-taklidi.mjs),
 * oyunlar aynı sunucunun ikinci adresinden gelir. Derleme de Vercel'in çalıştırdığı komutla yapılır.
 */
const APP = "http://localhost:3200",
  env = {
    VERCEL: "1",
    CI: "1",
    DATABASE_URL: process.env.VERCEL_TEST_DATABASE_URL ?? "postgres://jam:jam@localhost:5432/jam_vercel_test",
    APP_URL: APP,
    GAME_ORIGIN: "http://oyun.localhost:3200",
    APP_SECRET: "yalnizca-test-icin-otuz-iki-karakterden-uzun",
    CRON_SECRET: "yalnizca-test-icin",
    SEED_PASSWORD: "e2e-icin-uzun-parola",
    BLOB_READ_WRITE_TOKEN: "vercel_blob_rw_testdeposu_gizli",
    BLOB_TAKLIT_DIR: "./test-results-blob",
    STORAGE_DIR: "/yazilamaz",
    NODE_OPTIONS: "--import ./tests/blob-taklidi.mjs",
  };
const launchOptions = { executablePath: process.env.PLAYWRIGHT_CHROMIUM || undefined };

export default defineConfig({
  testDir: "tests/vercel",
  workers: 1,
  reporter: [["list"]],
  use: { ...devices["Desktop Chrome"], baseURL: APP, locale: "tr-TR", launchOptions },
  webServer: {
    command: "npx tsx tests/e2e/reset.ts && npm run vercel-build && npx next start -p 3200",
    url: APP,
    env,
    timeout: 240_000,
    reuseExistingServer: !process.env.CI,
  },
});
