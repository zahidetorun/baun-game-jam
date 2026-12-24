import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { createHash } from "node:crypto";
import { z } from "zod";
import {
  APPLICATION_STATUS,
  CATEGORY_LABELS,
  CHECK_LABELS,
  type ApplicationStatus,
  type Category,
} from "@/lib/application";
import { authorize, type Actor } from "@/server/auth/permissions";
import { db, type Executor, type Tx } from "@/server/db";
import {
  applications,
  departments,
  evaluationCriteria,
  events,
  faculties,
  files,
  reviews,
  reviewScores,
  users,
} from "@/server/db/schema";
import { AppError } from "@/server/errors";
import { loadSettings } from "./application-settings";
import { audit } from "./audit";
import { readStored } from "./files";
import { fillFromWaitlist, freeSeats, invite, lockActiveEvent, type ApplicationRow } from "./invitations";
import { sameStudent } from "./privacy";
import { sendTemplate } from "./templates";

export type RankedRow = {
  id: string;
  name: string;
  email: string;
  student_no: string;
  category: Category;
  class_year: number;
  gpa: number;
  status: ApplicationStatus;
  student_check: keyof typeof CHECK_LABELS;
  department: string;
  department_id: string;
  faculty: string;
  reapplicant: boolean;
  priority: boolean;
  reviews: number;
  mine: boolean;
  base: number | null;
  total: number | null;
  rank: number;
  waitlist_rank: number | null;
};

/**
 * Puan = değerlendirmelerin ağırlıklı ortalaması (0–100) + sınıf önceliği + tekrar başvuru önceliği.
 * Eşitlikte sırasıyla not ortalaması ve başvuru zamanı belirler.
 */
const ranked = (eventId: string, viewerId: string) => sql`
  with
    per_review as (
      select
        r.application_id,
        r.reviewer_id,
        sum(s.score::float8 / c.max_score * c.weight) as points
      from
        reviews r
        join review_scores s on s.review_id = r.id
        join evaluation_criteria c on c.id = s.criterion_id
      where
        c.event_id = ${eventId}
      group by
        r.id
    ),
    scored as (
      select
        application_id,
        avg(points) as base,
        count(*)::int as reviews,
        bool_or(reviewer_id = ${viewerId}) as mine
      from
        per_review
      group by
        application_id
    ),
    candidates as (
      select
        a.id,
        a.name,
        a.email,
        a.student_no,
        a.category,
        a.class_year,
        a.gpa::float8 as gpa,
        a.status,
        a.student_check,
        a.waitlist_rank,
        a.created_at,
        d.name as department,
        d.id as department_id,
        f.name as faculty,
        coalesce(s.reviews, 0) as reviews,
        coalesce(s.mine, false) as mine,
        s.base,
        cfg.config -> 'priorityYears' @> to_jsonb(a.class_year) as priority,
        exists (
          select
            1
          from
            applications p
            join events pe on pe.id = p.event_id
          where
            ${sameStudent()}
            and p.status = 'rejected'
            and pe.year < e.year
        ) as reapplicant,
        cfg.config
      from
        applications a
        join events e on e.id = a.event_id
        join application_settings cfg on cfg.event_id = e.id
        join departments d on d.id = a.department_id
        join faculties f on f.id = d.faculty_id
        left join scored s on s.application_id = a.id
      where
        a.event_id = ${eventId}
    ),
    totals as (
      select
        *,
        base + case
          when priority then (config ->> 'priorityBonus')::float8
          else 0
        end + case
          when reapplicant then (config ->> 'reapplicantBonus')::float8
          else 0
        end as total
      from
        candidates
    ),
    ranked as (
      select
        id,
        name,
        email,
        student_no,
        category,
        class_year,
        gpa,
        status,
        student_check,
        waitlist_rank,
        created_at,
        department,
        department_id,
        faculty,
        reviews,
        mine,
        base,
        priority,
        reapplicant,
        total,
        row_number() over (
          partition by
            category
          order by
            total desc nulls last,
            gpa desc,
            created_at,
            id
        )::int as rank
      from
        totals
    )
`;

