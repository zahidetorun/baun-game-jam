import { and, count, desc, eq, inArray, isNull } from "drizzle-orm";
import type { Role } from "@/lib/roles";
import type { Actor } from "@/server/auth/permissions";
import { db, type Executor } from "@/server/db";
import { notifications, roleAssignments, users } from "@/server/db/schema";
import { env } from "@/server/env";
import { sendTemplate } from "./templates";

type Notice = {
  eventId: string | null;
  title: string;
  body?: string;
  href: string;
  dedupeKey?: string;
  email?: boolean;
};

/** Uygulama içi bildirim ve istenirse e-posta. dedupeKey verilirse aynı kişi aynı bildirimi bir kez alır. */
export async function notify(tx: Executor, userIds: string[], notice: Notice) {
  const ids = [...new Set(userIds)];
  if (!ids.length) return 0;
  const { email, ...row } = notice;
  const added = await tx
    .insert(notifications)
    .values(ids.map((userId) => ({ ...row, userId })))
    .onConflictDoNothing()
    .returning({ userId: notifications.userId });
  if (email && added.length) {
    const people = await tx
      .select({ id: users.id, email: users.email, name: users.name })
      .from(users)
      .where(
        and(
          inArray(
            users.id,
            added.map((a) => a.userId),
          ),
          eq(users.isActive, true),
        ),
      );
    for (const p of people)
      await sendTemplate(
        tx,
        "notification",
        p.email,
        {
          ad: p.name,
          baslik: notice.title,
          metin: notice.body ?? notice.title,
          baglanti: `${env().APP_URL}${notice.href}`,
        },
        { eventId: notice.eventId, dedupeKey: notice.dedupeKey && `${notice.dedupeKey}:${p.id}` },
      );
  }
  return added.length;
}

export async function membersWith(tx: Executor, eventId: string, roles: readonly Role[]) {
  const rows = await tx
    .selectDistinct({ id: roleAssignments.userId })
    .from(roleAssignments)
    .innerJoin(users, eq(users.id, roleAssignments.userId))
    .where(
      and(eq(roleAssignments.eventId, eventId), inArray(roleAssignments.role, [...roles]), eq(users.isActive, true)),
    );
  return rows.map((r) => r.id);
}

export const unreadCount = async (actor: Actor) =>
  (
    await db()
      .select({ n: count() })
      .from(notifications)
      .where(and(eq(notifications.userId, actor.id), isNull(notifications.readAt)))
  )[0]!.n;
export async function listNotifications(actor: Actor, page = 1, pageSize = 20) {
  const own = eq(notifications.userId, actor.id);
  const rows = await db()
    .select()
    .from(notifications)
    .where(own)
    .orderBy(desc(notifications.createdAt))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  return { rows, total: await db().$count(notifications, own), pageSize };
}
export const markRead = (actor: Actor, id?: string) =>
  db()
    .update(notifications)
    .set({ readAt: new Date() })
    .where(
      and(eq(notifications.userId, actor.id), isNull(notifications.readAt), id ? eq(notifications.id, id) : undefined),
    );
