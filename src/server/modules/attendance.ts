import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { and, asc, desc, eq, gt, sql } from "drizzle-orm";
import { z } from "zod";
import { authorize, can, type Actor } from "@/server/auth/permissions";
import { hitRateLimit } from "@/server/auth/rate-limit";
import { db, type Executor } from "@/server/db";
import { attendance, attendanceCodes, attendanceHistory, roleAssignments, trainings, users } from "@/server/db/schema";
import { env } from "@/server/env";
import { AppError } from "@/server/errors";
import { notify } from "./notifications";
import { loadEventSettings } from "./settings";
import { canTeach, findTraining, writableEvent, type Training } from "./trainings";

export const ROTATE_SECONDS = 20;
export type AttendanceStatus = "present" | "late" | "excused" | "absent";

async function manageable(actor: Actor | null, trainingId: string): Promise<Training> {
  const training = await findTraining(actor, trainingId);
  if (!(await canTeach(actor!, training))) throw new AppError("FORBIDDEN", "Bu eğitimin yoklamasını yönetemezsiniz.");
  if (training.cancelledAt) throw new AppError("CONFLICT", "İptal edilen eğitimde yoklama alınamaz.");
  return training;
}

export async function openQr(actor: Actor | null, trainingId: string) {
  const training = await manageable(actor, trainingId);
  if (+training.startsAt - Date.now() > 30 * 60_000)
    throw new AppError("CONFLICT", "QR yoklama, eğitimden en erken 30 dakika önce açılabilir.");
  return db().transaction(async (tx) => {
    await writableEvent(tx, training.eventId);
    const { attendance: rules } = await loadEventSettings(tx, training.eventId);
    await tx
      .update(attendanceCodes)
      .set({ expiresAt: new Date() })
      .where(and(eq(attendanceCodes.trainingId, trainingId), gt(attendanceCodes.expiresAt, new Date())));
    const [code] = await tx
      .insert(attendanceCodes)
      .values({
        trainingId,
        secret: randomBytes(32).toString("base64url"),
        createdBy: actor!.id,
        expiresAt: new Date(Date.now() + rules.qrMinutes * 60_000),
      })
      .returning();
    return code!.id;
  });
}
export async function closeQr(actor: Actor | null, trainingId: string) {
  await manageable(actor, trainingId);
  await db()
    .update(attendanceCodes)
    .set({ expiresAt: new Date() })
    .where(and(eq(attendanceCodes.trainingId, trainingId), gt(attendanceCodes.expiresAt, new Date())));
}

const keyFor = (secret: string, window: number) =>
  createHmac("sha256", secret).update(String(window)).digest("base64url").slice(0, 22);
const windowAt = (now: number) => Math.floor(now / 1000 / ROTATE_SECONDS);

/** Ekrandaki kod 20 saniyede bir değişir; fotoğrafı paylaşılan kod kısa sürede işe yaramaz. */
export async function currentQr(actor: Actor | null, trainingId: string, now = Date.now()) {
  await manageable(actor, trainingId);
  const [code] = await db()
    .select()
    .from(attendanceCodes)
    .where(and(eq(attendanceCodes.trainingId, trainingId), gt(attendanceCodes.expiresAt, new Date(now))))
    .orderBy(desc(attendanceCodes.createdAt))
    .limit(1);
  if (!code) return null;
  return {
    url: `${env().APP_URL}/yoklama/${code.id}?k=${keyFor(code.secret, windowAt(now))}`,
    expiresAt: code.expiresAt,
    nextIn: ROTATE_SECONDS * 1000 - (now % (ROTATE_SECONDS * 1000)),
  };
}