const filterSchema = z.object({
  q: z.string().trim().max(100).catch(""),
  category: z.enum(["programmer", "designer"]).optional().catch(undefined),
  status: z
    .enum(Object.keys(APPLICATION_STATUS) as [ApplicationStatus, ...ApplicationStatus[]])
    .optional()
    .catch(undefined),
  check: z.enum(["pending", "verified", "rejected"]).optional().catch(undefined),
  year: z.coerce.number().int().min(1).max(6).optional().catch(undefined),
  department: z.uuid().optional().catch(undefined),
  reapplicant: z.literal("1").optional().catch(undefined),
  sort: z.enum(["rank", "name", "gpa", "date"]).catch("rank"),
  page: z.number().int().min(1).catch(1),
});
export type ApplicationFilters = z.input<typeof filterSchema>;
// Sıralama ifadesi kullanıcı girdisinden değil bu sabit listeden gelir.
const SORTS = { rank: sql`category, rank`, name: sql`name`, gpa: sql`gpa desc`, date: sql`created_at desc` };

export async function listApplications(actor: Actor | null, eventId: string, input: unknown, pageSize = 25) {
  authorize(actor, "application.review", eventId);
  const f = filterSchema.parse(input);
  const like = `%${f.q.replace(/[\\%_]/g, "\\$&")}%`;
  const where = sql.join(
    [
      sql`true`,
      ...(f.q ? [sql`(name ilike ${like} or email ilike ${like} or student_no ilike ${like})`] : []),
      ...(f.category ? [sql`category = ${f.category}`] : []),
      ...(f.status ? [sql`status = ${f.status}`] : []),
      ...(f.check ? [sql`student_check = ${f.check}`] : []),
      ...(f.year ? [sql`class_year = ${f.year}`] : []),
      ...(f.department ? [sql`department_id = ${f.department}`] : []),
      ...(f.reapplicant ? [sql`reapplicant`] : []),
    ],
    sql` and `,
  );
  const { rows } = await db().execute<RankedRow & { full_count: number }>(sql`
    ${ranked(eventId, actor.id)}
    select
      *,
      count(*) over ()::int as full_count
    from
      ranked
    where
      ${where}
    order by
      ${SORTS[f.sort]},
      id
    limit
      ${pageSize}
    offset
      ${(f.page - 1) * pageSize}
  `);
  return {
    // Kendi puanını vermeyen organizatör ortalamayı görmez; değerlendirmeler bağımsız kalır.
    rows: rows.map((r) => (r.mine || r.status !== "submitted" ? r : { ...r, base: null, total: null })),
    total: rows[0]?.full_count ?? 0,
    pageSize,
  };
}

export async function applicationStats(actor: Actor | null, eventId: string) {
  authorize(actor, "application.review", eventId);
  const { rows } = await db().execute<{
    category: Category;
    total: number;
    pending_check: number;
    seated: number;
    waitlisted: number;
  }>(sql`
    select
      category,
      count(*)::int as total,
      count(*) filter (
        where
          student_check = 'pending'
      )::int as pending_check,
      count(*) filter (
        where
          status in ('accepted', 'confirmed')
      )::int as seated,
      count(*) filter (
        where
          status = 'waitlisted'
      )::int as waitlisted
    from
      applications
    where
      event_id = ${eventId}
    group by
      category
  `);
  return rows;
}

/** Etkinlik kimliği satırdan okunur: yetki, adresteki etkinliğe göre değil başvurunun gerçek etkinliğine göre verilir. */
async function findFor(actor: Actor | null, id: string, permission: "application.review" | "application.decide") {
  const [app] = z.uuid().safeParse(id).success
    ? await db().select().from(applications).where(eq(applications.id, id))
    : [];
  if (!app) throw new AppError("NOT_FOUND", "Başvuru bulunamadı.");
  authorize(actor, permission, app.eventId);
  return app;
}

