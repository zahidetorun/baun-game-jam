import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { EventSettings } from "@/lib/settings";
import { authorize, type Actor } from "@/server/auth/permissions";
import { db, type Executor } from "@/server/db";
import { creativeInputs, roleAssignments, users } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import { loadEventSettings } from "./settings";
import { writableEvent } from "./trainings";

type Creative = EventSettings["creative"];
export const creativeSchema = (items: Creative["items"]) =>
  z.object(
    Object.fromEntries(
      items.map((i) => [
        i.id,
        i.type === "color"
          ? z.string("Renk seçin.").regex(/^#[0-9a-fA-F]{6}$/, "Renk seçin.")
          : i.type === "word"
            ? z.string("Bu alanı doldurun.").trim().min(2, "Bu alanı doldurun.").max(40, "En fazla 40 karakter.")
            : z.string("Cümleyi yazın.").trim().min(5, "Bir cümle yazın.").max(280, "En fazla 280 karakter."),
      ]),
    ),
  );

/** Takımlar yayımlanınca girdiler kilitlenir; takım eşleşmesinden sonra değiştirilemesin. */
async function locked(tx: Executor, eventId: string, userId: string, deadline: string | null) {
  if (deadline && new Date(deadline) <= new Date()) return "Son tarih geçti.";
  const member = await tx.execute(
    sql`select 1 from team_members where event_id = ${eventId} and user_id = ${userId} and left_at is null`,
  );
  return member.rows.length ? "Takımınız kurulduğu için girdiler kilitlendi." : null;
}
export async function myCreative(actor: Actor | null, eventId: string) {
  authorize(actor, "event.member", eventId);
  const { creative } = await loadEventSettings(db(), eventId);
  const [row] = await db()
    .select()
    .from(creativeInputs)
    .where(and(eq(creativeInputs.eventId, eventId), eq(creativeInputs.userId, actor.id)));
  return { creative, values: row?.values ?? null, lock: await locked(db(), eventId, actor.id, creative.deadline) };
}
export async function saveCreative(actor: Actor | null, eventId: string, input: unknown) {
  authorize(actor, "event.member", eventId);
  if (!actor.roles.some((r) => r.role === "participant" && r.eventId === eventId))
    throw new AppError("FORBIDDEN", "Yalnızca katılımcılar girdi verebilir.");
  await db().transaction(async (tx) => {
    await writableEvent(tx, eventId);
    const { creative } = await loadEventSettings(tx, eventId);
    const lock = await locked(tx, eventId, actor.id, creative.deadline);
    if (lock) throw new AppError("CONFLICT", lock);
    const values = creativeSchema(creative.items).parse(input) as Record<string, string>;
    await tx
      .insert(creativeInputs)
      .values({ eventId, userId: actor.id, values })
      .onConflictDoUpdate({
        target: [creativeInputs.eventId, creativeInputs.userId],
        set: { values, updatedAt: new Date() },
      });
  });
}
/** Organizatör yalnızca kimin eksik olduğunu görür; içerik takım kurulana dek kimseye açılmaz. */
export async function creativeTracking(actor: Actor | null, eventId: string) {
  authorize(actor, "creative.track", eventId);
  return db()
    .select({ userId: users.id, name: users.name, updatedAt: creativeInputs.updatedAt })
    .from(roleAssignments)
    .innerJoin(users, eq(users.id, roleAssignments.userId))
    .leftJoin(creativeInputs, and(eq(creativeInputs.userId, users.id), eq(creativeInputs.eventId, eventId)))
    .where(and(eq(roleAssignments.eventId, eventId), eq(roleAssignments.role, "participant")))
    .orderBy(asc(users.name));
}
