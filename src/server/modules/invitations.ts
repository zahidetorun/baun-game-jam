import { and, asc, count, eq, inArray, lte, sql } from "drizzle-orm";
import type { Category } from "@/lib/application";
import { formatDateTime } from "@/lib/dates";
import type { Actor } from "@/server/auth/permissions";
import { db, type Tx } from "@/server/db";
import { applications, events, roleAssignments, users } from "@/server/db/schema";
import { env } from "@/server/env";
import { AppError } from "@/server/errors";
import { loadSettings } from "./application-settings";
import { audit } from "./audit";
import { sendActivation } from "./auth";
import type { EventRow } from "./events";
import { sendTemplate } from "./templates";

export type ApplicationRow = typeof applications.$inferSelect;

/**
 * Kontenjanı değiştiren her işlem önce etkinlik satırını kilitler. Böylece son yer için
 * gelen iki kabul sıraya girer ve ikincisi güncel sayıyı görür.
 */
export async function lockActiveEvent(tx: Tx, eventId: string) {
  const [event] = await tx.select().from(events).where(eq(events.id, eventId)).for("update");
  if (!event) throw new AppError("NOT_FOUND", "Etkinlik bulunamadı.");
  if (event.status !== "published")
    throw new AppError("CONFLICT", "Bu işlem yalnızca yayındaki etkinlikte yapılabilir.");
  return event;
}

export async function freeSeats(tx: Tx, event: EventRow, category: Category) {
  const [taken] = await tx
    .select({ n: count() })
    .from(applications)
    .where(
      and(
        eq(applications.eventId, event.id),
        eq(applications.category, category),
        inArray(applications.status, ["accepted", "confirmed"]),
      ),
    );
  return (category === "programmer" ? event.programmerQuota : event.designerQuota) - taken!.n;
}

/** Davet açar: hesap, başvuru sahibi rolü, son tarih ve e-postalar. Etkinlik kilidi alınmış olmalıdır. */
export async function invite(
  tx: Tx,
  event: EventRow,
  app: ApplicationRow,
  actorId: string | null,
  reason: string | null,
) {
  if ((await freeSeats(tx, event, app.category)) < 1)
    throw new AppError("CONFLICT", `${app.category === "programmer" ? "Programcı" : "Tasarımcı"} kontenjanı dolu.`);
  const { config } = await loadSettings(tx, event.id);
  const now = Date.now();
  let confirmBy = new Date(now + config.confirmHours * 3600_000);
  if (event.trainingStart && event.trainingStart.getTime() > now && event.trainingStart < confirmBy)
    confirmBy = event.trainingStart;

  await tx
    .insert(users)
    .values({ email: app.email.toLowerCase(), name: app.name, phone: app.phone })
    .onConflictDoNothing();
  const [user] = await tx
    .select()
    .from(users)
    .where(eq(sql`lower(${users.email})`, app.email.toLowerCase()));
  if (!user!.isActive) throw new AppError("CONFLICT", `${app.name} adlı adayın hesabı kapalı; önce hesabı açın.`);
  await tx
    .insert(roleAssignments)
    .values({ userId: user!.id, role: "applicant", eventId: event.id })
    .onConflictDoNothing();
  await tx
    .update(applications)
    .set({
      status: "accepted",
      userId: user!.id,
      confirmBy,
      waitlistRank: null,
      decidedAt: new Date(),
      decisionReason: reason,
      respondedAt: null,
    })
    .where(eq(applications.id, app.id));
  await sendTemplate(
    tx,
    "accepted",
    app.email,
    {
      ad: app.name,
      etkinlik: event.name,
      son_tarih: formatDateTime(confirmBy),
      baglanti: `${env().APP_URL}/panel`,
      hesap: user!.passwordHash
        ? "Var olan hesabınızla giriş yapabilirsiniz."
        : "Sizin için bir hesap açtık; parola belirleme bağlantısını ayrı bir e-postayla gönderdik.",
    },
    { eventId: event.id },
  );
  if (!user!.passwordHash) await sendActivation(tx, user!);
  await audit(tx, {
    actorId,
    action: "application.accepted",
    entityType: "application",
    entityId: app.id,
    eventId: event.id,
    data: { reason },
  });
}

