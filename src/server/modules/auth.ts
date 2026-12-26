import { and, desc, eq, gt, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { hashPassword, hashToken, newToken, verifyPassword } from "@/server/auth/crypto";
import type { Actor } from "@/server/auth/permissions";
import { clearRateLimit, hitRateLimit } from "@/server/auth/rate-limit";
import { db, type Executor } from "@/server/db";
import { oneTimeTokens, roleAssignments, sessions, users } from "@/server/db/schema";
import { env } from "@/server/env";
import { AppError } from "@/server/errors";
import { audit } from "./audit";
import { sendTemplate } from "./templates";

export const SESSION_HOURS = 12;
export const ACTIVATION_HOURS = 72;
const RESET_MINUTES = 30;

export const emailField = z.string().trim().toLowerCase().pipe(z.email("Geçerli bir e-posta adresi yazın.").max(200));
const COMMON = ["password", "parola", "sifre", "qwerty", "123456", "balikesir"];
export const passwordField = z
  .string()
  .min(10, "Parola en az 10 karakter olmalı.")
  .max(128, "Parola en fazla 128 karakter olabilir.")
  .refine(
    (p) =>
      !COMMON.some(
        (c) =>
          p
            .toLowerCase()
            .replace(/[^a-z0-9]/g, "")
            .replace(/\d+$/, "") === c || /^\d+$/.test(p),
      ),
    "Bu parola kolay tahmin edilir; daha uzun bir cümle deneyin.",
  );

export const userByEmail = (email: string) => eq(sql`lower(${users.email})`, email);

export async function login(input: unknown, client: { ip: string | null; userAgent: string | null }) {
  const { email, password } = z
    .object({ email: emailField, password: z.string().min(1, "Parolanızı yazın.").max(128) })
    .parse(input);
  const pairKey = `login:${client.ip ?? "-"}:${email}`;
  if (client.ip) await hitRateLimit(`login-ip:${client.ip}`, 50, 900);
  await hitRateLimit(pairKey, 5, 900);

  const [user] = await db().select().from(users).where(userByEmail(email));
  const ok = await verifyPassword(user?.passwordHash, password);
  if (!user || !ok || !user.isActive) {
    await audit(db(), {
      actorId: user?.id ?? null,
      action: "auth.login_failed",
      entityType: "user",
      entityId: user?.id,
    });
    // Hangisinin yanlış olduğunu söylemeyiz: hesap varlığı sızmasın.
    throw new AppError("INVALID", "E-posta veya parola hatalı.");
  }
  await clearRateLimit(pairKey);
  const token = newToken();
  const expiresAt = new Date(Date.now() + SESSION_HOURS * 3600_000);
  await db().transaction(async (tx) => {
    await tx.insert(sessions).values({
      tokenHash: hashToken(token),
      userId: user.id,
      expiresAt,
      userAgent: client.userAgent?.slice(0, 300),
    });
    await audit(tx, { actorId: user.id, action: "auth.login", entityType: "user", entityId: user.id });
  });
  return { token, expiresAt };
}

/** Çerezdeki değeri kullanıcıya çevirir. Roller her istekte okunur: yetki değişikliği anında geçerlidir. */
export async function resolveSession(token: string | undefined): Promise<Actor | null> {
  if (!token) return null;
  const [row] = await db()
    .select({ user: users, sessionId: sessions.id, lastSeenAt: sessions.lastSeenAt })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(
      and(
        eq(sessions.tokenHash, hashToken(token)),
        isNull(sessions.revokedAt),
        gt(sessions.expiresAt, new Date()),
        eq(users.isActive, true),
      ),
    );
  if (!row) return null;
  if (Date.now() - row.lastSeenAt.getTime() > 5 * 60_000)
    await db().update(sessions).set({ lastSeenAt: new Date() }).where(eq(sessions.id, row.sessionId));
  const roles = await db()
    .select({ role: roleAssignments.role, eventId: roleAssignments.eventId })
    .from(roleAssignments)
    .where(eq(roleAssignments.userId, row.user.id));
  const { id, email, name, mustChangePassword } = row.user;
  return { id, email, name, mustChangePassword, sessionId: row.sessionId, roles };
}

export async function revokeSessions(tx: Executor, userId: string, exceptSessionId?: string) {
  await tx
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(sessions.userId, userId),
        isNull(sessions.revokedAt),
        exceptSessionId ? ne(sessions.id, exceptSessionId) : undefined,
      ),
    );
}

export const listSessions = (actor: Actor) =>
  db()
    .select({
      id: sessions.id,
      userAgent: sessions.userAgent,
      createdAt: sessions.createdAt,
      lastSeenAt: sessions.lastSeenAt,
    })
    .from(sessions)
    .where(and(eq(sessions.userId, actor.id), isNull(sessions.revokedAt), gt(sessions.expiresAt, new Date())))
    .orderBy(desc(sessions.lastSeenAt));

