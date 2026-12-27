import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseEnv } from "node:util";

/**
 * Vercel'e aktarılacak ortam değişkenlerini .env.vercel dosyasına yazar: anahtarları üretir, örnek hesap parolasını
 * ve e-posta ayarını yerel .env dosyasından alır. Dosya depoya gönderilmez (.gitignore).
 * Kullanım: npm run vercel:ayar -- oyun-adresi
 */
const FILE = ".env.vercel";
const name = (process.argv[2] ?? "baun-game-jam-oyun").replace(/^https:\/\//, "").replace(/\.vercel\.app\/?$/, "");
if (!/^[a-z0-9-]{3,60}$/.test(name)) throw new Error("Oyun adresi yalnızca küçük harf, rakam ve tire içerebilir.");
if (existsSync(FILE))
  throw new Error(`${FILE} zaten var. Anahtarlar değişmesin diye üzerine yazılmadı; yenisi için önce dosyayı silin.`);
const local = existsSync(".env") ? parseEnv(readFileSync(".env", "utf8")) : {};
const secret = () => randomBytes(32).toString("hex");
const seed = (local.SEED_PASSWORD ?? "").length >= 10 ? local.SEED_PASSWORD! : randomBytes(9).toString("base64url");
const values: Record<string, string> = {
  GAME_ORIGIN: `https://${name}.vercel.app`,
  APP_SECRET: secret(),
  CRON_SECRET: secret(),
  SEED_PASSWORD: seed,
  ...(local.SMTP_URL && { SMTP_URL: local.SMTP_URL, MAIL_FROM: local.MAIL_FROM ?? "" }),
};
writeFileSync(
  FILE,
  Object.entries(values)
    .map(([key, value]) => `${key}=${value.includes('"') ? `'${value}'` : `"${value}"`}\n`)
    .join(""),
  { mode: 0o600 },
);
console.log(`${FILE} hazır: ${Object.keys(values).join(", ")}`);
if (!local.SMTP_URL)
  console.log(
    "SMTP_URL yok: site e-posta gönderemez, yeni kayıt açılamaz. Önce npm run eposta:kur çalıştırabilirsiniz.",
  );
