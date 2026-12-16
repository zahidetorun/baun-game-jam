import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  APP_URL: z.url().default("http://localhost:3000"),
  SMTP_URL: z.string().optional().transform((v) => v || undefined),
  MAIL_FROM: z.string().default("BAÜN Game Jam <jam@example.test>"),
  STORAGE_DIR: z.string().default("./storage"),
  USER_QUOTA_MB: z.coerce.number().positive().default(500),
  STORAGE_QUOTA_MB: z.coerce.number().positive().default(20_000),
  /** clamd adresi, örn. localhost:3310. Tanımlıysa her yükleme taranır; tarayıcı yanıt vermezse dosya reddedilir. */
  CLAMAV_HOST: z.string().optional().transform((v) => v || undefined),
  GITHUB_TOKEN: z.string().optional().transform((v) => v || undefined),
  TRUST_PROXY: z.enum(["0", "1"]).default("0").transform((v) => v === "1"),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

let cached: z.infer<typeof schema> | undefined;

/** İlk kullanımda doğrulanır; böylece `next build` veritabanı bilgisi istemez. */
export function env() {
  return (cached ??= schema.parse(process.env));
}
