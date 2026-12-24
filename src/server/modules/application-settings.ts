import { asc, count, eq } from "drizzle-orm";
import { z } from "zod";
import { configSchema, DEFAULT_CONFIG, DEFAULT_CRITERIA } from "@/lib/application";
import { authorize, type Actor } from "@/server/auth/permissions";
import { db, type Executor } from "@/server/db";
import { applications, applicationSettings, evaluationCriteria, events, reviews } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import { audit } from "./audit";

export const criteriaSchema = z
  .array(
    z.object({
      name: z.string().trim().min(2, "Kriter adını yazın.").max(80),
      maxScore: z.coerce.number("Sayı yazın.").int().min(1, "En az 1.").max(100, "En fazla 100."),
      weight: z.coerce.number("Sayı yazın.").int().min(1, "En az 1.").max(100, "En fazla 100."),
    }),
  )
  .min(1, "En az bir kriter tanımlayın.")
  .max(8)
  .refine((list) => list.reduce((sum, c) => sum + c.weight, 0) === 100, "Kriter ağırlıklarının toplamı 100 olmalı.");

/** Yeni etkinliğe varsayılanları ya da kaynak etkinliğin ayarlarını yazar. */
export async function initSettings(tx: Executor, eventId: string, copyFromId?: string) {
  const source = copyFromId ? await loadSettings(tx, copyFromId) : null;
  await tx.insert(applicationSettings).values({ eventId, config: source?.config ?? DEFAULT_CONFIG });
  await tx.insert(evaluationCriteria).values(
    (source?.criteria ?? DEFAULT_CRITERIA).map(({ name, maxScore, weight }, position) => ({
      eventId,
      name,
      maxScore,
      weight,
      position,
    })),
  );
}

export async function loadSettings(tx: Executor, eventId: string) {
  const [row] = await tx.select().from(applicationSettings).where(eq(applicationSettings.eventId, eventId));
  if (!row) throw new AppError("NOT_FOUND", "Başvuru ayarları bulunamadı.");
  const criteria = await tx
    .select()
    .from(evaluationCriteria)
    .where(eq(evaluationCriteria.eventId, eventId))
    .orderBy(asc(evaluationCriteria.position));
  // Sonradan eklenen ayarlar eski etkinliklerde yoktur; varsayılanla tamamlanır.
  return { config: { ...DEFAULT_CONFIG, ...row.config }, criteria };
}
export async function getSettings(actor: Actor | null, eventId: string) {
  authorize(actor, "application.configure", eventId);
  return loadSettings(db(), eventId);
}

export async function saveSettings(actor: Actor | null, eventId: string, input: unknown) {
  authorize(actor, "application.configure", eventId);
  const { criteria, ...config } = configSchema.extend({ criteria: criteriaSchema }).parse(input);
  await db().transaction(async (tx) => {
    const [event] = await tx.select().from(events).where(eq(events.id, eventId)).for("update");
    if (!event || event.status === "archived") throw new AppError("CONFLICT", "Arşivlenen etkinlik değiştirilemez.");
    const current = await loadSettings(tx, eventId);
    const key = (c: { name: string; maxScore: number; weight: number }) => `${c.name}|${c.maxScore}|${c.weight}`;
    if (current.criteria.map(key).join() !== criteria.map(key).join()) {
      const [used] = await tx
        .select({ n: count() })
        .from(reviews)
        .innerJoin(applications, eq(applications.id, reviews.applicationId))
        .where(eq(applications.eventId, eventId));
      // Ölçüt ortada değişirse verilmiş puanlar anlamını yitirir.
      if (used!.n) throw new AppError("CONFLICT", "Puanlama başladığı için kriterler değiştirilemez.");
      await tx.delete(evaluationCriteria).where(eq(evaluationCriteria.eventId, eventId));
      await tx.insert(evaluationCriteria).values(criteria.map((c, position) => ({ ...c, eventId, position })));
    }
    await tx
      .update(applicationSettings)
      .set({ config, updatedAt: new Date() })
      .where(eq(applicationSettings.eventId, eventId));
    await audit(tx, {
      actorId: actor.id,
      action: "application.configured",
      entityType: "event",
      entityId: eventId,
      eventId,
      data: { config, criteria },
    });
  });
}