export async function checkIn(actor: Actor | null, codeId: string, key: string, now = Date.now()) {
  if (!actor) throw new AppError("UNAUTHENTICATED", "Yoklama için giriş yapın.");
  await hitRateLimit(`qr:${actor.id}`, 20, 300);
  const [row] = z.uuid().safeParse(codeId).success
    ? await db()
        .select({ code: attendanceCodes, training: trainings })
        .from(attendanceCodes)
        .innerJoin(trainings, eq(trainings.id, attendanceCodes.trainingId))
        .where(eq(attendanceCodes.id, codeId))
    : [];
  // Bir önceki pencere de geçerlidir: kod okunurken değişirse kişi mağdur olmaz.
  const valid =
    !!row &&
    +row.code.expiresAt > now &&
    [0, 1].some((back) => {
      const expected = Buffer.from(keyFor(row.code.secret, windowAt(now) - back)),
        given = Buffer.from(key);
      return expected.length === given.length && timingSafeEqual(expected, given);
    });
  if (!valid) throw new AppError("INVALID", "Kodun süresi doldu. Ekrandaki güncel kodu okutun.");
  const { training } = row;
  if (!actor.roles.some((r) => r.role === "participant" && r.eventId === training.eventId))
    throw new AppError("FORBIDDEN", "Bu etkinliğin katılımcısı değilsiniz.");
  return db().transaction(async (tx) => {
    await writableEvent(tx, training.eventId);
    // Kilitli ve güncel okuma: kod ekrandayken iptal edilen eğitime yoklama yazılamaz.
    const [current] = await tx
      .select({ cancelledAt: trainings.cancelledAt })
      .from(trainings)
      .where(eq(trainings.id, training.id))
      .for("share");
    if (!current || current.cancelledAt) throw new AppError("CONFLICT", "Bu eğitim iptal edildi; yoklama alınmıyor.");
    const { attendance: rules } = await loadEventSettings(tx, training.eventId);
    const status =
      now > +training.startsAt + rules.lateAfterMinutes * 60_000 ? ("late" as const) : ("present" as const);
    // Benzersizlik kısıtı: eş zamanlı iki okutmadan yalnızca biri kaydolur.
    const added = await tx
      .insert(attendance)
      .values({ trainingId: training.id, userId: actor.id, status, viaQr: true })
      .onConflictDoNothing()
      .returning();
    if (!added.length) throw new AppError("CONFLICT", "Yoklamanız zaten alınmış.");
    await tx
      .insert(attendanceHistory)
      .values({ trainingId: training.id, userId: actor.id, actorId: actor.id, toStatus: status, reason: "QR" });
    return { status, training: training.title };
  });
}

export async function setAttendance(actor: Actor | null, trainingId: string, input: unknown) {
  const training = await manageable(actor, trainingId);
  if (training.startsAt > new Date()) throw new AppError("CONFLICT", "Yoklama, eğitim başlayınca alınabilir.");
  const { entries, reason } = z
    .object({
      entries: z
        .array(z.object({ userId: z.uuid(), status: z.enum(["present", "late", "excused", "absent"]) }))
        .max(500),
      reason: z.string().trim().max(300).default(""),
    })
    .parse(input);
  return db().transaction(async (tx) => {
    await writableEvent(tx, training.eventId);
    const members = new Set(
      (
        await tx
          .select({ id: roleAssignments.userId })
          .from(roleAssignments)
          .where(and(eq(roleAssignments.eventId, training.eventId), eq(roleAssignments.role, "participant")))
      ).map((m) => m.id),
    );
    let changed = 0;
    for (const e of entries.sort((a, b) => a.userId.localeCompare(b.userId))) {
      if (!members.has(e.userId)) throw new AppError("INVALID", "Listede bu etkinliğin katılımcısı olmayan biri var.");
      const [old] = await tx
        .select()
        .from(attendance)
        .where(and(eq(attendance.trainingId, trainingId), eq(attendance.userId, e.userId)))
        .for("update");
      if (old?.status === e.status) continue;
      if (old && !reason)
        throw new AppError("INVALID", "Alınmış yoklamayı değiştirmek için gerekçe yazın.", {
          reason: "Gerekçe yazın.",
        });
      await tx
        .insert(attendance)
        .values({ trainingId, userId: e.userId, status: e.status, note: reason })
        .onConflictDoUpdate({
          target: [attendance.trainingId, attendance.userId],
          set: { status: e.status, note: reason, viaQr: false, updatedAt: new Date() },
        });
      await tx.insert(attendanceHistory).values({
        trainingId,
        userId: e.userId,
        actorId: actor!.id,
        fromStatus: old?.status,
        toStatus: e.status,
        reason,
      });
      changed++;
    }
    return changed;
  });
}

export async function attendanceSheet(actor: Actor | null, trainingId: string) {
  const training = await manageable(actor, trainingId);
  const [rows, history] = await Promise.all([
    db()
      .select({ userId: users.id, name: users.name, status: attendance.status, viaQr: attendance.viaQr })
      .from(roleAssignments)
      .innerJoin(users, eq(users.id, roleAssignments.userId))
      .leftJoin(attendance, and(eq(attendance.userId, users.id), eq(attendance.trainingId, trainingId)))
      .where(and(eq(roleAssignments.eventId, training.eventId), eq(roleAssignments.role, "participant")))
      .orderBy(asc(users.name)),
    db().execute<{
      person: string;
      actor: string;
      from_status: AttendanceStatus | null;
      to_status: AttendanceStatus;
      reason: string;
      at: string;
    }>(sql`
      select
        p.name as person,
        a.name as actor,
        h.from_status,
        h.to_status,
        h.reason,
        to_char(h.created_at at time zone 'Europe/Istanbul', 'DD.MM.YYYY HH24:MI') as at
      from
        attendance_history h
        join users p on p.id = h.user_id
        join users a on a.id = h.actor_id
      where
        h.training_id = ${trainingId}
      order by
        h.created_at desc
      limit
        200
    `),
  ]);
  return { training, rows, history: history.rows };
}