/** userId koşulu, başkasının oturumunu kimliğini tahmin ederek kapatmayı engeller (IDOR). */
export async function revokeOwnSession(actor: Actor, sessionId: string) {
  const done = await db()
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(sessions.id, sessionId), eq(sessions.userId, actor.id)))
    .returning({ id: sessions.id });
  if (!done.length) throw new AppError("NOT_FOUND", "Oturum bulunamadı.");
}

export async function issueToken(
  tx: Executor,
  userId: string,
  purpose: "activation" | "password_reset",
  ttlMs: number,
) {
  // Yeni bağlantı, aynı amaçlı eski bağlantıları geçersiz kılar.
  await tx
    .update(oneTimeTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(oneTimeTokens.userId, userId), eq(oneTimeTokens.purpose, purpose), isNull(oneTimeTokens.usedAt)));
  const token = newToken();
  await tx
    .insert(oneTimeTokens)
    .values({ userId, purpose, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + ttlMs) });
  return token;
}

export async function sendActivation(tx: Executor, user: { id: string; email: string; name: string }) {
  const token = await issueToken(tx, user.id, "activation", ACTIVATION_HOURS * 3600_000);
  await sendTemplate(tx, "activation", user.email, {
    ad: user.name,
    baglanti: `${env().APP_URL}/parola-belirle?token=${token}`,
    sure: `${ACTIVATION_HOURS} saat`,
  });
}

/** Hesap olsa da olmasa da aynı sonucu döndürür. */
export async function requestPasswordReset(input: unknown, ip: string | null) {
  const { email } = z.object({ email: emailField }).parse(input);
  if (ip) await hitRateLimit(`reset-ip:${ip}`, 20, 3600);
  await hitRateLimit(`reset:${email}`, 3, 3600);
  const [user] = await db().select().from(users).where(userByEmail(email));
  if (!user?.isActive) return;
  await db().transaction(async (tx) => {
    if (!user.passwordHash) return sendActivation(tx, user);
    const token = await issueToken(tx, user.id, "password_reset", RESET_MINUTES * 60_000);
    await sendTemplate(tx, "password_reset", user.email, {
      ad: user.name,
      baglanti: `${env().APP_URL}/parola-belirle?token=${token}`,
      sure: `${RESET_MINUTES} dakika`,
    });
    await audit(tx, { actorId: user.id, action: "auth.reset_requested", entityType: "user", entityId: user.id });
  });
}

export const newPasswordShape = { password: passwordField, passwordAgain: z.string() };
export const same = (v: { password: string; passwordAgain: string }) => v.password === v.passwordAgain;
export const mismatch = { path: ["passwordAgain"], message: "Parolalar aynı değil." };

export async function setPasswordWithToken(input: unknown) {
  const { token, password } = z
    .object({ token: z.string().min(1).max(200), ...newPasswordShape })
    .refine(same, mismatch)
    .parse(input);
  const passwordHash = await hashPassword(password);
  await db().transaction(async (tx) => {
    // Tek UPDATE: iki eş zamanlı istekten yalnızca biri bağlantıyı tüketebilir.
    const [used] = await tx
      .update(oneTimeTokens)
      .set({ usedAt: new Date() })
      .where(
        and(
          eq(oneTimeTokens.tokenHash, hashToken(token)),
          isNull(oneTimeTokens.usedAt),
          gt(oneTimeTokens.expiresAt, new Date()),
        ),
      )
      .returning();
    if (!used) throw new AppError("INVALID", "Bağlantı kullanılmış veya süresi dolmuş. Yeni bir bağlantı isteyin.");
    const [user] = await tx
      .update(users)
      .set({ passwordHash, mustChangePassword: false, updatedAt: new Date() })
      .where(and(eq(users.id, used.userId), eq(users.isActive, true)))
      .returning({ id: users.id });
    if (!user) throw new AppError("INVALID", "Bu hesap kullanıma kapalı.");
    await revokeSessions(tx, used.userId);
    await audit(tx, {
      actorId: used.userId,
      action: `auth.${used.purpose}_completed`,
      entityType: "user",
      entityId: used.userId,
    });
  });
}

export async function changePassword(actor: Actor, input: unknown) {
  const data = z
    .object({ current: z.string().min(1, "Şu anki parolanızı yazın.").max(128), ...newPasswordShape })
    .refine(same, mismatch)
    .refine((v) => v.current !== v.password, { path: ["password"], message: "Yeni parola eskisinden farklı olmalı." })
    .parse(input);
  await hitRateLimit(`change-password:${actor.id}`, 5, 900);
  const [user] = await db().select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, actor.id));
  if (!(await verifyPassword(user?.passwordHash, data.current)))
    throw new AppError("INVALID", "Şu anki parola hatalı.", { current: "Şu anki parola hatalı." });
  const passwordHash = await hashPassword(data.password);
  await db().transaction(async (tx) => {
    await tx
      .update(users)
      .set({ passwordHash, mustChangePassword: false, updatedAt: new Date() })
      .where(eq(users.id, actor.id));
    await revokeSessions(tx, actor.id, actor.sessionId);
    await audit(tx, { actorId: actor.id, action: "auth.password_changed", entityType: "user", entityId: actor.id });
  });
}
