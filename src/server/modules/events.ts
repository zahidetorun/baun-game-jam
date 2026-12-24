import { and, asc, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { parseLocal } from "@/lib/dates";
import { STAFF_ROLES } from "@/lib/roles";
import { DEFAULT_THEME, themeSchema } from "@/lib/theme";
import { authorize, can, isAdmin, type Actor } from "@/server/auth/permissions";
import { db, isUniqueViolation, type Tx } from "@/server/db";
import {
  applications,
  awards,
  certificateTemplates,
  emailTemplates,
  eventFaqs,
  events,
  juryCriteria,
  payRates,
  roleAssignments,
  users,
} from "@/server/db/schema";
import { AppError } from "@/server/errors";
import { initSettings } from "./application-settings";
import { audit } from "./audit";
import { emailField } from "./auth";
import { copySettings } from "./settings";

export type EventRow = typeof events.$inferSelect;
const DATE_KEYS = [
  "applicationStart",
  "applicationEnd",
  "trainingStart",
  "trainingEnd",
  "jamStart",
  "jamEnd",
  "resultsAt",
] as const;

const identity = z.object({
  name: z.string().trim().min(3, "Etkinlik adını yazın.").max(120),
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Yalnızca küçük harf, rakam ve tire kullanın.")
    .max(60),
  year: z.coerce.number("Yılı yazın.").int().min(2000, "Geçerli bir yıl yazın.").max(2100, "Geçerli bir yıl yazın."),
});
const date = z.string().transform((v, ctx) => {
  if (!v) return null;
  const parsed = parseLocal(v);
  if (!parsed) ctx.addIssue({ code: "custom", message: "Geçerli bir tarih ve saat seçin." });
  return parsed;
});
const quota = z.coerce
  .number("Sayı yazın.")
  .int("Tam sayı yazın.")
  .min(0, "Negatif olamaz.")
  .max(1000, "En fazla 1000.");

const details = identity
  .extend({
    summary: z.string().trim().max(200, "En fazla 200 karakter."),
    description: z.string().trim().max(10_000),
    location: z.string().trim().max(200),
    contactEmail: z.literal("").or(emailField),
    rules: z.string().trim().max(10_000),
    applicationStart: date,
    applicationEnd: date,
    trainingStart: date,
    trainingEnd: date,
    jamStart: date,
    jamEnd: date,
    resultsAt: date,
    programmerQuota: quota,
    designerQuota: quota,
  })
  .superRefine((v, ctx) => {
    // Başlangıç–bitiş çiftleri kesin artmalı; aşamalar arası geçiş aynı ana denk gelebilir.
    let previous: { key: string; at: Date } | null = null;
    for (const key of DATE_KEYS) {
      const at = v[key];
      if (!at) continue;
      const strict = key.endsWith("End");
      if (previous && (strict ? at <= previous.at : at < previous.at))
        ctx.addIssue({ code: "custom", path: [key], message: "Bu tarih bir önceki aşamadan sonra olmalı." });
      previous = { key, at };
    }
  });

const slugTaken = () =>
  new AppError("CONFLICT", "Bu adres başka bir etkinlikte kullanılıyor.", { slug: "Bu adres kullanılıyor." });

async function lockEvent(tx: Tx, id: string) {
  const [event] = await tx.select().from(events).where(eq(events.id, id)).for("update");
  if (!event) throw new AppError("NOT_FOUND", "Etkinlik bulunamadı.");
  return event;
}
function assertEditable(event: EventRow, version?: number) {
  if (event.status === "archived") throw new AppError("CONFLICT", "Arşivlenen etkinlik değiştirilemez.");
  if (version !== undefined && event.version !== version)
    throw new AppError(
      "CONFLICT",
      "Bu etkinlik siz düzenlerken değişti. Sayfayı yenileyip değişikliklerinizi yeniden girin.",
    );
}

export const listPublicEvents = () =>
  db().select().from(events).where(ne(events.status, "draft")).orderBy(desc(events.year), desc(events.jamStart));

export async function getPublicEvent(slug: string) {
  const [event] = await db()
    .select()
    .from(events)
    .where(and(eq(events.slug, slug), ne(events.status, "draft")));
  return event ?? null;
}

export async function listManagedEvents(actor: Actor) {
  if (actor.mustChangePassword) return [];
  const ids = [
    ...new Set(actor.roles.flatMap((r) => (r.eventId && can(actor, "event.member", r.eventId) ? [r.eventId] : []))),
  ];
  if (!isAdmin(actor) && !ids.length) return [];
  return db()
    .select()
    .from(events)
    .where(isAdmin(actor) ? undefined : inArray(events.id, ids))
    .orderBy(desc(events.year), asc(events.name));
}

export async function getManagedEvent(actor: Actor | null, id: string) {
  // Yetkisiz kişiye "yok" deriz: taslak etkinliğin varlığı da gizlidir.
  if (!z.uuid().safeParse(id).success || !can(actor, "event.member", id))
    throw new AppError("NOT_FOUND", "Etkinlik bulunamadı.");
  const [event] = await db().select().from(events).where(eq(events.id, id));
  if (!event) throw new AppError("NOT_FOUND", "Etkinlik bulunamadı.");
  return event;
}

/**
 * Jüri kriterleri, ödüller, SSS, şablonlar ve görev tarifeleri.
 * Belirli kişiye, eğitime veya oyuna bağlı olanlar yeni etkinlikte karşılıksız kalacağı için kopyalanmaz.
 */
async function copyContent(tx: Tx, eventId: string, fromId: string) {
  const criteria = await tx.select().from(juryCriteria).where(eq(juryCriteria.eventId, fromId));
  const added = criteria.length
    ? await tx
        .insert(juryCriteria)
        .values(criteria.map(({ id: _, ...c }) => ({ ...c, eventId })))
        .returning()
    : [];
  const newId = new Map(criteria.map((c) => [c.id, added.find((a) => a.position === c.position)!.id]));
  const prizes = await tx.select().from(awards).where(eq(awards.eventId, fromId));
  if (prizes.length)
    await tx.insert(awards).values(
      prizes.map(({ id: _, ...a }) => ({
        ...a,
        eventId,
        gameId: null,
        criterionId: a.criterionId && newId.get(a.criterionId)!,
      })),
    );
  const faqs = await tx.select().from(eventFaqs).where(eq(eventFaqs.eventId, fromId));
  if (faqs.length) await tx.insert(eventFaqs).values(faqs.map(({ id: _, ...f }) => ({ ...f, eventId })));
  const documents = await tx.select().from(certificateTemplates).where(eq(certificateTemplates.eventId, fromId));
  if (documents.length) await tx.insert(certificateTemplates).values(documents.map((d) => ({ ...d, eventId })));
  const mails = await tx.select().from(emailTemplates).where(eq(emailTemplates.eventId, fromId));
  if (mails.length) await tx.insert(emailTemplates).values(mails.map(({ id: _, ...m }) => ({ ...m, eventId })));
  const rates = await tx
    .select()
    .from(payRates)
    .where(and(eq(payRates.eventId, fromId), isNull(payRates.userId), isNull(payRates.trainingId)));
  if (rates.length) await tx.insert(payRates).values(rates.map(({ id: _, ...r }) => ({ ...r, eventId })));
}

/** Boş taslak açar ya da var olan etkinliğin ayarlarını, içeriğini ve temasını kopyalar. Tarihler, ekip ve görseller kopyalanmaz. */
export async function createEvent(actor: Actor | null, input: unknown) {
  authorize(actor, "event.create");
  const { copyFromId, ...data } = identity
    .extend({
      copyFromId: z
        .literal("")
        .transform(() => undefined)
        .or(z.uuid())
        .optional(),
    })
    .parse(input);
  try {
    return await db().transaction(async (tx) => {
      const source = copyFromId ? await lockEvent(tx, copyFromId) : null;
      const [event] = await tx
        .insert(events)
        .values({
          ...data,
          theme: source?.theme ?? DEFAULT_THEME,
          copiedFromId: source?.id,
          ...(source && {
            summary: source.summary,
            description: source.description,
            location: source.location,
            contactEmail: source.contactEmail,
            rules: source.rules,
            programmerQuota: source.programmerQuota,
            designerQuota: source.designerQuota,
          }),
        })
        .returning();
      await initSettings(tx, event!.id, source?.id);
      if (source) {
        await copySettings(tx, event!.id, source.id);
        await copyContent(tx, event!.id, source.id);
      }
      await audit(tx, {
        actorId: actor.id,
        action: "event.created",
        entityType: "event",
        entityId: event!.id,
        eventId: event!.id,
        data: { copyFromId },
      });
      return event!.id;
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw slugTaken();
    throw error;
  }
}

async function update(
  actor: Actor,
  id: string,
  version: number,
  set: Partial<typeof events.$inferInsert>,
  action: string,
) {
  try {
    await db().transaction(async (tx) => {
      const event = await lockEvent(tx, id);
      assertEditable(event, version);
      const next = { ...event, ...set };
      if (event.status === "published") assertPublishable(next);
      for (const [category, key] of [
        ["programmer", "programmerQuota"],
        ["designer", "designerQuota"],
      ] as const) {
        const seated = await tx.$count(
          applications,
          and(
            eq(applications.eventId, id),
            eq(applications.category, category),
            inArray(applications.status, ["accepted", "confirmed"]),
          ),
        );
        if (next[key] < seated)
          throw new AppError("INVALID", "Kontenjan, kabul edilen aday sayısından az olamaz.", {
            [key]: `En az ${seated} olmalı.`,
          });
      }
      await tx
        .update(events)
        .set({ ...set, version: sql`${events.version} + 1`, updatedAt: new Date() })
        .where(eq(events.id, id));
      const changed = Object.keys(set).filter(
        (k) => JSON.stringify(event[k as keyof EventRow]) !== JSON.stringify(set[k as keyof typeof set]),
      );
      await audit(tx, { actorId: actor.id, action, entityType: "event", entityId: id, eventId: id, data: { changed } });
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw slugTaken();
    throw error;
  }
}

export async function updateEvent(actor: Actor | null, id: string, version: number, input: unknown) {
  authorize(actor, "event.update", id);
  await update(actor, id, version, details.parse(input), "event.updated");
}

export async function updateTheme(actor: Actor | null, id: string, version: number, input: unknown) {
  authorize(actor, "event.update", id);
  await update(actor, id, version, { theme: themeSchema.parse(input) }, "event.theme_updated");
}

function assertPublishable(event: EventRow) {
  const missing = [
    ...(DATE_KEYS.some((k) => !event[k]) ? ["bütün tarihler"] : []),
    ...(!event.summary ? ["kısa tanıtım"] : []),
    ...(!event.description ? ["açıklama"] : []),
    ...(!event.location ? ["konum"] : []),
    ...(!event.contactEmail ? ["iletişim e-postası"] : []),
  ];
  if (missing.length) throw new AppError("INVALID", `Yayında olması için şunlar dolu olmalı: ${missing.join(", ")}.`);
}

const TRANSITIONS = { draft: ["published"], published: ["draft", "archived"], archived: [] } as const;

export async function setEventStatus(actor: Actor | null, id: string, status: "draft" | "published" | "archived") {
  authorize(actor, "event.publish", id);
  await db().transaction(async (tx) => {
    const event = await lockEvent(tx, id);
    if (!(TRANSITIONS[event.status] as readonly string[]).includes(status))
      throw new AppError("CONFLICT", "Etkinlik bu duruma geçirilemez.");
    if (status === "published") assertPublishable(event);
    if (status === "archived" && (!event.resultsAt || event.resultsAt > new Date()))
      throw new AppError("INVALID", "Etkinlik, sonuçlar açıklandıktan sonra arşivlenebilir.");
    await tx
      .update(events)
      .set({ status, version: sql`${events.version} + 1`, updatedAt: new Date() })
      .where(eq(events.id, id));
    await audit(tx, {
      actorId: actor.id,
      action: "event.status_changed",
      entityType: "event",
      entityId: id,
      eventId: id,
      data: { from: event.status, to: status },
    });
  });
}

export async function listStaff(actor: Actor | null, eventId: string) {
  authorize(actor, "event.member", eventId);
  return db()
    .select({ id: roleAssignments.id, role: roleAssignments.role, name: users.name, email: users.email })
    .from(roleAssignments)
    .innerJoin(users, eq(users.id, roleAssignments.userId))
    .where(and(eq(roleAssignments.eventId, eventId), inArray(roleAssignments.role, [...STAFF_ROLES])))
    .orderBy(asc(roleAssignments.role), asc(users.name));
}

/** Organizatörü yalnızca yönetici atar; aksi halde organizatör kendi yetkisini çoğaltabilirdi. */
const staffPermission = (role: string) => (role === "organizer" ? "event.assignOrganizer" : "event.assignStaff");

export async function assignStaff(actor: Actor | null, eventId: string, input: unknown) {
  authorize(actor, "event.assignStaff", eventId);
  const { email, role } = z.object({ email: emailField, role: z.enum(STAFF_ROLES) }).parse(input);
  authorize(actor, staffPermission(role), eventId);
  await db().transaction(async (tx) => {
    assertEditable(await lockEvent(tx, eventId));
    const [user] = await tx
      .select({ id: users.id })
      .from(users)
      .where(and(eq(sql`lower(${users.email})`, email), eq(users.isActive, true)));
    if (!user)
      throw new AppError("NOT_FOUND", "Bu e-posta ile etkin bir hesap yok.", {
        email: "Bu e-posta ile etkin bir hesap yok.",
      });
    const added = await tx
      .insert(roleAssignments)
      .values({ userId: user.id, role, eventId })
      .onConflictDoNothing()
      .returning();
    if (!added.length) throw new AppError("CONFLICT", "Bu kişi zaten bu görevde.");
    await audit(tx, {
      actorId: actor.id,
      action: "role.granted",
      entityType: "user",
      entityId: user.id,
      eventId,
      data: { role },
    });
  });
}

export async function removeStaff(actor: Actor | null, eventId: string, assignmentId: string) {
  authorize(actor, "event.assignStaff", eventId);
  await db().transaction(async (tx) => {
    assertEditable(await lockEvent(tx, eventId));
    // eventId koşulu, başka etkinliğin ataması üzerinden işlem yapılmasını engeller.
    const [row] = await tx
      .delete(roleAssignments)
      .where(
        and(
          eq(roleAssignments.id, assignmentId),
          eq(roleAssignments.eventId, eventId),
          inArray(roleAssignments.role, [...STAFF_ROLES]),
        ),
      )
      .returning();
    if (!row) throw new AppError("NOT_FOUND", "Görev kaydı bulunamadı.");
    authorize(actor, staffPermission(row.role), eventId);
    await audit(tx, {
      actorId: actor.id,
      action: "role.revoked",
      entityType: "user",
      entityId: row.userId,
      eventId,
      data: { role: row.role },
    });
  });
}
