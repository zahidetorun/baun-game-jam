import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { authorize, type Actor } from "@/server/auth/permissions";
import { db, type Executor } from "@/server/db";
import { eventAssets, eventFaqs, sponsors } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import { audit } from "./audit";
import { attachFile, deleteRecord } from "./files";
import { writableEvent } from "./trainings";

export const readAssets = async (tx: Executor, eventId: string) =>
  Object.fromEntries(
    (await tx.select().from(eventAssets).where(eq(eventAssets.eventId, eventId))).map((a) => [a.kind, a.fileId]),
  ) as Partial<Record<"logo" | "cover" | "background", string>>;
export async function setAsset(actor: Actor | null, eventId: string, input: unknown) {
  authorize(actor, "event.update", eventId);
  const { kind, fileId } = z
    .object({
      kind: z.enum(["logo", "cover", "background"]),
      fileId: z
        .literal("")
        .transform(() => null)
        .or(z.uuid()),
    })
    .parse(input);
  const cleanup = await db().transaction(async (tx) => {
    await writableEvent(tx, eventId, "update");
    const [old] = await tx
      .delete(eventAssets)
      .where(and(eq(eventAssets.eventId, eventId), eq(eventAssets.kind, kind)))
      .returning();
    if (fileId) {
      await attachFile(tx, actor, fileId, "image", { scope: "public", eventId });
      await tx.insert(eventAssets).values({ eventId, kind, fileId });
    }
    await audit(tx, {
      actorId: actor.id,
      action: "event.asset_changed",
      entityType: "event",
      entityId: eventId,
      eventId,
      data: { kind },
    });
    return old ? deleteRecord(tx, old.fileId) : null;
  });
  await cleanup?.();
}
export const readFaqs = (tx: Executor, eventId: string) =>
  tx
    .select({ id: eventFaqs.id, question: eventFaqs.question, answer: eventFaqs.answer })
    .from(eventFaqs)
    .where(eq(eventFaqs.eventId, eventId))
    .orderBy(asc(eventFaqs.createdAt));
export async function saveFaq(actor: Actor | null, eventId: string, id: string | null, input: unknown) {
  authorize(actor, "event.update", eventId);
  const data = z
    .object({
      question: z.string().trim().min(5, "Soruyu yazın.").max(200),
      answer: z.string().trim().min(2, "Yanıtı yazın.").max(2000),
    })
    .parse(input);
  await db().transaction(async (tx) => {
    await writableEvent(tx, eventId);
    if (!id) return void (await tx.insert(eventFaqs).values({ eventId, ...data }));
    if (
      !(
        await tx
          .update(eventFaqs)
          .set(data)
          .where(and(eq(eventFaqs.id, id), eq(eventFaqs.eventId, eventId)))
          .returning()
      ).length
    )
      throw new AppError("NOT_FOUND", "Soru bulunamadı.");
  });
}
export async function deleteFaq(actor: Actor | null, eventId: string, id: string) {
  authorize(actor, "event.update", eventId);
  await db().transaction(async (tx) => {
    await writableEvent(tx, eventId);
    await tx.delete(eventFaqs).where(and(eq(eventFaqs.id, id), eq(eventFaqs.eventId, eventId)));
  });
}

const money = z
  .string()
  .trim()
  .transform((v) => v || "0")
  .pipe(z.string().regex(/^\d{1,7}([.,]\d{1,2})?$/, "Tutarı 1250 veya 1250,50 biçiminde yazın."))
  .transform((v) => Math.round(Number(v.replace(",", ".")) * 100));
/** Herkese açık sayfa için: tutarlar sorguya hiç girmez. */
export const publicSponsors = (tx: Executor, eventId: string) =>
  tx
    .select({ id: sponsors.id, name: sponsors.name, tier: sponsors.tier, url: sponsors.url, logoId: sponsors.logoId })
    .from(sponsors)
    .where(eq(sponsors.eventId, eventId))
    .orderBy(asc(sponsors.createdAt));
export async function listSponsors(actor: Actor | null, eventId: string) {
  authorize(actor, "budget.manage", eventId);
  return db().select().from(sponsors).where(eq(sponsors.eventId, eventId)).orderBy(asc(sponsors.createdAt));
}
export async function saveSponsor(actor: Actor | null, eventId: string, id: string | null, input: unknown) {
  authorize(actor, "budget.manage", eventId);
  const { logoId, ...data } = z
    .object({
      name: z.string().trim().min(2, "Sponsorun adını yazın.").max(100),
      tier: z.string().trim().min(2, "Kategoriyi yazın.").max(40),
      url: z
        .literal("")
        .transform(() => null)
        .or(
          z
            .string()
            .trim()
            .max(300)
            .regex(/^https:\/\/[^\s"'<>]+$/, "Adres https:// ile başlamalı."),
        ),
      cash: money,
      inKind: z.string().trim().max(300).default(""),
      inKindValue: money,
      logoId: z
        .literal("")
        .transform(() => undefined)
        .or(z.uuid())
        .optional(),
    })
    .parse(input);
  await db().transaction(async (tx) => {
    await writableEvent(tx, eventId);
    if (logoId) await attachFile(tx, actor, logoId, "image", { scope: "public", eventId });
    const set = { ...data, ...(logoId && { logoId }) };
    const done = id
      ? await tx
          .update(sponsors)
          .set(set)
          .where(and(eq(sponsors.id, id), eq(sponsors.eventId, eventId)))
          .returning()
      : await tx
          .insert(sponsors)
          .values({ eventId, ...set })
          .onConflictDoNothing()
          .returning();
    if (!done.length)
      throw new AppError("CONFLICT", id ? "Sponsor bulunamadı." : "Bu adla bir sponsor var.", {
        name: "Bu adı kontrol edin.",
      });
    await audit(tx, {
      actorId: actor.id,
      action: "sponsor.saved",
      entityType: "sponsor",
      entityId: done[0]!.id,
      eventId,
      data: { cash: data.cash },
    });
  });
}
export async function deleteSponsor(actor: Actor | null, eventId: string, id: string) {
  authorize(actor, "budget.manage", eventId);
  await db().transaction(async (tx) => {
    await writableEvent(tx, eventId);
    const [row] = await tx
      .delete(sponsors)
      .where(and(eq(sponsors.id, id), eq(sponsors.eventId, eventId)))
      .returning();
    if (row)
      await audit(tx, {
        actorId: actor.id,
        action: "sponsor.deleted",
        entityType: "sponsor",
        entityId: id,
        eventId,
        data: { name: row.name },
      });
  });
}
