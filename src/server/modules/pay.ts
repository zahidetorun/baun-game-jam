import { and, asc, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { parseLocal } from "@/lib/dates";
import { authorize, can, type Actor } from "@/server/auth/permissions";
import { db, type Executor } from "@/server/db";
import {
  payCorrections,
  payEntries,
  payRates,
  roleAssignments,
  trainings,
  trainingStaff,
  users,
} from "@/server/db/schema";
import { AppError } from "@/server/errors";
import { audit } from "./audit";
import { notify } from "./notifications";
import { findTraining, writableEvent } from "./trainings";

const minutesOf = (t: { startsAt: Date; endsAt: Date }) => Math.round((+t.endsAt - +t.startsAt) / 60_000);
/** Kuruş cinsinden; yarım kuruş yukarı yuvarlanır. */
export const amountFor = (minutes: number, hourly: number) => Math.round((minutes * hourly) / 60);
const money = z
  .string()
  .trim()
  .regex(/^\d{1,7}([.,]\d{1,2})?$/, "Tutarı 1250 veya 1250,50 biçiminde yazın.")
  .transform((v) => Math.round(Number(v.replace(",", ".")) * 100));
const minutesField = z.coerce
  .number("Dakikayı yazın.")
  .int("Tam sayı yazın.")
  .min(0, "Negatif olamaz.")
  .max(1440, "En fazla 1440 dakika.");

export async function setRate(actor: Actor | null, eventId: string, input: unknown) {
  authorize(actor, "pay.manage", eventId);
  const blank = z.literal("").transform(() => null);
  const data = z
    .object({
      role: z.enum(["instructor", "assistant"]),
      userId: blank.or(z.uuid()),
      trainingId: blank.or(z.uuid()),
      hourly: money,
    })
    .parse(input);
  await db().transaction(async (tx) => {
    await writableEvent(tx, eventId);
    if (
      data.userId &&
      !(await tx.$count(
        roleAssignments,
        and(
          eq(roleAssignments.eventId, eventId),
          eq(roleAssignments.userId, data.userId),
          eq(roleAssignments.role, data.role),
        ),
      ))
    )
      throw new AppError("INVALID", "Kişi bu görevde değil.", { userId: "Kişi bu etkinlikte seçilen görevde değil." });
    if (
      data.trainingId &&
      !(await tx.$count(trainings, and(eq(trainings.id, data.trainingId), eq(trainings.eventId, eventId))))
    )
      throw new AppError("INVALID", "Eğitim bulunamadı.");
    const target = and(
      eq(payRates.eventId, eventId),
      eq(payRates.role, data.role),
      data.userId ? eq(payRates.userId, data.userId) : isNull(payRates.userId),
      data.trainingId ? eq(payRates.trainingId, data.trainingId) : isNull(payRates.trainingId),
    );
    const [old] = await tx.select({ hourly: payRates.hourly }).from(payRates).where(target);
    await tx
      .insert(payRates)
      .values({ eventId, ...data })
      .onConflictDoUpdate({
        target: [payRates.eventId, payRates.role, payRates.userId, payRates.trainingId],
        set: { hourly: data.hourly, updatedAt: new Date() },
      });
    await audit(tx, {
      actorId: actor.id,
      action: "pay.rate_changed",
      entityType: "pay_rate",
      eventId,
      data: { role: data.role, from: old?.hourly ?? null, to: data.hourly },
    });
  });
}
export async function deleteRate(actor: Actor | null, eventId: string, id: string) {
  authorize(actor, "pay.manage", eventId);
  await db().transaction(async (tx) => {
    await writableEvent(tx, eventId);
    const [row] = await tx
      .delete(payRates)
      .where(and(eq(payRates.id, id), eq(payRates.eventId, eventId)))
      .returning();
    if (!row) throw new AppError("NOT_FOUND", "Tarife bulunamadı.");
    await audit(tx, {
      actorId: actor.id,
      action: "pay.rate_changed",
      entityType: "pay_rate",
      eventId,
      data: { role: row.role, from: row.hourly, to: null },
    });
  });
}
/** En özel tarifeyi bulur: kişi+eğitim, kişi, eğitim, görev. */
export async function resolveRate(
  tx: Executor,
  eventId: string,
  role: "instructor" | "assistant",
  userId: string,
  trainingId: string,
) {
  const rows = await tx
    .select()
    .from(payRates)
    .where(
      and(
        eq(payRates.eventId, eventId),
        eq(payRates.role, role),
        or(isNull(payRates.userId), eq(payRates.userId, userId)),
        or(isNull(payRates.trainingId), eq(payRates.trainingId, trainingId)),
      ),
    );
  return (
    rows.sort(
      (a, b) => Number(!!b.userId) * 2 + Number(!!b.trainingId) - (Number(!!a.userId) * 2 + Number(!!a.trainingId)),
    )[0]?.hourly ?? null
  );
}

/** Eğitmen kendi süresini, organizatör herkesinkini girer. Onaydan sonra buradan değişmez. */
export async function recordMinutes(actor: Actor | null, trainingId: string, input: unknown) {
  const training = await findTraining(actor, trainingId);
  const { userId, minutes } = z.object({ userId: z.uuid(), minutes: minutesField }).parse(input);
  if (userId !== actor!.id) authorize(actor, "pay.manage", training.eventId);
  if (training.startsAt > new Date() || training.cancelledAt)
    throw new AppError("CONFLICT", "Süre, eğitim başladıktan sonra girilebilir.");
  await db().transaction(async (tx) => {
    await writableEvent(tx, training.eventId);
    const [staff] = await tx
      .select()
      .from(trainingStaff)
      .where(and(eq(trainingStaff.trainingId, trainingId), eq(trainingStaff.userId, userId)));
    if (!staff) throw new AppError("NOT_FOUND", "Kişi bu eğitimde görevli değil.");
    const [row] = await tx
      .insert(payEntries)
      .values({ trainingId, userId, role: staff.role, plannedMinutes: minutesOf(training), actualMinutes: minutes })
      .onConflictDoUpdate({
        target: [payEntries.trainingId, payEntries.userId],
        set: { actualMinutes: minutes, role: staff.role },
        setWhere: eq(payEntries.status, "pending"),
      })
      .returning();
    if (!row) throw new AppError("CONFLICT", "Onaylanan süre buradan değişmez; organizatör düzeltme kaydı açmalı.");
    await audit(tx, {
      actorId: actor!.id,
      action: "pay.minutes_recorded",
      entityType: "pay_entry",
      entityId: row.id,
      eventId: training.eventId,
      data: { minutes },
    });
  });
}

async function entryFor(actor: Actor | null, id: string) {
  const [row] = z.uuid().safeParse(id).success
    ? await db()
        .select({ entry: payEntries, training: trainings })
        .from(payEntries)
        .innerJoin(trainings, eq(trainings.id, payEntries.trainingId))
        .where(eq(payEntries.id, id))
    : [];
  if (!row) throw new AppError("NOT_FOUND", "Hakediş bulunamadı.");
  authorize(actor, "pay.manage", row.training.eventId);
  return row;
}
const payHref = (eventId: string) => `/panel/etkinlikler/${eventId}/hakedis`;

export async function approveEntry(actor: Actor | null, id: string) {
  const { training } = await entryFor(actor, id);
  await db().transaction(async (tx) => {
    await writableEvent(tx, training.eventId);
    const [entry] = await tx.select().from(payEntries).where(eq(payEntries.id, id)).for("update");
    if (entry!.status !== "pending") throw new AppError("CONFLICT", "Bu hakediş zaten onaylanmış.");
    // Kendi ücretini onaylama çıkar çatışmasıdır.
    if (entry!.userId === actor!.id) throw new AppError("FORBIDDEN", "Kendi hakedişinizi onaylayamazsınız.");
    const hourly = await resolveRate(tx, training.eventId, entry!.role as "instructor", entry!.userId, training.id);
    if (hourly === null) throw new AppError("INVALID", "Önce bu görev için ücret tarifesi tanımlayın.");
    const amount = amountFor(entry!.actualMinutes, hourly);
    await tx
      .update(payEntries)
      .set({ status: "approved", hourly, amount, approvedBy: actor!.id, approvedAt: new Date() })
      .where(eq(payEntries.id, id));
    await notify(tx, [entry!.userId], {
      eventId: training.eventId,
      href: payHref(training.eventId),
      title: "Hakedişiniz onaylandı",
      body: training.title,
    });
    await audit(tx, {
      actorId: actor!.id,
      action: "pay.approved",
      entityType: "pay_entry",
      entityId: id,
      eventId: training.eventId,
      data: { minutes: entry!.actualMinutes, hourly, amount },
    });
  });
}
export async function markPaid(actor: Actor | null, id: string, input: unknown) {
  const { training } = await entryFor(actor, id);
  const { paidOn, note } = z
    .object({
      paidOn: z
        .string()
        .transform(
          (v, ctx) =>
            parseLocal(`${v}T12:00`) ?? (ctx.addIssue({ code: "custom", message: "Ödeme tarihini seçin." }), z.NEVER),
        ),
      note: z.string().trim().max(300).default(""),
    })
    .parse(input);
  if (+paidOn > Date.now() + 86_400_000)
    throw new AppError("INVALID", "Ödeme tarihi ileride olamaz.", { paidOn: "İleri bir tarih seçilemez." });
  await db().transaction(async (tx) => {
    await writableEvent(tx, training.eventId);
    const [row] = await tx
      .update(payEntries)
      .set({ status: "paid", paidAt: paidOn, payNote: note })
      .where(and(eq(payEntries.id, id), eq(payEntries.status, "approved")))
      .returning();
    if (!row) throw new AppError("CONFLICT", "Yalnızca onaylanmış hakediş ödendi olarak işaretlenir.");
    await notify(tx, [row.userId], {
      eventId: training.eventId,
      href: payHref(training.eventId),
      title: "Ödemeniz yapıldı",
      body: training.title,
    });
    await audit(tx, {
      actorId: actor!.id,
      action: "pay.paid",
      entityType: "pay_entry",
      entityId: id,
      eventId: training.eventId,
      data: { paidOn, amount: row.amount },
    });
  });
}
/** Onaylı süre yalnızca gerekçeli düzeltmeyle, onay anındaki tarife korunarak değişir. */
export async function correctEntry(actor: Actor | null, id: string, input: unknown) {
  const { training } = await entryFor(actor, id);
  const { minutes, reason } = z
    .object({
      minutes: minutesField,
      reason: z.string().trim().min(10, "Gerekçeyi en az 10 karakterle açıklayın.").max(500),
    })
    .parse(input);
  await db().transaction(async (tx) => {
    await writableEvent(tx, training.eventId);
    const [entry] = await tx.select().from(payEntries).where(eq(payEntries.id, id)).for("update");
    if (entry!.status !== "approved")
      throw new AppError(
        "CONFLICT",
        entry!.status === "paid" ? "Ödenmiş hakediş düzeltilemez." : "Onaylanmamış süre doğrudan değiştirilebilir.",
      );
    if (entry!.userId === actor!.id) throw new AppError("FORBIDDEN", "Kendi hakedişinizi düzeltemezsiniz.");
    if (entry!.actualMinutes === minutes)
      throw new AppError("INVALID", "Süre zaten aynı.", { minutes: "Süre zaten aynı." });
    const amount = amountFor(minutes, entry!.hourly!);
    await tx.insert(payCorrections).values({
      entryId: id,
      actorId: actor!.id,
      oldMinutes: entry!.actualMinutes,
      newMinutes: minutes,
      oldAmount: entry!.amount!,
      newAmount: amount,
      reason,
    });
    // Veritabanı tetikleyicisi, bu işaret olmadan onaylı tutarın değişmesine izin vermez.
    await tx.execute(sql`select set_config('app.pay_correction', ${id}, true)`);
    await tx.update(payEntries).set({ actualMinutes: minutes, amount }).where(eq(payEntries.id, id));
    await notify(tx, [entry!.userId], {
      eventId: training.eventId,
      href: payHref(training.eventId),
      title: "Hakedişiniz düzeltildi",
      body: `${training.title}: ${reason}`,
    });
    await audit(tx, {
      actorId: actor!.id,
      action: "pay.corrected",
      entityType: "pay_entry",
      entityId: id,
      eventId: training.eventId,
      data: { from: entry!.actualMinutes, to: minutes, reason },
    });
  });
}

const entrySelect = {
  id: payEntries.id,
  userId: payEntries.userId,
  name: users.name,
  role: payEntries.role,
  training: trainings.title,
  startsAt: trainings.startsAt,
  trainingId: trainings.id,
  plannedMinutes: payEntries.plannedMinutes,
  actualMinutes: payEntries.actualMinutes,
  status: payEntries.status,
  hourly: payEntries.hourly,
  amount: payEntries.amount,
  paidAt: payEntries.paidAt,
  payNote: payEntries.payNote,
};
/** Organizatör hepsini, diğerleri yalnızca kendi satırlarını görür. Süzgeç sorgunun içindedir. */
export async function listPay(actor: Actor | null, eventId: string) {
  authorize(actor, "event.member", eventId);
  const manage = can(actor, "pay.manage", eventId);
  const entries = await db()
    .select(entrySelect)
    .from(payEntries)
    .innerJoin(trainings, eq(trainings.id, payEntries.trainingId))
    .innerJoin(users, eq(users.id, payEntries.userId))
    .where(and(eq(trainings.eventId, eventId), manage ? undefined : eq(payEntries.userId, actor.id)))
    .orderBy(asc(users.name), asc(trainings.startsAt));
  const corrections = entries.length
    ? await db()
        .select({
          entryId: payCorrections.entryId,
          oldMinutes: payCorrections.oldMinutes,
          newMinutes: payCorrections.newMinutes,
          oldAmount: payCorrections.oldAmount,
          newAmount: payCorrections.newAmount,
          reason: payCorrections.reason,
          createdAt: payCorrections.createdAt,
          actor: users.name,
        })
        .from(payCorrections)
        .innerJoin(users, eq(users.id, payCorrections.actorId))
        .where(
          inArray(
            payCorrections.entryId,
            entries.map((e) => e.id),
          ),
        )
        .orderBy(desc(payCorrections.createdAt))
    : [];
  const people = new Map<string, { userId: string; name: string; minutes: number; amount: number; paid: number }>();
  for (const e of entries)
    if (e.status !== "pending") {
      const p = people.get(e.userId) ?? { userId: e.userId, name: e.name, minutes: 0, amount: 0, paid: 0 };
      p.minutes += e.actualMinutes;
      p.amount += e.amount!;
      if (e.status === "paid") p.paid += e.amount!;
      people.set(e.userId, p);
    }
  // Süresi girilmemiş, başlamış görevler.
  const due = await db()
    .select({
      trainingId: trainings.id,
      training: trainings.title,
      userId: trainingStaff.userId,
      name: users.name,
      startsAt: trainings.startsAt,
      endsAt: trainings.endsAt,
    })
    .from(trainingStaff)
    .innerJoin(trainings, eq(trainings.id, trainingStaff.trainingId))
    .innerJoin(users, eq(users.id, trainingStaff.userId))
    .where(
      and(
        eq(trainings.eventId, eventId),
        isNull(trainings.cancelledAt),
        sql`${trainings.startsAt} <= now()`,
        manage ? undefined : eq(trainingStaff.userId, actor.id),
        sql`
          not exists (
            select
              1
            from
              pay_entries p
            where
              p.training_id = ${trainings.id}
              and p.user_id = ${trainingStaff.userId}
          )
        `,
      ),
    )
    .orderBy(asc(trainings.startsAt));
  return {
    manage,
    entries,
    corrections,
    people: [...people.values()],
    total: entries.reduce((s, e) => s + (e.amount ?? 0), 0),
    due: due.map((d) => ({ ...d, minutes: minutesOf(d) })),
  };
}
export async function listRates(actor: Actor | null, eventId: string) {
  authorize(actor, "pay.manage", eventId);
  return db()
    .select({
      id: payRates.id,
      role: payRates.role,
      hourly: payRates.hourly,
      person: users.name,
      training: trainings.title,
    })
    .from(payRates)
    .leftJoin(users, eq(users.id, payRates.userId))
    .leftJoin(trainings, eq(trainings.id, payRates.trainingId))
    .where(eq(payRates.eventId, eventId))
    .orderBy(asc(payRates.role));
}
