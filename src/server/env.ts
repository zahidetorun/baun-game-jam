import { z } from "zod";

/** Vercel bu değişkeni derlemede ve çalışırken kendisi tanımlar. */
export const onVercel = process.env.VERCEL === "1";

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  /** Vercel'de boş bırakılırsa projenin canlı adresi kullanılır. */
  APP_URL: z
    .url()
    .default(
      process.env.VERCEL_PROJECT_PRODUCTION_URL
        ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
        : "http://localhost:3000",
    ),
  SMTP_URL: z
    .string()
    .optional()
    .transform((v) => v || undefined),
  MAIL_FROM: z.string().default("BAÜN Game Jam <jam@example.test>"),
  /** Kayıt olabilen e-posta alan adları, virgülle ayrılır. */
  SIGNUP_DOMAINS: z
    .string()
    .default("ogr.balikesir.edu.tr,balikesir.edu.tr")
    .transform((v) =>
      v
        .split(",")
        .map((d) => d.trim().toLowerCase())
        .filter(Boolean),
    ),
  STORAGE_DIR: z.string().default("./storage"),
  USER_QUOTA_MB: z.coerce.number().positive().default(500),
  /** Vercel Blob'un ücretsiz alanı 1 GB'tır; aşılırsa depo 30 gün kapanır. */
  STORAGE_QUOTA_MB: z.coerce
    .number()
    .positive()
    .default(onVercel ? 800 : 20_000),
  /** Vercel Blob deposunun anahtarı. Tanımlıysa dosyalar STORAGE_DIR yerine orada durur. */
  BLOB_READ_WRITE_TOKEN: z
    .string()
    .optional()
    .transform((v) => v || undefined),
  /** Günlük zamanlanmış işin anahtarı; Vercel isteğe kendisi ekler. */
  CRON_SECRET: z
    .string()
    .optional()
    .transform((v) => v || undefined),
  /** Oyunların sunulduğu ayrı köken. Uygulamayla aynı alan adında olmamalıdır. */
  GAME_ORIGIN: z.url().default("http://127.0.0.1:3001"),
  GAME_PORT: z.coerce.number().int().default(3001),
  /** Oy verenlerin özetinde kullanılır; üretimde zorunludur. */
  APP_SECRET: z
    .string()
    .optional()
    .transform((v) => v || undefined)
    .pipe(z.string().min(32, "APP_SECRET en az 32 karakter olmalı.").optional()),
  /** clamd adresi, örn. localhost:3310. Tanımlıysa her yükleme taranır; tarayıcı yanıt vermezse dosya reddedilir. */
  CLAMAV_HOST: z
    .string()
    .optional()
    .transform((v) => v || undefined),
  GITHUB_TOKEN: z
    .string()
    .optional()
    .transform((v) => v || undefined),
  TRUST_PROXY: z
    .enum(["0", "1"])
    .default(onVercel ? "1" : "0")
    .transform((v) => v === "1"),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

let cached: z.infer<typeof schema> | undefined;

/** İlk kullanımda doğrulanır; böylece `next build` veritabanı bilgisi istemez. */
export function env() {
  return (cached ??= schema
    .refine(
      (v) => v.NODE_ENV !== "production" || v.APP_SECRET || v.APP_URL.startsWith("http://localhost"),
      "Üretimde APP_SECRET tanımlanmalı.",
    )
    .refine((v) => new URL(v.GAME_ORIGIN).host !== new URL(v.APP_URL).host, "GAME_ORIGIN, APP_URL ile aynı olamaz.")
    .parse(process.env));
}
/** Kişisel verinin geri döndürülemeyen özetlerinde kullanılan anahtar. */
export const appSecret = () => env().APP_SECRET ?? "yalnizca-gelistirme-ortami-icin-anahtar";
