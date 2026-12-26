import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { and, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { hashPassword, hashToken, newToken } from "@/server/auth/crypto";
import { hitRateLimit } from "@/server/auth/rate-limit";
import { db, type Executor } from "@/server/db";
import { signups, users } from "@/server/db/schema";
import { appSecret, env } from "@/server/env";
import { AppError } from "@/server/errors";
import { audit } from "./audit";
import { emailField, mismatch, newPasswordShape, same, userByEmail } from "./auth";
import { sendTemplate } from "./templates";
import { nameField } from "./users";

const CODE_MINUTES = 15;
const MAX_CODE_ATTEMPTS = 5;

const schoolEmail = emailField.refine(
  (email) => env().SIGNUP_DOMAINS.includes(email.split("@")[1]!),
  // Alan adları ortam ayarından gelir; ileti her zaman geçerli listeyi gösterir.
  {
    error: () =>
      `Okul e-postanızı yazın (${env()
        .SIGNUP_DOMAINS.map((d) => `@${d}`)
        .join(" ya da ")}).`,
  },
);
const expiry = () => new Date(Date.now() + CODE_MINUTES * 60_000);
const newCode = () => String(randomInt(1_000_000)).padStart(6, "0");
/** Altı haneli kod kısa olduğundan düz özeti denenerek bulunabilir; gizli anahtar ve kayda özel değer eklenir. */
const hashCode = (tokenHash: string, code: string) =>
  createHmac("sha256", appSecret()).update(`${tokenHash}:${code}`).digest("hex");

const sendCode = (tx: Executor, email: string, code: string) =>
  sendTemplate(tx, "signup_code", email, { kod: code, sure: `${CODE_MINUTES} dakika` });

/** Kaydı başlatır ve tarayıcıya verilecek jetonu döndürür. Adresin zaten kayıtlı olduğu yanıttan anlaşılmaz. */
export async function startSignup(input: unknown, ip: string | null) {
  const { name, email, password } = z
    .object({ name: nameField, email: schoolEmail, ...newPasswordShape })
    .refine(same, mismatch)
    .parse(input);
  if (ip) await hitRateLimit(`signup-ip:${ip}`, 20, 3600);
  await hitRateLimit(`signup:${email}`, 5, 3600);
  const token = newToken(),
    tokenHash = hashToken(token),
    code = newCode();
  const passwordHash = await hashPassword(password);
  await db().transaction(async (tx) => {
    const [user] = await tx.select({ passwordHash: users.passwordHash }).from(users).where(userByEmail(email));
    // Parolası olan hesaba kod gitmez; adresin sahibi durumu yalnızca kendi gelen kutusunda görür.
    if (user?.passwordHash) return sendTemplate(tx, "signup_exists", email, { baglanti: `${env().APP_URL}/giris` });
    await tx
      .insert(signups)
      .values({ tokenHash, email, name, passwordHash, codeHash: hashCode(tokenHash, code), expiresAt: expiry() });
    await sendCode(tx, email, code);
  });
  return token;
}

export async function resendCode(token: string | undefined) {
  if (!token) throw new AppError("INVALID", "Kayıt bulunamadı. Kayıt formunu yeniden doldurun.");
  const tokenHash = hashToken(token),
    code = newCode();
  await hitRateLimit(`signup-resend:${tokenHash}`, 3, 3600);
  await db().transaction(async (tx) => {
    const [row] = await tx
      .update(signups)
      .set({ codeHash: hashCode(tokenHash, code), attempts: 0, expiresAt: expiry() })
      .where(eq(signups.tokenHash, tokenHash))
      .returning({ email: signups.email });
    if (row) await sendCode(tx, row.email, code);
  });
}

export async function verifySignup(token: string | undefined, input: unknown) {
  const { code } = z
    .object({
      code: z
        .string()
        .transform((v) => v.replace(/\s/g, ""))
        .pipe(z.string().regex(/^\d{6}$/, "E-postadaki 6 haneli kodu yazın.")),
    })
    .parse(input);
  const tokenHash = hashToken(token ?? "");
  // Deneme, karşılaştırmadan önce ve ayrı kaydedilir: hatalı kodda geri alınmaz, eş zamanlı istekler sınırı aşamaz.
  const [row] = await db()
    .update(signups)
    .set({ attempts: sql`${signups.attempts} + 1` })
    .where(
      and(eq(signups.tokenHash, tokenHash), gt(signups.expiresAt, new Date()), lt(signups.attempts, MAX_CODE_ATTEMPTS)),
    )
    .returning();
  if (!row || !timingSafeEqual(Buffer.from(row.codeHash), Buffer.from(hashCode(tokenHash, code))))
    throw new AppError("INVALID", "Kod hatalı ya da süresi dolmuş. Son gelen kodu yazın veya yeni kod isteyin.");

  await db().transaction(async (tx) => {
    const [used] = await tx.delete(signups).where(eq(signups.id, row.id)).returning({ id: signups.id });
    if (!used) throw new AppError("INVALID", "Bu kod kullanılmış.");
    const [created] = await tx
      .insert(users)
      .values({ email: row.email, name: row.name, passwordHash: row.passwordHash })
      .onConflictDoNothing()
      .returning({ id: users.id });
    // Yöneticinin ya da kabul edilen başvurunun açtığı, henüz etkinleştirilmemiş hesap aynı kişinindir.
    const [user] = created
      ? [created]
      : await tx
          .update(users)
          .set({ passwordHash: row.passwordHash, updatedAt: new Date() })
          .where(and(userByEmail(row.email), isNull(users.passwordHash), eq(users.isActive, true)))
          .returning({ id: users.id });
    if (!user) throw new AppError("CONFLICT", "Bu e-postayla bir hesap var. Giriş yapmayı deneyin.");
    await audit(tx, { actorId: user.id, action: "auth.signup_completed", entityType: "user", entityId: user.id });
  });
}

/** Tamamlanmayan kayıtlar bir saat sonra silinir. */
export async function purgeSignups() {
  const done = await db()
    .delete(signups)
    .where(lt(signups.expiresAt, sql`now() - interval '1 hour'`));
  return done.rowCount ?? 0;
}