export type AttendanceSummary = {
  user_id: string;
  name: string;
  held: number;
  present: number;
  late: number;
  excused: number;
  absent: number;
  ratio: number | null;
};
/** Biten ve devama sayılan eğitimler üzerinden oran. Kaydı olmayan katılımcı mazeretsiz yok sayılır. */
export async function summarize(
  tx: Executor,
  eventId: string,
  userId?: string,
): Promise<{ rows: AttendanceSummary[]; threshold: number }> {
  const { attendance: r } = await loadEventSettings(tx, eventId);
  const { rows } = await tx.execute<AttendanceSummary>(sql`
    with
      held as (
        select
          id
        from
          trainings
        where
          event_id = ${eventId}
          and cancelled_at is null
          and counts_attendance
          and ends_at <= now()
      ),
      tally as (
        select
          u.id as user_id,
          u.name,
          count(h.id)::int as held,
          count(*) filter (
            where
              a.status = 'present'
          )::int as present,
          count(*) filter (
            where
              a.status = 'late'
          )::int as late,
          count(*) filter (
            where
              a.status = 'excused'
          )::int as excused,
          count(*) filter (
            where
              h.id is not null
              and (
                a.status = 'absent'
                or a.status is null
              )
          )::int as absent
        from
          role_assignments ra
          join users u on u.id = ra.user_id
          left join held h on true
          left join attendance a on a.training_id = h.id
          and a.user_id = u.id
        where
          ra.event_id = ${eventId}
          and ra.role = 'participant' ${userId ? sql`and u.id = ${userId}` : sql``}
        group by
          u.id,
          u.name
      )
    select
      *,
      (100.0 * (present + late * ${r.latePercent}::float8 / 100 + ${r.excused === "count" ? sql`excused` : sql`0`}) / nullif(held - ${r.excused === "exclude" ? sql`excused` : sql`0`}, 0))::float8 as ratio
    from
      tally
    order by
      name
  `);
  return { rows, threshold: r.threshold };
}
export async function attendanceReport(actor: Actor | null, eventId: string) {
  authorize(actor, "event.member", eventId);
  // Katılımcı yalnızca kendi durumunu görür.
  const all = can(actor, "attendance.manage", eventId);
  return { ...(await summarize(db(), eventId, all ? undefined : actor.id)), all };
}

/** Biten her eğitim için yok yazılanları ve eşiğin altına düşenleri bir kez uyarır. İşçi sürecinden çağrılır. */
export async function warnAbsences() {
  const ended = await db().select().from(trainings).where(sql`
      ends_at between now() - interval '2 days' and now() - interval '15 minutes'
      and cancelled_at is null
      and counts_attendance
      and event_id in (
        select
          id
        from
          events
        where
          status = 'published'
      )
    `);
  let sent = 0;
  for (const t of ended) {
    const { rows } = await db().execute<{
      user_id: string;
    }>(sql`
      select
        ra.user_id
      from
        role_assignments ra
        left join attendance a on a.training_id = ${t.id}
        and a.user_id = ra.user_id
      where
        ra.event_id = ${t.eventId}
        and ra.role = 'participant'
        and coalesce(a.status, 'absent') = 'absent'
    `);
    if (!rows.length) continue;
    const { rows: summary, threshold } = await summarize(db(), t.eventId);
    const low = new Set(summary.filter((s) => s.ratio !== null && s.ratio < threshold).map((s) => s.user_id));
    for (const group of [true, false]) {
      const ids = rows.map((r) => r.user_id).filter((id) => low.has(id) === group);
      sent += await notify(db(), ids, {
        eventId: t.eventId,
        href: `/panel/etkinlikler/${t.eventId}/yoklama`,
        email: group,
        dedupeKey: `yok:${t.id}`,
        title: group ? "Devam koşulunun altına düştünüz" : `Yoklamada yoksunuz: ${t.title}`,
        body: group
          ? `${t.title} eğitiminde yok yazıldınız. Devam oranınız %${threshold} eşiğinin altında. Hata olduğunu düşünüyorsanız organizatöre yazın.`
          : "Hata olduğunu düşünüyorsanız organizatöre yazın.",
      });
    }
  }
  return sent;
}