export async function getApplication(actor: Actor | null, id: string) {
  const app = await findFor(actor, id, "application.review");
  const [[place], { config, criteria }, reviewRows, [file]] = await Promise.all([
    db()
      .select({ department: departments.name, faculty: faculties.name })
      .from(departments)
      .innerJoin(faculties, eq(faculties.id, departments.facultyId))
      .where(eq(departments.id, app.departmentId)),
    loadSettings(db(), app.eventId),
    db()
      .select({
        id: reviews.id,
        reviewerId: reviews.reviewerId,
        reviewer: users.name,
        note: reviews.privateNote,
        updatedAt: reviews.updatedAt,
        criterionId: reviewScores.criterionId,
        score: reviewScores.score,
      })
      .from(reviews)
      .innerJoin(users, eq(users.id, reviews.reviewerId))
      .innerJoin(reviewScores, eq(reviewScores.reviewId, reviews.id))
      .where(eq(reviews.applicationId, id)),
    app.transcriptId
      ? db().select({ size: files.size }).from(files).where(eq(files.id, app.transcriptId))
      : Promise.resolve([]),
  ]);
  const { rows: history } = await db().execute<{ event: string; year: number; status: ApplicationStatus }>(sql`
    select
      e.name as event,
      e.year,
      p.status
    from
      applications a
      join applications p on ${sameStudent()}
      join events e on e.id = p.event_id
    where
      a.id = ${id}
      and p.id <> a.id
      and p.status <> 'submitted'
    order by
      e.year desc
  `);
  const byReviewer = new Map<
    string,
    { reviewer: string; note: string; updatedAt: Date; mine: boolean; scores: Record<string, number> }
  >();
  for (const r of reviewRows) {
    const mine = r.reviewerId === actor!.id;
    const entry = byReviewer.get(r.reviewerId) ?? {
      reviewer: r.reviewer,
      note: mine ? r.note : "",
      updatedAt: r.updatedAt,
      mine,
      scores: {},
    };
    entry.scores[r.criterionId] = r.score;
    byReviewer.set(r.reviewerId, entry);
  }
  const all = [...byReviewer.values()],
    own = all.find((r) => r.mine) ?? null;
  const revealed = !!own || app.status !== "submitted";
  return {
    app,
    ...place!,
    config,
    criteria,
    history,
    own,
    others: revealed ? all.filter((r) => !r.mine) : [],
    hiddenReviews: revealed ? 0 : all.length,
    transcriptSize: file?.size ?? null,
  };
}

export async function readTranscript(actor: Actor | null, id: string) {
  const app = await findFor(actor, id, "application.review");
  if (!app.transcriptId) throw new AppError("NOT_FOUND", "Transkript bulunamadı.");
  const stored = await readStored(app.transcriptId);
  await audit(db(), {
    actorId: actor!.id,
    action: "transcript.viewed",
    entityType: "application",
    entityId: id,
    eventId: app.eventId,
  });
  return stored;
}

export async function saveReview(actor: Actor | null, id: string, input: unknown) {
  const app = await findFor(actor, id, "application.review");
  const criteria = await db().select().from(evaluationCriteria).where(eq(evaluationCriteria.eventId, app.eventId));
  const { scores, note } = z
    .object({
      scores: z.object(
        Object.fromEntries(
          criteria.map((c) => [
            c.id,
            z
              .string("Puan verin.")
              .trim()
              .regex(/^\d+$/, "Tam sayı yazın.")
              .transform(Number)
              .refine((n) => n <= c.maxScore, `0 ile ${c.maxScore} arasında yazın.`),
          ]),
        ),
      ),
      note: z.string().trim().max(2000, "En fazla 2000 karakter.").default(""),
    })
    .parse(input);
  await db().transaction(async (tx) => {
    // Başvuru kilidi: karar verilirken araya yeni puan giremez.
    const [current] = await tx
      .select({ status: applications.status })
      .from(applications)
      .where(eq(applications.id, id))
      .for("update");
    if (current?.status !== "submitted") throw new AppError("CONFLICT", "Sonuçlanan başvurunun puanı değiştirilemez.");
    const [review] = await tx
      .insert(reviews)
      .values({ applicationId: id, reviewerId: actor!.id, privateNote: note })
      .onConflictDoUpdate({
        target: [reviews.applicationId, reviews.reviewerId],
        set: { privateNote: note, updatedAt: new Date() },
      })
      .returning({ id: reviews.id });
    await tx
      .insert(reviewScores)
      .values(
        Object.entries(scores).map(([criterionId, score]) => ({
          reviewId: review!.id,
          criterionId,
          score: score as number,
        })),
      )
      .onConflictDoUpdate({
        target: [reviewScores.reviewId, reviewScores.criterionId],
        set: { score: sql`excluded.score` },
      });
    await audit(tx, {
      actorId: actor!.id,
      action: "application.reviewed",
      entityType: "application",
      entityId: id,
      eventId: app.eventId,
    });
  });
}

