import { createHash } from "node:crypto";
import { and, eq, inArray, isNull, lte, sql } from "drizzle-orm";
import { DEFAULT_CONFIG } from "@/lib/application";
import { db } from "@/server/db";
import { applicationAccess, applications, emailOutbox, events, githubCache, reviews } from "@/server/db/schema";
import { appSecret } from "@/server/env";
import { audit } from "./audit";
import { deleteRecord } from "./files";
import { githubLogin } from "./github";

const PREFIX = "anon:";
export const ERASED = "Silinmiş kayıt";
/** Öğrenci numarası kısa olduğu için düz özet denenerek bulunabilir; bu yüzden gizli anahtar eklenir. */
const studentHash = (studentNo: string) =>
  PREFIX + createHash("sha256").update(`${appSecret()}:${studentNo}`).digest("hex");

/**
 * SQL'de p ve a başvurularının aynı öğrenciye ait olduğunu söyler. Numarası silinmiş eski kayıt özetinden tanınır;
 * böylece "önceki yıllarda reddedildi" önceliği numarayı saklamadan da çalışır.
 */
export const sameStudent = () =>
  sql`
    p.student_no in (
      a.student_no,
      ${PREFIX}::text || encode(sha256(convert_to(${appSecret()}::text || ':' || a.student_no, 'UTF8')), 'hex')
    )
  `;

/**
 * Saklama süresi dolan etkinliklerin başvurularını kimliksizleştirir. Bölüm, sınıf, ortalama, kategori ve sonuç istatistik için kalır.
 * Kişinin kendi hesabı, takım üyeliği ve belgeleri etkilenmez. İşçi sürecinden çağrılır; tekrar çalışması zararsızdır.
 */
export async function eraseExpiredApplications() {
  const { rows: due } = await db().execute<{ id: string }>(sql`
    select
      e.id
    from
      events e
      join application_settings s on s.event_id = e.id
    where
      e.results_at + make_interval(days => coalesce((s.config ->> 'personalDataRetentionDays')::int, ${DEFAULT_CONFIG.personalDataRetentionDays}::int)) < now()
      and (
        exists (
          select
            1
          from
            applications a
          where
            a.event_id = e.id
            and a.anonymized_at is null
        )
        or exists (
          select
            1
          from
            application_access x
          where
            x.event_id = e.id
        )
      )
    order by
      e.results_at
    limit
      5
  `);
  let erased = 0;
  for (const { id: eventId } of due) {
    const cleanups = await db().transaction(async (tx) => {
      const [event] = await tx
        .select({ resultsAt: events.resultsAt })
        .from(events)
        .where(eq(events.id, eventId))
        .for("share");
      const list = await tx
        .select()
        .from(applications)
        .where(and(eq(applications.eventId, eventId), isNull(applications.anonymizedAt)))
        .orderBy(applications.id)
        .for("update");
      const access = await tx
        .delete(applicationAccess)
        .where(eq(applicationAccess.eventId, eventId))
        .returning({ email: applicationAccess.email });
      const files: (() => Promise<void>)[] = [];
      for (const app of list) {
        await tx
          .update(applications)
          .set({
            name: ERASED,
            email: `${app.id}@silindi.invalid`,
            studentNo: studentHash(app.studentNo),
            phone: "",
            githubUrl: null,
            portfolioUrl: null,
            experience: null,
            tools: null,
            motivation: null,
            answers: {},
            decisionReason: null,
            transcriptId: null,
            anonymizedAt: new Date(),
          })
          .where(eq(applications.id, app.id));
        await tx.update(reviews).set({ privateNote: "" }).where(eq(reviews.applicationId, app.id));
        if (app.transcriptId) files.push(await deleteRecord(tx, app.transcriptId));
        // Hesaba başvurudan kopyalanan telefon, kişinin süresi dolmamış başka başvurusu yoksa silinir.
        if (app.userId)
          await tx.execute(sql`update users set phone = null where id = ${app.userId} and phone = ${app.phone}
          and not exists (select 1 from applications a where a.user_id = ${app.userId} and a.anonymized_at is null)`);
        const login = githubLogin(app.githubUrl);
        if (login)
          await tx.delete(githubCache).where(
            and(
              eq(githubCache.login, login),
              sql`
                  not exists (
                    select
                      1
                    from
                      applications a
                    where
                      lower(rtrim(a.github_url, '/')) = ${`https://github.com/${login}`}
                  )
                `,
            ),
          );
      }
      // Bu etkinlik döneminde gönderilmiş e-postaların alıcı kaydı; sonraki etkinliklerinki kalır.
      const emails = [...new Set([...list, ...access].map((x) => x.email.toLowerCase()))];
      if (emails.length)
        await tx
          .delete(emailOutbox)
          .where(
            and(
              inArray(sql`lower(${emailOutbox.recipient})`, emails),
              inArray(emailOutbox.status, ["sent", "failed"]),
              lte(emailOutbox.createdAt, sql`${event!.resultsAt!.toISOString()}::timestamptz + interval '30 days'`),
            ),
          );
      if (list.length)
        await audit(tx, {
          actorId: null,
          action: "application.anonymized",
          entityType: "event",
          entityId: eventId,
          eventId,
          data: { count: list.length },
        });
      erased += list.length;
      return files;
    });
    for (const cleanup of cleanups) await cleanup();
  }
  return erased;
}