/** Boş yer kaldıkça sıradaki yedeği davet eder. Kapalı hesaplı yedek atlanır ki sıra tıkanmasın. */
export async function fillFromWaitlist(tx: Tx, event: EventRow, category: Category, actorId: string | null) {
  let invited = 0;
  while ((await freeSeats(tx, event, category)) > 0) {
    const [next] = await tx
      .select()
      .from(applications)
      .where(
        and(
          eq(applications.eventId, event.id),
          eq(applications.category, category),
          eq(applications.status, "waitlisted"),
          sql`
            not exists (
              select
                1
              from
                users u
              where
                lower(u.email) = lower(${applications.email})
                and not u.is_active
            )
          `,
        ),
      )
      .orderBy(asc(applications.waitlistRank))
      .limit(1);
    if (!next) break;
    await invite(tx, event, next, actorId, "Yedek listeden sırayla davet edildi.");
    invited++;
  }
  return invited;
}

export const listInvitations = (actor: Actor) =>
  db()
    .select({
      id: applications.id,
      status: applications.status,
      confirmBy: applications.confirmBy,
      eventName: events.name,
      slug: events.slug,
    })
    .from(applications)
    .innerJoin(events, eq(events.id, applications.eventId))
    .where(and(eq(applications.userId, actor.id), eq(applications.status, "accepted")))
    .orderBy(asc(applications.confirmBy));

export async function respond(actor: Actor, applicationId: string, attend: boolean) {
  await db().transaction(async (tx) => {
    const own = and(eq(applications.id, applicationId), eq(applications.userId, actor.id));
    const [ref] = await tx.select({ eventId: applications.eventId }).from(applications).where(own);
    if (!ref) throw new AppError("NOT_FOUND", "Davet bulunamadı.");
    const event = await lockActiveEvent(tx, ref.eventId);
    const [app] = await tx.select().from(applications).where(own);
    if (app?.status !== "accepted") throw new AppError("CONFLICT", "Bu davet artık geçerli değil.");
    if (app.confirmBy! <= new Date()) throw new AppError("CONFLICT", "Onay süresi doldu.");
    await tx
      .update(applications)
      .set({ status: attend ? "confirmed" : "declined", respondedAt: new Date() })
      .where(eq(applications.id, app.id));
    const seat = { userId: actor.id, eventId: event.id };
    // Katılımcı yetkisi yalnızca onayla doğar; reddedende başvuru sahibi rolü de kalkar.
    await tx
      .delete(roleAssignments)
      .where(
        and(
          eq(roleAssignments.userId, actor.id),
          eq(roleAssignments.eventId, event.id),
          eq(roleAssignments.role, "applicant"),
        ),
      );
    if (attend)
      await tx
        .insert(roleAssignments)
        .values({ ...seat, role: "participant" })
        .onConflictDoNothing();
    await audit(tx, {
      actorId: actor.id,
      action: attend ? "application.confirmed" : "application.declined",
      entityType: "application",
      entityId: app.id,
      eventId: event.id,
    });
    if (!attend && (await loadSettings(tx, event.id)).config.autoInvite)
      await fillFromWaitlist(tx, event, app.category, null);
  });
}

/** İşçi sürecinden düzenli çağrılır. */
export async function expireInvitations() {
  const due = await db()
    .selectDistinct({ eventId: applications.eventId })
    .from(applications)
    .innerJoin(events, eq(events.id, applications.eventId))
    .where(
      and(eq(applications.status, "accepted"), lte(applications.confirmBy, sql`now()`), eq(events.status, "published")),
    );
  let expired = 0;
  for (const { eventId } of due) {
    await db().transaction(async (tx) => {
      const event = await lockActiveEvent(tx, eventId);
      const rows = await tx
        .update(applications)
        .set({ status: "expired" })
        .where(
          and(
            eq(applications.eventId, eventId),
            eq(applications.status, "accepted"),
            lte(applications.confirmBy, sql`now()`),
          ),
        )
        .returning();
      for (const app of rows) {
        await tx
          .delete(roleAssignments)
          .where(
            and(
              eq(roleAssignments.userId, app.userId!),
              eq(roleAssignments.eventId, eventId),
              eq(roleAssignments.role, "applicant"),
            ),
          );
        await sendTemplate(tx, "invite_expired", app.email, { ad: app.name, etkinlik: event.name }, { eventId });
        await audit(tx, {
          actorId: null,
          action: "application.expired",
          entityType: "application",
          entityId: app.id,
          eventId,
        });
      }
      expired += rows.length;
      if (rows.length && (await loadSettings(tx, eventId)).config.autoInvite)
        for (const category of new Set(rows.map((r) => r.category))) await fillFromWaitlist(tx, event, category, null);
    });
  }
  return expired;
}