export async function setStudentCheck(actor: Actor | null, id: string, input: unknown) {
  const app = await findFor(actor, id, "application.review");
  const { check } = z.object({ check: z.enum(["pending", "verified", "rejected"]) }).parse({ check: input });
  await db().transaction(async (tx) => {
    const done = await tx
      .update(applications)
      .set({ studentCheck: check })
      .where(and(eq(applications.id, id), eq(applications.status, "submitted")))
      .returning({ id: applications.id });
    if (!done.length) throw new AppError("CONFLICT", "Sonuçlanan başvuruda öğrencilik kontrolü değiştirilemez.");
    await audit(tx, {
      actorId: actor!.id,
      action: "application.student_check",
      entityType: "application",
      entityId: id,
      eventId: app.eventId,
      data: { check },
    });
  });
}

// ───────────── Kararlar ─────────────

function assertClosed(event: { applicationEnd: Date | null }) {
  if (!event.applicationEnd || event.applicationEnd > new Date())
    throw new AppError("CONFLICT", "Kararlar başvuru süresi bittikten sonra verilebilir.");
}

type Plan = {
  accept: RankedRow[];
  waitlist: RankedRow[];
  reject: RankedRow[];
  notReady: RankedRow[];
  fingerprint: string;
};

async function plan(
  tx: Tx,
  event: Parameters<typeof freeSeats>[1],
  actorId: string,
  waitlistSize: number,
): Promise<Plan> {
  const { config } = await loadSettings(tx, event.id);
  const { rows } = await tx.execute<RankedRow>(
    sql`${ranked(event.id, actorId)} select * from ranked where status = 'submitted' order by category, rank`,
  );
  const result: Omit<Plan, "fingerprint"> = { accept: [], waitlist: [], reject: [], notReady: [] };
  for (const category of ["programmer", "designer"] as const) {
    const seats = Math.max(0, await freeSeats(tx, event, category));
    let placed = 0;
    for (const row of rows.filter((r) => r.category === category)) {
      if (row.student_check === "rejected") result.reject.push(row);
      else if (row.student_check === "pending" || row.reviews < config.minReviews) result.notReady.push(row);
      else {
        (placed < seats ? result.accept : placed < seats + waitlistSize ? result.waitlist : result.reject).push(row);
        placed++;
      }
    }
  }
  const ids = (list: RankedRow[]) => list.map((r) => r.id).join();
  return {
    ...result,
    fingerprint: createHash("sha256")
      .update([result.accept, result.waitlist, result.reject].map(ids).join("|"))
      .digest("hex"),
  };
}
const waitlistSizeField = z.coerce.number("Sayı yazın.").int().min(0, "Negatif olamaz.").max(200, "En fazla 200.");

export async function previewSelection(actor: Actor | null, eventId: string, size: unknown) {
  authorize(actor, "application.decide", eventId);
  const waitlistSize = waitlistSizeField.catch(5).parse(size);
  return db().transaction(async (tx) => {
    const [event] = await tx.select().from(events).where(eq(events.id, eventId));
    if (!event) throw new AppError("NOT_FOUND", "Etkinlik bulunamadı.");
    return {
      ...(await plan(tx, event, actor.id, waitlistSize)),
      waitlistSize,
      closed: !!event.applicationEnd && event.applicationEnd <= new Date() && event.status === "published",
    };
  });
}

