import { and, asc, desc, eq, gt, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { formatDateTime, parseLocal } from "@/lib/dates";
import { authorize, can, type Actor } from "@/server/auth/permissions";
import { db, type Executor, type Tx } from "@/server/db";
import {
  attendance,
  attendanceCodes,
  events,
  files,
  payEntries,
  roleAssignments,
  trainingAnswers,
  trainingFeedback,
  trainingMaterials,
  trainingQuestions,
  trainings,
  trainingStaff,
  users,
} from "@/server/db/schema";
import { AppError } from "@/server/errors";
import { audit } from "./audit";
import { attachFile, deleteRecord } from "./files";
import { membersWith, notify } from "./notifications";

export type Training = typeof trainings.$inferSelect;
const text = (max: number, message = "Bu alanı doldurun.") =>
  z.string().trim().min(1, message).max(max, `En fazla ${max} karakter.`);
const when = z
  .string()
  .transform(
    (v, ctx) =>
      parseLocal(v) ?? (ctx.addIssue({ code: "custom", message: "Geçerli bir tarih ve saat seçin." }), z.NEVER),
  );
const missing = () => new AppError("NOT_FOUND", "Eğitim bulunamadı.");

/** Arşivlenmiş etkinliğin alt kayıtları da değişmez; bütün yazma işlemleri buradan geçer. */
export async function writableEvent(tx: Tx, eventId: string, lock: "share" | "update" = "share") {
  const [event] = await tx.select().from(events).where(eq(events.id, eventId)).for(lock);
  if (!event) throw new AppError("NOT_FOUND", "Etkinlik bulunamadı.");
  if (event.status === "archived") throw new AppError("CONFLICT", "Arşivlenen etkinlik değiştirilemez.");
  return event;
}

export async function findTraining(actor: Actor | null, id: string) {
  const [row] = z.uuid().safeParse(id).success ? await db().select().from(trainings).where(eq(trainings.id, id)) : [];
  if (!row || !can(actor, "event.member", row.eventId)) throw missing();
  return row;
}
/** Organizatör her eğitimi, eğitmen yalnızca görevli olduğu eğitimi yönetir. */
export async function canTeach(actor: Actor, training: Training) {
  if (can(actor, "training.manage", training.eventId)) return true;
  return (
    (await db().$count(
      trainingStaff,
      and(eq(trainingStaff.trainingId, training.id), eq(trainingStaff.userId, actor.id)),
    )) > 0
  );
}
async function teachable(actor: Actor | null, id: string) {
  const training = await findTraining(actor, id);
  if (!(await canTeach(actor!, training))) throw new AppError("FORBIDDEN", "Bu eğitimde görevli değilsiniz.");
  return training;
}

export async function listTrainings(actor: Actor | null, eventId: string) {
  authorize(actor, "event.member", eventId);
  return publicProgramme(eventId, true);
}
/** Herkese açık eğitim programı: ad, saat, yer ve eğitmen adları. */
export async function publicProgramme(eventId: string, withCancelled = false) {
  const rows = await db()
    .select()
    .from(trainings)
    .where(and(eq(trainings.eventId, eventId), withCancelled ? undefined : isNull(trainings.cancelledAt)))
    .orderBy(asc(trainings.startsAt));
  const staff = rows.length
    ? await db()
        .select({
          trainingId: trainingStaff.trainingId,
          userId: trainingStaff.userId,
          role: trainingStaff.role,
          name: users.name,
        })
        .from(trainingStaff)
        .innerJoin(users, eq(users.id, trainingStaff.userId))
        .where(
          inArray(
            trainingStaff.trainingId,
            rows.map((r) => r.id),
          ),
        )
        .orderBy(asc(trainingStaff.role), asc(users.name))
    : [];
  return rows.map((r) => ({ ...r, staff: staff.filter((s) => s.trainingId === r.id) }));
}
export async function teachingPool(actor: Actor | null, eventId: string) {
  authorize(actor, "training.manage", eventId);
  return db()
    .select({ userId: users.id, name: users.name, role: roleAssignments.role })
    .from(roleAssignments)
    .innerJoin(users, eq(users.id, roleAssignments.userId))
    .where(and(eq(roleAssignments.eventId, eventId), inArray(roleAssignments.role, ["instructor", "assistant"])))
    .orderBy(asc(users.name));
}

const trainingSchema = z
  .object({
    title: text(120, "Eğitimin adını yazın."),
    description: z.string().trim().max(4000).default(""),
    location: text(200, "Yeri yazın."),
    startsAt: when,
    endsAt: when,
    countsAttendance: z.boolean(),
    staff: z.array(z.string().regex(/^(instructor|assistant):[0-9a-f-]{36}$/)).max(20),
  })
  .refine((v) => v.startsAt < v.endsAt, { path: ["endsAt"], message: "Bitiş, başlangıçtan sonra olmalı." })
  .refine((v) => v.endsAt.getTime() - v.startsAt.getTime() <= 86_400_000, {
    path: ["endsAt"],
    message: "Bir oturum en fazla 24 saat sürebilir.",
  })
  .refine((v) => new Set(v.staff.map((s) => s.split(":")[1])).size === v.staff.length, {
    path: ["staff"],
    message: "Aynı kişi bir eğitimde tek görev alabilir.",
  });

async function audience(tx: Executor, training: { id: string; eventId: string }) {
  const staff = await tx
    .select({ id: trainingStaff.userId })
    .from(trainingStaff)
    .where(eq(trainingStaff.trainingId, training.id));
  return [...(await membersWith(tx, training.eventId, ["participant"])), ...staff.map((s) => s.id)];
}

export async function saveTraining(actor: Actor | null, eventId: string, id: string | null, input: unknown) {
  authorize(actor, "training.manage", eventId);
  const { staff, ...data } = trainingSchema.parse(input);
  return db().transaction(async (tx) => {
    const event = await writableEvent(tx, eventId);
    const wanted = staff.map((s) => s.split(":") as ["instructor" | "assistant", string]);
    for (const [role, userId] of wanted)
      if (
        !(await tx.$count(
          roleAssignments,
          and(eq(roleAssignments.eventId, eventId), eq(roleAssignments.userId, userId), eq(roleAssignments.role, role)),
        ))
      )
        throw new AppError("INVALID", "Seçilen kişi bu etkinlikte o görevde değil.", {
          staff: "Önce etkinlik ekibine ekleyin.",
        });
    let before: Training | undefined,
      trainingId = id;
    if (id) {
      [before] = await tx
        .select()
        .from(trainings)
        .where(and(eq(trainings.id, id), eq(trainings.eventId, eventId)))
        .for("update");
      if (!before) throw missing();
      if (before.cancelledAt) throw new AppError("CONFLICT", "İptal edilen eğitim değiştirilemez.");
      await tx
        .update(trainings)
        .set({ ...data, updatedAt: new Date() })
        .where(eq(trainings.id, id));
    } else {
      const [row] = await tx
        .insert(trainings)
        .values({ ...data, eventId })
        .returning();
      trainingId = row!.id;
    }
    const current = await tx.select().from(trainingStaff).where(eq(trainingStaff.trainingId, trainingId!));
    const removed = current.filter((c) => !wanted.some(([role, userId]) => role === c.role && userId === c.userId));
    if (removed.length) {
      // Hakedişi doğmuş görev silinirse ödeme kaydı dayanaksız kalır.
      if (
        await tx.$count(
          payEntries,
          and(
            eq(payEntries.trainingId, trainingId!),
            inArray(
              payEntries.userId,
              removed.map((r) => r.userId),
            ),
          ),
        )
      )
        throw new AppError("CONFLICT", "Süre kaydı girilmiş eğitmen bu eğitimden çıkarılamaz.");
      await tx.delete(trainingStaff).where(
        inArray(
          trainingStaff.id,
          removed.map((r) => r.id),
        ),
      );
    }
    const added = wanted.filter(([role, userId]) => !current.some((c) => role === c.role && userId === c.userId));
    if (added.length)
      await tx.insert(trainingStaff).values(added.map(([role, userId]) => ({ trainingId: trainingId!, role, userId })));

    const href = `/panel/etkinlikler/${eventId}/egitimler/${trainingId}`;
    if (event.status === "published") {
      const moved =
        before &&
        (+before.startsAt !== +data.startsAt || +before.endsAt !== +data.endsAt || before.location !== data.location);
      if (moved)
        await notify(tx, await audience(tx, { id: trainingId!, eventId }), {
          eventId,
          href,
          email: true,
          title: `Program değişti: ${data.title}`,
          body: `${data.title} artık ${formatDateTime(data.startsAt)} tarihinde, ${data.location} konumunda.`,
        });
      else if (!before)
        await notify(tx, await audience(tx, { id: trainingId!, eventId }), {
          eventId,
          href,
          title: `Yeni eğitim: ${data.title}`,
          body: `${formatDateTime(data.startsAt)}, ${data.location}`,
        });
    }
    await audit(tx, {
      actorId: actor.id,
      action: before ? "training.updated" : "training.created",
      entityType: "training",
      entityId: trainingId!,
      eventId,
      data: { title: data.title },
    });
    return trainingId!;
  });
}

export async function cancelTraining(actor: Actor | null, id: string, input: unknown) {
  const training = await findTraining(actor, id);
  authorize(actor, "training.manage", training.eventId);
  const { reason } = z.object({ reason: text(300, "İptal nedenini yazın.") }).parse(input);
  await db().transaction(async (tx) => {
    await writableEvent(tx, training.eventId);
    if (await tx.$count(payEntries, eq(payEntries.trainingId, id)))
      throw new AppError("CONFLICT", "Süre kaydı girilmiş eğitim iptal edilemez.");
    const done = await tx
      .update(trainings)
      .set({ cancelledAt: new Date(), cancelReason: reason })
      .where(and(eq(trainings.id, id), isNull(trainings.cancelledAt)))
      .returning();
    if (!done.length) throw new AppError("CONFLICT", "Bu eğitim zaten iptal edilmiş.");
    await tx
      .update(attendanceCodes)
      .set({ expiresAt: new Date() })
      .where(and(eq(attendanceCodes.trainingId, id), gt(attendanceCodes.expiresAt, new Date())));
    await notify(tx, await audience(tx, training), {
      eventId: training.eventId,
      href: `/panel/etkinlikler/${training.eventId}/egitimler/${id}`,
      email: true,
      title: `Eğitim iptal edildi: ${training.title}`,
      body: reason,
    });
    await audit(tx, {
      actorId: actor.id,
      action: "training.cancelled",
      entityType: "training",
      entityId: id,
      eventId: training.eventId,
      data: { reason },
    });
  });
}

export async function getTraining(actor: Actor | null, id: string) {
  const training = await findTraining(actor, id);
  const teach = await canTeach(actor!, training);
  const [staff, materials, questions, feedback, mine] = await Promise.all([
    db()
      .select({ userId: trainingStaff.userId, role: trainingStaff.role, name: users.name })
      .from(trainingStaff)
      .innerJoin(users, eq(users.id, trainingStaff.userId))
      .where(eq(trainingStaff.trainingId, id))
      .orderBy(asc(trainingStaff.role), asc(users.name)),
    db()
      .select({
        id: trainingMaterials.id,
        kind: trainingMaterials.kind,
        title: trainingMaterials.title,
        body: trainingMaterials.body,
        url: trainingMaterials.url,
        fileId: trainingMaterials.fileId,
        authorId: trainingMaterials.authorId,
        author: users.name,
        fileName: files.originalName,
        size: files.size,
        fileKind: files.kind,
      })
      .from(trainingMaterials)
      .innerJoin(users, eq(users.id, trainingMaterials.authorId))
      .leftJoin(files, eq(files.id, trainingMaterials.fileId))
      .where(eq(trainingMaterials.trainingId, id))
      .orderBy(asc(trainingMaterials.createdAt)),
    db()
      .select({
        id: trainingQuestions.id,
        body: trainingQuestions.body,
        author: users.name,
        createdAt: trainingQuestions.createdAt,
      })
      .from(trainingQuestions)
      .innerJoin(users, eq(users.id, trainingQuestions.userId))
      .where(eq(trainingQuestions.trainingId, id))
      .orderBy(desc(trainingQuestions.createdAt))
      .limit(100),
    // Değerlendirmeyi yazanın adı eğitmene gösterilmez.
    db()
      .select({ userId: trainingFeedback.userId, rating: trainingFeedback.rating, comment: trainingFeedback.comment })
      .from(trainingFeedback)
      .where(eq(trainingFeedback.trainingId, id)),
    db()
      .select({ status: attendance.status })
      .from(attendance)
      .where(and(eq(attendance.trainingId, id), eq(attendance.userId, actor!.id))),
  ]);
  const answers = questions.length
    ? await db()
        .select({
          questionId: trainingAnswers.questionId,
          body: trainingAnswers.body,
          author: users.name,
          createdAt: trainingAnswers.createdAt,
        })
        .from(trainingAnswers)
        .innerJoin(users, eq(users.id, trainingAnswers.userId))
        .where(
          inArray(
            trainingAnswers.questionId,
            questions.map((q) => q.id),
          ),
        )
        .orderBy(asc(trainingAnswers.createdAt))
    : [];
  const isParticipant = actor!.roles.some((r) => r.role === "participant" && r.eventId === training.eventId);
  return {
    training,
    staff,
    materials,
    teach,
    isParticipant,
    myStatus: mine[0]?.status ?? null,
    questions: questions.map((q) => ({ ...q, answers: answers.filter((a) => a.questionId === q.id) })),
    feedback: teach
      ? {
          count: feedback.length,
          average: feedback.length ? feedback.reduce((s, f) => s + f.rating, 0) / feedback.length : null,
          comments: feedback.filter((f) => f.comment).map((f) => ({ rating: f.rating, comment: f.comment })),
        }
      : null,
    myFeedback: feedback.find((f) => f.userId === actor!.id) ?? null,
  };
}

const link = z
  .string()
  .trim()
  .max(500)
  .regex(/^https:\/\/[^\s"'<>]+$/, "Adres https:// ile başlamalı.");
export async function addMaterial(actor: Actor | null, trainingId: string, input: unknown) {
  const training = await teachable(actor, trainingId);
  const data = z
    .discriminatedUnion("kind", [
      z.object({ kind: z.literal("note"), title: text(150, "Başlık yazın."), body: text(20_000, "Notu yazın.") }),
      z.object({ kind: z.literal("link"), title: text(150, "Başlık yazın."), url: link }),
      z.object({
        kind: z.literal("file"),
        title: text(150, "Başlık yazın."),
        fileId: z.uuid("Dosya seçin."),
        fileKind: z.enum(["document", "video"]),
      }),
    ])
    .parse(input);
  await db().transaction(async (tx) => {
    await writableEvent(tx, training.eventId);
    if (data.kind === "file")
      await attachFile(tx, actor!, data.fileId, data.fileKind, { scope: "event", eventId: training.eventId });
    await tx.insert(trainingMaterials).values({
      trainingId,
      authorId: actor!.id,
      kind: data.kind,
      title: data.title,
      body: data.kind === "note" ? data.body : "",
      url: data.kind === "link" ? data.url : null,
      fileId: data.kind === "file" ? data.fileId : null,
    });
    await notify(tx, await membersWith(tx, training.eventId, ["participant"]), {
      eventId: training.eventId,
      href: `/panel/etkinlikler/${training.eventId}/egitimler/${trainingId}`,
      title: `Yeni materyal: ${data.title}`,
      body: training.title,
    });
  });
}
export async function removeMaterial(actor: Actor | null, id: string) {
  const [row] = z.uuid().safeParse(id).success
    ? await db().select().from(trainingMaterials).where(eq(trainingMaterials.id, id))
    : [];
  if (!row) throw new AppError("NOT_FOUND", "Materyal bulunamadı.");
  const training = await teachable(actor, row.trainingId);
  if (row.authorId !== actor!.id) authorize(actor, "training.manage", training.eventId);
  const cleanup = await db().transaction(async (tx) => {
    await writableEvent(tx, training.eventId);
    await tx.delete(trainingMaterials).where(eq(trainingMaterials.id, id));
    return row.fileId ? deleteRecord(tx, row.fileId) : null;
  });
  await cleanup?.();
}

export async function askQuestion(actor: Actor | null, trainingId: string, input: unknown) {
  const training = await findTraining(actor, trainingId);
  const { body } = z.object({ body: text(1000, "Sorunuzu yazın.") }).parse(input);
  await db().transaction(async (tx) => {
    await writableEvent(tx, training.eventId);
    await tx.insert(trainingQuestions).values({ trainingId, userId: actor!.id, body });
    const staff = await tx
      .select({ id: trainingStaff.userId })
      .from(trainingStaff)
      .where(eq(trainingStaff.trainingId, trainingId));
    await notify(
      tx,
      staff.map((s) => s.id).filter((s) => s !== actor!.id),
      {
        eventId: training.eventId,
        href: `/panel/etkinlikler/${training.eventId}/egitimler/${trainingId}`,
        title: `Yeni soru: ${training.title}`,
        body: body.slice(0, 140),
      },
    );
  });
}
export async function answerQuestion(actor: Actor | null, questionId: string, input: unknown) {
  const [question] = z.uuid().safeParse(questionId).success
    ? await db().select().from(trainingQuestions).where(eq(trainingQuestions.id, questionId))
    : [];
  if (!question) throw new AppError("NOT_FOUND", "Soru bulunamadı.");
  const training = await teachable(actor, question.trainingId);
  const { body } = z.object({ body: text(2000, "Yanıtı yazın.") }).parse(input);
  await db().transaction(async (tx) => {
    await writableEvent(tx, training.eventId);
    await tx.insert(trainingAnswers).values({ questionId, userId: actor!.id, body });
    await notify(tx, [question.userId], {
      eventId: training.eventId,
      href: `/panel/etkinlikler/${training.eventId}/egitimler/${training.id}`,
      title: "Sorunuz yanıtlandı",
      body: body.slice(0, 140),
    });
  });
}
export async function giveFeedback(actor: Actor | null, trainingId: string, input: unknown) {
  const training = await findTraining(actor, trainingId);
  if (!actor!.roles.some((r) => r.role === "participant" && r.eventId === training.eventId))
    throw new AppError("FORBIDDEN", "Yalnızca katılımcılar değerlendirebilir.");
  if (training.endsAt > new Date() || training.cancelledAt)
    throw new AppError("CONFLICT", "Eğitim bitince değerlendirebilirsiniz.");
  const data = z
    .object({
      rating: z.coerce.number("Puan seçin.").int().min(1, "Puan seçin.").max(5),
      comment: z.string().trim().max(1000).default(""),
    })
    .parse(input);
  await db().transaction(async (tx) => {
    await writableEvent(tx, training.eventId);
    await tx
      .insert(trainingFeedback)
      .values({ trainingId, userId: actor!.id, ...data })
      .onConflictDoUpdate({ target: [trainingFeedback.trainingId, trainingFeedback.userId], set: data });
  });
}
