import { and, asc, count, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import { authorize, type Actor } from "@/server/auth/permissions";
import { db, isUniqueViolation, type Tx } from "@/server/db";
import { events, roleAssignments, users } from "@/server/db/schema";
import { env } from "@/server/env";
import { AppError } from "@/server/errors";
import { audit } from "./audit";
import { ACTIVATION_HOURS, emailField, issueToken, revokeSessions, sendActivation } from "./auth";

export const nameField = z.string().trim().min(3, "Ad ve soyadı yazın.").max(120);

export async function listUsers(actor: Actor | null, query: { q?: string; page?: number }, pageSize = 20) {
  authorize(actor, "user.manage");
  const page = query.page ?? 1;
  const q = query.q
    ?.trim()
    .slice(0, 100)
    .replace(/[\\%_]/g, "\\$&");
  const where = q ? or(ilike(users.name, `%${q}%`), ilike(users.email, `%${q}%`)) : undefined;
  const rows = await db()
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      isActive: users.isActive,
      activated: sql<boolean>`${users.passwordHash} is not null`,
    })
    .from(users)
    .where(where)
    .orderBy(asc(users.name), asc(users.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  const [total] = await db().select({ n: count() }).from(users).where(where);
  const roles = rows.length
    ? await db()
        .select({ userId: roleAssignments.userId, role: roleAssignments.role, eventName: events.name })
        .from(roleAssignments)
        .leftJoin(events, eq(events.id, roleAssignments.eventId))
        .where(
          inArray(
            roleAssignments.userId,
            rows.map((r) => r.id),
          ),
        )
    : [];
  return {
    rows: rows.map((u) => ({ ...u, roles: roles.filter((r) => r.userId === u.id) })),
    total: total!.n,
    pageSize,
  };
}

export async function createUser(actor: Actor | null, input: unknown) {
  authorize(actor, "user.manage");
  const data = z.object({ name: nameField, email: emailField }).parse(input);
  try {
    return await db().transaction(async (tx) => {
      const [user] = await tx.insert(users).values(data).returning();
      await sendActivation(tx, user!);
      await audit(tx, { actorId: actor.id, action: "user.created", entityType: "user", entityId: user!.id });
      return user!.id;
    });
  } catch (error) {
    if (isUniqueViolation(error))
      throw new AppError("CONFLICT", "Bu e-posta ile bir hesap var.", { email: "Bu e-posta ile bir hesap var." });
    throw error;
  }
}

/**
 * Sunucuya erişimi olan kişinin kendi e-postasını yönetici yapması içindir; yalnızca `npm run yonetici` çağırır.
 * Oturum istemediği için hiçbir sayfa ya da API bu işlevi kullanmamalıdır. Parola almaz, belirleme bağlantısı döndürür.
 */
export async function bootstrapAdmin(input: unknown) {
  const data = z.object({ name: nameField, email: emailField }).parse(input);
  return db().transaction(async (tx) => {
    await tx.insert(users).values(data).onConflictDoNothing();
    const [user] = await tx
      .update(users)
      .set({ isActive: true, updatedAt: new Date() })
      .where(eq(sql`lower(${users.email})`, data.email))
      .returning({ id: users.id });
    await tx.insert(roleAssignments).values({ userId: user!.id, role: "admin" }).onConflictDoNothing();
    await audit(tx, {
      actorId: null,
      action: "role.granted",
      entityType: "user",
      entityId: user!.id,
      data: { role: "admin", kaynak: "komut satırı" },
    });
    const token = await issueToken(tx, user!.id, "activation", ACTIVATION_HOURS * 3600_000);
    return `${env().APP_URL}/parola-belirle?token=${token}`;
  });
}

/** Yönetici sayısını değiştiren işlemleri sıraya sokar; iki yönetici birbirini aynı anda kaldıramaz. */
async function guardLastAdmin(tx: Tx, removingUserId: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('admin-set'))`);
  const admins = await tx
    .select({ id: users.id })
    .from(roleAssignments)
    .innerJoin(users, eq(users.id, roleAssignments.userId))
    .where(and(eq(roleAssignments.role, "admin"), eq(users.isActive, true)));
  if (admins.some((a) => a.id === removingUserId) && admins.length === 1)
    throw new AppError("CONFLICT", "Sistemde en az bir etkin yönetici kalmalı.");
}

export async function setUserActive(actor: Actor | null, userId: string, active: boolean) {
  authorize(actor, "user.manage");
  if (userId === actor.id) throw new AppError("INVALID", "Kendi hesabınızı kapatamazsınız.");
  await db().transaction(async (tx) => {
    if (!active) await guardLastAdmin(tx, userId);
    const done = await tx
      .update(users)
      .set({ isActive: active, updatedAt: new Date() })
      .where(eq(users.id, userId))
      .returning({ id: users.id });
    if (!done.length) throw new AppError("NOT_FOUND", "Kullanıcı bulunamadı.");
    if (!active) await revokeSessions(tx, userId);
    await audit(tx, {
      actorId: actor.id,
      action: active ? "user.activated" : "user.deactivated",
      entityType: "user",
      entityId: userId,
    });
  });
}

export async function setAdmin(actor: Actor | null, userId: string, admin: boolean) {
  authorize(actor, "user.manage");
  await db().transaction(async (tx) => {
    if (admin) await tx.insert(roleAssignments).values({ userId, role: "admin" }).onConflictDoNothing();
    else {
      await guardLastAdmin(tx, userId);
      await tx
        .delete(roleAssignments)
        .where(and(eq(roleAssignments.userId, userId), eq(roleAssignments.role, "admin")));
    }
    await audit(tx, {
      actorId: actor.id,
      action: admin ? "role.granted" : "role.revoked",
      entityType: "user",
      entityId: userId,
      data: { role: "admin" },
    });
  });
}

export async function getProfile(actor: Actor) {
  const [row] = await db()
    .select({ name: users.name, email: users.email, phone: users.phone, bio: users.bio, githubUrl: users.githubUrl })
    .from(users)
    .where(eq(users.id, actor.id));
  return row!;
}

const blank = z.literal("").transform(() => null);
export async function updateProfile(actor: Actor, input: unknown) {
  const data = z
    .object({
      name: nameField,
      phone: blank.or(
        z
          .string()
          .trim()
          .regex(/^\+?[\d ]{10,16}$/, "Telefonu 05xx xxx xx xx biçiminde yazın."),
      ),
      bio: blank.or(z.string().trim().max(500, "En fazla 500 karakter.")),
      githubUrl: blank.or(
        z
          .string()
          .trim()
          .regex(
            /^https:\/\/github\.com\/[A-Za-z0-9-]{1,39}\/?$/,
            "Adres https://github.com/kullanici biçiminde olmalı.",
          ),
      ),
    })
    .parse(input);
  await db()
    .update(users)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(users.id, actor.id));
}
