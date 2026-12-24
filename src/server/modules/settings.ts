import { eq } from "drizzle-orm";
import { settingsSchema, type EventSettings, type SettingsSection } from "@/lib/settings";
import { authorize, type Actor } from "@/server/auth/permissions";
import { db, type Executor } from "@/server/db";
import { events, eventSettings } from "@/server/db/schema";
import { AppError } from "@/server/errors";
import { audit } from "./audit";

export async function loadEventSettings(tx: Executor, eventId: string): Promise<EventSettings> {
  const [row] = await tx.select().from(eventSettings).where(eq(eventSettings.eventId, eventId));
  return settingsSchema.parse(row?.config ?? {});
}

export async function saveSection(actor: Actor | null, eventId: string, section: SettingsSection, input: unknown) {
  authorize(actor, "event.update", eventId);
  if (!Object.hasOwn(settingsSchema.shape, section)) throw new AppError("INVALID", "Böyle bir ayar bölümü yok.");
  const value = settingsSchema.shape[section].parse(input);
  await db().transaction(async (tx) => {
    const [event] = await tx.select().from(events).where(eq(events.id, eventId)).for("update");
    if (!event || event.status === "archived") throw new AppError("CONFLICT", "Arşivlenen etkinlik değiştirilemez.");
    const current = await loadEventSettings(tx, eventId);
    const config = { ...current, [section]: value };
    await tx
      .insert(eventSettings)
      .values({ eventId, config })
      .onConflictDoUpdate({ target: eventSettings.eventId, set: { config, updatedAt: new Date() } });
    await audit(tx, {
      actorId: actor.id,
      action: "event.settings_changed",
      entityType: "event",
      entityId: eventId,
      eventId,
      data: { section, from: current[section], to: value },
    });
  });
}
/** Tarihler etkinliğe özeldir; kopyada boş kalır. */
export async function copySettings(tx: Executor, eventId: string, fromId: string) {
  const s = await loadEventSettings(tx, fromId);
  await tx.insert(eventSettings).values({
    eventId,
    config: { ...s, creative: { ...s.creative, deadline: null }, voting: { ...s.voting, start: null, end: null } },
  });
}
