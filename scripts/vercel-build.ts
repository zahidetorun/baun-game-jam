import { spawnSync } from "node:child_process";

/**
 * Vercel'in derleme komutu. Depolar bağlıysa önce migrasyonları uygular, SEED_PASSWORD tanımlıysa boş veritabanına
 * örnek veriyi ekler. Veritabanı henüz bağlanmadıysa (ilk dağıtım) yalnızca derler.
 */
const run = (...args: string[]) => {
  const { status } = spawnSync(process.execPath, args, { stdio: "inherit" });
  if (status !== 0) process.exit(status ?? 1);
};
const tsx = "node_modules/tsx/dist/cli.mjs";
const { DATABASE_URL, BLOB_READ_WRITE_TOKEN, APP_SECRET, GAME_ORIGIN, SEED_PASSWORD } = process.env;
if (!DATABASE_URL) console.warn("UYARI: DATABASE_URL yok. Storage sekmesinden Neon'u bağlayıp yeniden dağıtın.");
else {
  const missing = Object.entries({ BLOB_READ_WRITE_TOKEN, APP_SECRET, GAME_ORIGIN }).filter(([, value]) => !value);
  if (missing.length) {
    console.error(`Eksik ortam değişkeni: ${missing.map(([name]) => name).join(", ")}. Bkz. docs/vercel.md`);
    process.exit(1);
  }
  // APP_URL yazılmazsa Vercel en kısa canlı adresi verir; bu, oyun adresi olabilir.
  if (!process.env.APP_URL && GAME_ORIGIN === `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`) {
    console.error("APP_URL ortam değişkenine sitenin adresini yazın. Bkz. docs/vercel.md");
    process.exit(1);
  }
  run(tsx, "scripts/migrate.ts");
  if (SEED_PASSWORD) run(tsx, "scripts/seed.ts");
}
run("node_modules/next/dist/bin/next", "build");