async function nextWaitlistRank(tx: Executor, eventId: string, category: Category) {
  const { rows } = await tx.execute<{ n: number }>(
    sql`
      select
        coalesce(max(waitlist_rank), 0)::int + 1 as n
      from
        applications
      where
        event_id = ${eventId}
        and category = ${category}
        and status = 'waitlisted'
    `,
  );
  return rows[0]!.n;
}
async function waitlist(tx: Tx, eventName: string, app: ApplicationRow, actorId: string, reason: string | null) {
  const rank = await nextWaitlistRank(tx, app.eventId, app.category);
  await tx
    .update(applications)
    .set({ status: "waitlisted", waitlistRank: rank, decidedAt: new Date(), decisionReason: reason })
    .where(eq(applications.id, app.id));
  await sendTemplate(
    tx,
    "waitlisted",
    app.email,
    { ad: app.name, etkinlik: eventName, kategori: CATEGORY_LABELS[app.category], sira: String(rank) },
    { eventId: app.eventId },
  );
  await audit(tx, {
    actorId,
    action: "application.waitlisted",
    entityType: "application",
    entityId: app.id,
    eventId: app.eventId,
    data: { rank, reason },
  });
}
async function reject(tx: Tx, eventName: string, app: ApplicationRow, actorId: string, reason: string | null) {
  await tx
    .update(applications)
    .set({ status: "rejected", waitlistRank: null, decidedAt: new Date(), decisionReason: reason })
    .where(eq(applications.id, app.id));
  await sendTemplate(tx, "rejected", app.email, { ad: app.name, etkinlik: eventName }, { eventId: app.eventId });
  await audit(tx, {
    actorId,
    action: "application.rejected",
    entityType: "application",
    entityId: app.id,
    eventId: app.eventId,
    data: { reason },
  });
}

/** Asil, yedek ve ret listelerini tek transaction'da uygular; ön izlemeden sonra bir şey değiştiyse durur. */
export async function applySelection(actor: Actor | null, eventId: string, input: unknown) {
  authorize(actor, "application.decide", eventId);
  const { waitlistSize, fingerprint } = z
    .object({ waitlistSize: waitlistSizeField, fingerprint: z.string() })
    .parse(input);
  return db().transaction(async (tx) => {
    const event = await lockActiveEvent(tx, eventId);
    assertClosed(event);
    await tx
      .select({ id: applications.id })
      .from(applications)
      .where(and(eq(applications.eventId, eventId), eq(applications.status, "submitted")))
      .orderBy(asc(applications.id))
      .for("update");
    const p = await plan(tx, event, actor.id, waitlistSize);
    if (p.notReady.length)
      throw new AppError("CONFLICT", `${p.notReady.length} başvurunun öğrencilik kontrolü veya puanı eksik.`);
    if (p.fingerprint !== fingerprint)
      throw new AppError(
        "CONFLICT",
        "Ön izlemeden sonra başvurular değişti. Sayfayı yenileyip listeyi yeniden inceleyin.",
      );
    const ids = [...p.accept, ...p.waitlist, ...p.reject].map((r) => r.id);
    if (!ids.length) throw new AppError("CONFLICT", "Karar bekleyen başvuru yok.");
    const apps = new Map(
      (await tx.select().from(applications).where(inArray(applications.id, ids))).map((a) => [a.id, a]),
    );
    for (const r of p.accept) await invite(tx, event, apps.get(r.id)!, actor.id, null);
    for (const r of p.waitlist) await waitlist(tx, event.name, apps.get(r.id)!, actor.id, null);
    for (const r of p.reject)
      await reject(
        tx,
        event.name,
        apps.get(r.id)!,
        actor.id,
        r.student_check === "rejected" ? "Öğrencilik durumu doğrulanamadı." : null,
      );
    return { accepted: p.accept.length, waitlisted: p.waitlist.length, rejected: p.reject.length };
  });
}

