import { and, asc, eq, isNull, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { formatDateTime, parseLocal } from "@/lib/dates";
import { authorize, can, type Actor } from "@/server/auth/permissions";
import { db, type Executor } from "@/server/db";
import { events, jamExtensions, jamThemes, teamMembers, teams, users } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import { audit } from "./audit";
import { lockActiveEvent } from "./invitations";
import { membersWith, notify } from "./notifications";
import { writableEvent } from "./trainings";

/** Tema yalnızca açıklanma anından sonra okunur. Koşul SQL'in içindedir; erken istek satırı hiç getirmez. */
export async function readTheme(tx: Executor, eventId: string) {
  const [row] = await tx
    .select({ title: jamThemes.title, description: jamThemes.description, revealAt: jamThemes.revealAt })
    .from(jamThemes)
    .where(and(eq(jamThemes.eventId, eventId), lte(jamThemes.revealAt, sql`now()`)));
  return row ?? null;
}
export async function themeStatus(actor: Actor | null, eventId: string) {
  authorize(actor, "event.member", eventId);
  const manage = can(actor, "jam.manage", eventId);
  const [schedule] = await db()
    .select({ revealAt: jamThemes.revealAt })
    .from(jamThemes)
    .where(eq(jamThemes.eventId, eventId));
  const [full] = manage ? await db().select().from(jamThemes).where(eq(jamThemes.eventId, eventId)) : [];
  return { theme: await readTheme(db(), eventId), revealAt: schedule?.revealAt ?? null, draft: full ?? null };
}
export async function setTheme(actor: Actor | null, eventId: string, input: unknown) {
  authorize(actor, "jam.manage", eventId);
  const data = z
    .object({
      title: z.string().trim().min(2, "Temayı yazın.").max(120),
      description: z.string().trim().max(2000).default(""),
      revealAt: z
        .string()
        .transform(
          (v, ctx) =>
            parseLocal(v) ?? (ctx.addIssue({ code: "custom", message: "Açıklanma zamanını seçin." }), z.NEVER),
        ),
    })
    .parse(input);
  await db().transaction(async (tx) => {
    await writableEvent(tx, eventId, "update");
    const [current] = await tx.select().from(jamThemes).where(eq(jamThemes.eventId, eventId));
    if (current && current.revealAt <= new Date()) throw new AppError("CONFLICT", "Açıklanan tema değiştirilemez.");
    await tx
      .insert(jamThemes)
      .values({ eventId, ...data })
      .onConflictDoUpdate({ target: jamThemes.eventId, set: data });
    // Tema metni bilerek kayda yazılmaz: denetim kaydını okuyan erken öğrenmesin.
    await audit(tx, {
      actorId: actor.id,
      action: "jam.theme_set",
      entityType: "event",
      entityId: eventId,
      eventId,
      data: { revealAt: data.revealAt },
    });
  });
}
/** İşçi sürecinden çağrılır; açıklanma anı gelen temayı bir kez duyurur. */
export async function announceThemes() {
  return db().transaction(async (tx) => {
    const due = await tx
      .update(jamThemes)
      .set({ announcedAt: new Date() })
      .where(
        and(
          isNull(jamThemes.announcedAt),
          lte(jamThemes.revealAt, sql`now()`),
          sql`${jamThemes.eventId} in (select id from events where status = 'published')`,
        ),
      )
      .returning();
    for (const t of due)
      await notify(tx, await membersWith(tx, t.eventId, ["participant", "instructor", "assistant", "organizer"]), {
        eventId: t.eventId,
        href: `/panel/etkinlikler/${t.eventId}/yarisma`,
        email: true,
        title: `Yarışma teması: ${t.title}`,
        body: t.description || "Tema açıklandı. Kolay gelsin!",
        dedupeKey: `tema:${t.eventId}`,
      });
    return due.length;
  });
}

export async function extendJam(actor: Actor | null, eventId: string, input: unknown) {
  authorize(actor, "jam.manage", eventId);
  const { minutes, reason, teamId } = z
    .object({
      minutes: z.coerce
        .number("Dakikayı yazın.")
        .int("Tam sayı yazın.")
        .min(1, "En az 1 dakika.")
        .max(2880, "En fazla 48 saat."),
      reason: z.string().trim().min(10, "Gerekçeyi en az 10 karakterle açıklayın.").max(500),
      teamId: z
        .literal("")
        .transform(() => null)
        .or(z.uuid()),
    })
    .parse(input);
  await db().transaction(async (tx) => {
    const event = await lockActiveEvent(tx, eventId);
    if (!event.jamEnd || !event.resultsAt) throw new AppError("CONFLICT", "Önce yarışma tarihlerini girin.");
    const now = new Date();
    if (event.resultsAt <= now) throw new AppError("CONFLICT", "Sonuçlar açıklandıktan sonra süre uzatılamaz.");
    let audience: string[];
    if (teamId) {
      if (!(await tx.$count(teams, and(eq(teams.id, teamId), eq(teams.eventId, eventId)))))
        throw new AppError("NOT_FOUND", "Takım bulunamadı.");
      audience = (
        await tx
          .select({ id: teamMembers.userId })
          .from(teamMembers)
          .where(and(eq(teamMembers.teamId, teamId), isNull(teamMembers.leftAt)))
      ).map((m) => m.id);
    } else {
      const jamEnd = new Date(+event.jamEnd + minutes * 60_000);
      if (jamEnd > event.resultsAt)
        throw new AppError(
          "INVALID",
          "Yeni bitiş, sonuçların açıklanmasından sonraya kalıyor. Önce sonuç tarihini ileri alın.",
          { minutes: "Sonuç tarihini aşıyor." },
        );
      await tx
        .update(events)
        .set({ jamEnd, version: sql`${events.version} + 1`, updatedAt: now })
        .where(eq(events.id, eventId));
      audience = await membersWith(tx, eventId, ["participant"]);
    }
    await tx.insert(jamExtensions).values({ eventId, teamId, minutes, reason, actorId: actor.id });
    const end = await deadlineFor(tx, eventId, teamId);
    await notify(tx, audience, {
      eventId,
      href: `/panel/etkinlikler/${eventId}/yarisma`,
      email: true,
      title: "Teslim süresi uzatıldı",
      body: `Yeni son tarih ${formatDateTime(end!)}. ${reason}`,
    });
    await audit(tx, {
      actorId: actor.id,
      action: "jam.extended",
      entityType: teamId ? "team" : "event",
      entityId: teamId ?? eventId,
      eventId,
      data: { minutes, reason },
    });
  });
}
export async function deadlineFor(tx: Executor, eventId: string, teamId: string | null): Promise<Date | null> {
  const [event] = await tx.select({ jamEnd: events.jamEnd }).from(events).where(eq(events.id, eventId));
  if (!event?.jamEnd) return null;
  const [extra] = teamId
    ? await tx
        .select({ m: sql<number>`coalesce(sum(${jamExtensions.minutes}), 0)::int` })
        .from(jamExtensions)
        .where(eq(jamExtensions.teamId, teamId))
    : [];
  return new Date(+event.jamEnd + (extra?.m ?? 0) * 60_000);
}
export const listExtensions = (actor: Actor | null, eventId: string) => {
  authorize(actor, "event.member", eventId);
  return db()
    .select({
      id: jamExtensions.id,
      minutes: jamExtensions.minutes,
      reason: jamExtensions.reason,
      team: teams.name,
      createdAt: jamExtensions.createdAt,
      actor: users.name,
    })
    .from(jamExtensions)
    .leftJoin(teams, eq(teams.id, jamExtensions.teamId))
    .innerJoin(users, eq(users.id, jamExtensions.actorId))
    .where(eq(jamExtensions.eventId, eventId))
    .orderBy(asc(jamExtensions.createdAt));
};
