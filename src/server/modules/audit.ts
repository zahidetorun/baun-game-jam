import { count, desc, eq } from "drizzle-orm";
import { authorize, type Actor } from "@/server/auth/permissions";
import { db, type Executor } from "@/server/db";
import { auditLogs, users } from "@/server/db/schema";

type Entry = {
  actorId: string | null;
  action: string;
  entityType: string;
  entityId?: string;
  eventId?: string;
  data?: Record<string, unknown>;
};

/** İşlemle aynı transaction içinde çağrılır: kayıt yazılamazsa işlem de geri alınır. */
export const audit = (tx: Executor, entry: Entry) => tx.insert(auditLogs).values(entry);

export async function listAudit(actor: Actor | null, page = 1, pageSize = 30) {
  authorize(actor, "audit.view");
  const rows = await db()
    .select({
      id: auditLogs.id,
      action: auditLogs.action,
      entityType: auditLogs.entityType,
      data: auditLogs.data,
      createdAt: auditLogs.createdAt,
      actorName: users.name,
    })
    .from(auditLogs)
    .leftJoin(users, eq(users.id, auditLogs.actorId))
    .orderBy(desc(auditLogs.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  const [total] = await db().select({ n: count() }).from(auditLogs);
  return { rows, total: total!.n, pageSize };
}