const FROM: Record<"accept" | "waitlist" | "reject", ApplicationStatus[]> = {
  accept: ["submitted", "waitlisted", "rejected", "expired"],
  waitlist: ["submitted", "rejected"],
  reject: ["submitted", "waitlisted"],
};
/** Sıralama dışı karar; gerekçe zorunludur ve denetim kaydına yazılır. */
export async function decideManually(actor: Actor | null, id: string, input: unknown) {
  const ref = await findFor(actor, id, "application.decide");
  const { decision, reason } = z
    .object({
      decision: z.enum(["accept", "waitlist", "reject"]),
      reason: z.string().trim().min(10, "Gerekçeyi en az 10 karakterle açıklayın.").max(500),
    })
    .parse(input);
  await db().transaction(async (tx) => {
    const event = await lockActiveEvent(tx, ref.eventId);
    assertClosed(event);
    const [app] = await tx.select().from(applications).where(eq(applications.id, id)).for("update");
    if (!app || !FROM[decision].includes(app.status))
      throw new AppError("CONFLICT", "Başvurunun şu anki durumunda bu karar verilemez.");
    if (decision !== "reject" && app.studentCheck !== "verified")
      throw new AppError("CONFLICT", "Önce öğrencilik durumunu doğrulayın.");
    if (decision === "accept") await invite(tx, event, app, actor!.id, reason);
    else await (decision === "waitlist" ? waitlist : reject)(tx, event.name, app, actor!.id, reason);
  });
}

export async function inviteFromWaitlist(actor: Actor | null, eventId: string) {
  authorize(actor, "application.decide", eventId);
  return db().transaction(async (tx) => {
    const event = await lockActiveEvent(tx, eventId);
    return (
      (await fillFromWaitlist(tx, event, "programmer", actor.id)) +
      (await fillFromWaitlist(tx, event, "designer", actor.id))
    );
  });
}

/** Hücre =, +, -, @ ile başlarsa Excel onu formül sayar; başına kesme işareti konur. */
export const csvCell = (v: unknown) => {
  const s =
    v === null || v === undefined
      ? ""
      : typeof v === "number"
        ? String(Math.round(v * 100) / 100).replace(".", ",")
        : String(v);
  return `"${(/^[=+\-@\t\r]/.test(s) && typeof v !== "number" ? `'${s}` : s).replace(/"/g, '""')}"`;
};
export async function exportCsv(actor: Actor | null, eventId: string) {
  authorize(actor, "application.export", eventId);
  const { rows } = await db().execute<RankedRow>(
    sql`${ranked(eventId, actor.id)} select * from ranked order by category, rank`,
  );
  await audit(db(), {
    actorId: actor.id,
    action: "application.exported",
    entityType: "event",
    entityId: eventId,
    eventId,
    data: { count: rows.length },
  });
  const head = [
    "Kategori",
    "Sıra",
    "Ad soyad",
    "Öğrenci no",
    "E-posta",
    "Birim",
    "Bölüm",
    "Sınıf",
    "GNO",
    "Puan",
    "Öncelikli toplam",
    "Değerlendirme sayısı",
    "Tekrar başvuru",
    "Öğrencilik",
    "Durum",
    "Yedek sırası",
  ];
  const body = rows.map((r) => [
    CATEGORY_LABELS[r.category],
    r.rank,
    r.name,
    ...(r.student_no.startsWith("anon:") ? ["", ""] : [r.student_no, r.email]),
    r.faculty,
    r.department,
    r.class_year,
    r.gpa,
    r.base,
    r.total,
    r.reviews,
    r.reapplicant ? "Evet" : "Hayır",
    CHECK_LABELS[r.student_check],
    APPLICATION_STATUS[r.status],
    r.waitlist_rank,
  ]);
  return "\uFEFF" + [head, ...body].map((line) => line.map(csvCell).join(";")).join("\r\n");
}
