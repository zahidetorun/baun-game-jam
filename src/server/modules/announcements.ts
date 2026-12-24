import { and, desc, eq, isNotNull, isNull, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { formatDateTime, parseLocal } from "@/lib/dates";
import { authorize, can, type Actor } from "@/server/auth/permissions";
import { db, type Tx } from "@/server/db";
import { announcements, events, users } from "@/server/db/schema";
import { env } from "@/server/env";
import { AppError } from "@/server/errors";
import { audit } from "./audit";
import { membersWith, notify } from "./notifications";
import { loadEventSettings } from "./settings";
import { sendTemplate } from "./templates";
import { writableEvent } from "./trainings";

const ROLES = ["participant", "instructor", "assistant", "jury", "organizer"] as const;

async function deliver(tx: Tx, a: typeof announcements.$inferSelect) {
  await notify(tx, await membersWith(tx, a.eventId, a.roles), {
    eventId: a.eventId,
    href: `/panel/etkinlikler/${a.eventId}/duyurular`,
    title: a.title,
    body: a.body.slice(0, 2000),
    email: a.sendEmail,
    dedupeKey: `duyuru:${a.id}`,
  });
}
export async function createAnnouncement(actor: Actor | null, eventId: string, input: unknown) {
  authorize(actor, "announcement.manage", eventId);
  const data = z
    .object({
      title: z.string().trim().min(3, "Başlığı yazın.").max(150),
      body: z.string().trim().min(5, "Metni yazın.").max(5000),
      roles: z.array(z.enum(ROLES)).min(1, "En az bir grup seçin."),
      sendEmail: z.boolean(),
      publishAt: z
        .literal("")
        .transform(() => new Date())
        .or(
          z
            .string()
            .transform(
              (v, ctx) =>
                parseLocal(v) ?? (ctx.addIssue({ code: "custom", message: "Geçerli bir tarih seçin." }), z.NEVER),
            ),
        ),
    })
    .parse(input);
  await db().transaction(async (tx) => {
    const event = await writableEvent(tx, eventId);
    if (event.status !== "published") throw new AppError("CONFLICT", "Duyuru, yayındaki etkinlikte yapılabilir.");
    const now = data.publishAt <= new Date();
    const [row] = await tx
      .insert(announcements)
      .values({ eventId, authorId: actor.id, ...data, publishedAt: now ? new Date() : null })
      .returning();
    if (now) await deliver(tx, row!);
    await audit(tx, {
      actorId: actor.id,
      action: "announcement.created",
      entityType: "announcement",
      entityId: row!.id,
      eventId,
      data: { roles: data.roles, publishAt: data.publishAt },
    });
  });
}
export async function cancelAnnouncement(actor: Actor | null, eventId: string, id: string) {
  authorize(actor, "announcement.manage", eventId);
  const done = await db()
    .delete(announcements)
    .where(and(eq(announcements.id, id), eq(announcements.eventId, eventId), isNull(announcements.publishedAt)))
    .returning();
  if (!done.length) throw new AppError("CONFLICT", "Yayımlanan duyuru geri alınamaz.");
}
/** Üyeler yalnızca kendi rollerine yazılmış ve yayımlanmış duyuruları görür. */
export async function listAnnouncements(actor: Actor | null, eventId: string) {
  authorize(actor, "event.member", eventId);
  const manage = can(actor, "announcement.manage", eventId),
    mine = actor.roles.filter((r) => r.eventId === eventId).map((r) => r.role);
  return db()
    .select({
      id: announcements.id,
      title: announcements.title,
      body: announcements.body,
      roles: announcements.roles,
      publishAt: announcements.publishAt,
      publishedAt: announcements.publishedAt,
      sendEmail: announcements.sendEmail,
      author: users.name,
    })
    .from(announcements)
    .innerJoin(users, eq(users.id, announcements.authorId))
    .where(
      and(
        eq(announcements.eventId, eventId),
        manage
          ? undefined
          : and(
              isNotNull(announcements.publishedAt),
              sql`${announcements.roles}::text[] && ${sql.param(mine.length ? mine : ["-"])}::text[]`,
            ),
      ),
    )
    .orderBy(desc(announcements.publishAt))
    .limit(100);
}
export async function dispatchAnnouncements() {
  return db().transaction(async (tx) => {
    const due = await tx
      .update(announcements)
      .set({ publishedAt: new Date() })
      .where(
        and(
          isNull(announcements.publishedAt),
          lte(announcements.publishAt, sql`now()`),
          sql`${announcements.eventId} in (select id from events where status = 'published')`,
        ),
      )
      .returning();
    for (const a of due) await deliver(tx, a);
    return due.length;
  });
}

/** Zamanı gelen hatırlatmalar. Tekilleştirme anahtarı sayesinde sık çalışması zararsızdır. */
export async function sendReminders(now = new Date()) {
  const live = await db().select().from(events).where(eq(events.status, "published"));
  let sent = 0;
  for (const e of live) {
    const { reminders: r } = await loadEventSettings(db(), e.id),
      base = `/panel/etkinlikler/${e.id}`;
    const soon = (at: Date | null, hours: number) => !!at && hours > 0 && at > now && +at - +now <= hours * 3600_000;
    if (soon(e.applicationEnd, r.applicationHours)) {
      const { rows } = await db().execute<{ email: string }>(
        sql`
          select distinct
            x.email
          from
            application_access x
          where
            x.event_id = ${e.id}
            and x.used_at is not null
            and not exists (
              select
                1
              from
                applications a
              where
                a.event_id = ${e.id}
                and lower(a.email) = x.email
            )
        `,
      );
      for (const { email } of rows)
        await sendTemplate(
          db(),
          "application_reminder",
          email,
          {
            etkinlik: e.name,
            son_tarih: formatDateTime(e.applicationEnd!),
            baglanti: `${env().APP_URL}/etkinlik/${e.slug}/basvuru`,
          },
          { eventId: e.id, dedupeKey: `basvuru-hatirlatma:${e.id}:${email}` },
        );
      sent += rows.length;
    }
    const invites = r.confirmHours
      ? (
          await db().execute<{ id: string; user_id: string; until: string }>(
            sql`
              select
                id,
                user_id,
                to_char(confirm_by at time zone 'Europe/Istanbul', 'DD.MM.YYYY HH24:MI') as until
              from
                applications
              where
                event_id = ${e.id}
                and status = 'accepted'
                and confirm_by > now()
                and confirm_by <= now() + make_interval(hours => ${r.confirmHours})
            `,
          )
        ).rows
      : [];
    for (const i of invites)
      sent += await notify(db(), [i.user_id], {
        eventId: e.id,
        href: "/panel",
        email: true,
        title: `${e.name}: katılımınızı onaylayın`,
        body: `Onay süreniz ${i.until} tarihinde doluyor. Süre dolarsa yeriniz yedek listeye geçer.`,
        dedupeKey: `onay:${i.id}`,
      });
    const sessions = r.trainingHours
      ? (
          await db().execute<{ id: string; title: string; location: string; at: string }>(
            sql`
              select
                id,
                title,
                location,
                to_char(starts_at at time zone 'Europe/Istanbul', 'DD.MM.YYYY HH24:MI') as at
              from
                trainings
              where
                event_id = ${e.id}
                and cancelled_at is null
                and starts_at > now()
                and starts_at <= now() + make_interval(hours => ${r.trainingHours})
            `,
          )
        ).rows
      : [];
    for (const t of sessions) {
      const staff = (
        await db().execute<{ user_id: string }>(sql`select user_id from training_staff where training_id = ${t.id}`)
      ).rows.map((s) => s.user_id);
      sent += await notify(db(), [...(await membersWith(db(), e.id, ["participant"])), ...staff], {
        eventId: e.id,
        href: `${base}/egitimler/${t.id}`,
        email: true,
        title: `Yaklaşan eğitim: ${t.title}`,
        body: `${t.at}, ${t.location}`,
        dedupeKey: `egitim:${t.id}`,
      });
    }
    if (e.jamStart && e.jamStart <= now && soon(e.jamEnd, r.submissionHours)) {
      const { rows } = await db().execute<{ user_id: string }>(
        sql`
          select
            m.user_id
          from
            team_members m
            left join games g on g.team_id = m.team_id
          where
            m.event_id = ${e.id}
            and m.left_at is null
            and g.final_version_id is null
        `,
      );
      sent += await notify(
        db(),
        rows.map((x) => x.user_id),
        {
          eventId: e.id,
          href: `${base}/takimlar`,
          email: true,
          title: "Oyun teslimi yaklaşıyor",
          body: `Son teslim ${formatDateTime(e.jamEnd!)}. Jüriye gidecek sürümünüzü kesinleştirin.`,
          dedupeKey: `teslim:${e.id}`,
        },
      );
    }
    if (e.jamEnd && e.jamEnd <= now && soon(e.resultsAt, r.juryHours)) {
      const { rows } = await db().execute<{ user_id: string }>(
        sql`
          select
            ra.user_id
          from
            role_assignments ra
          where
            ra.event_id = ${e.id}
            and ra.role = 'jury'
            and exists (
              select
                1
              from
                games g
              where
                g.event_id = ${e.id}
                and g.final_version_id is not null
                and not exists (
                  select
                    1
                  from
                    jury_reviews r
                  where
                    r.game_id = g.id
                    and r.jury_id = ra.user_id
                    and r.submitted_at is not null
                )
            )
        `,
      );
      sent += await notify(
        db(),
        rows.map((x) => x.user_id),
        {
          eventId: e.id,
          href: `${base}/juri`,
          email: true,
          title: "Değerlendirmeleriniz eksik",
          body: `Sonuçlar ${formatDateTime(e.resultsAt!)} tarihinde açıklanacak.`,
          dedupeKey: `juri:${e.id}`,
        },
      );
    }
  }
  return sent;
}
