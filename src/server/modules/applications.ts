import { and, eq, gt, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { CATEGORY_LABELS, OPTIONAL_FIELDS, type ApplicationConfig, type OptionalField } from "@/lib/application";
import { formatDateTime } from "@/lib/dates";
import { hashToken, newToken } from "@/server/auth/crypto";
import { hitRateLimit } from "@/server/auth/rate-limit";
import { db, isUniqueViolation, type Executor } from "@/server/db";
import { applicationAccess, applications, departments, events, files } from "@/server/db/schema";
import { env } from "@/server/env";
import { AppError } from "@/server/errors";
import { loadSettings } from "./application-settings";
import { audit } from "./audit";
import { emailField } from "./auth";
import type { EventRow } from "./events";
import { deleteRecord, storePdf, type Upload } from "./files";
import { sendTemplate } from "./templates";

const LINK_MINUTES = 60;
const ACCESS_HOURS = 3;
export type Access = { eventId: string; email: string };

export const isOpen = (e: Pick<EventRow, "status" | "applicationStart" | "applicationEnd">, now = new Date()) =>
  e.status === "published" &&
  !!e.applicationStart &&
  !!e.applicationEnd &&
  now >= e.applicationStart &&
  now < e.applicationEnd;

async function publicEvent(tx: Executor, where: ReturnType<typeof eq>) {
  const [event] = await tx
    .select()
    .from(events)
    .where(and(where, ne(events.status, "draft")));
  if (!event) throw new AppError("NOT_FOUND", "Etkinlik bulunamadı.");
  return event;
}
const ownApplication = (tx: Executor, a: Access) =>
  tx
    .select()
    .from(applications)
    .where(and(eq(applications.eventId, a.eventId), eq(sql`lower(${applications.email})`, a.email)));

/** Alan adını ve hız sınırını denetler; sonucu hesabın varlığını ele vermez. */
export async function prepareAccess(slug: string, input: unknown, ip: string | null) {
  const { email } = z.object({ email: emailField }).parse(input);
  const event = await publicEvent(db(), eq(events.slug, slug));
  const { config } = await loadSettings(db(), event.id);
  const domain = email.split("@")[1]!;
  if (!config.emailDomains.includes(domain))
    throw new AppError("INVALID", "Üniversite e-postanızla başvurun.", {
      email: `Adres @${config.emailDomains.join(" veya @")} ile bitmeli.`,
    });
  if (config.studentNoFromEmail && !/^\d{9,12}@/.test(email))
    throw new AppError("INVALID", "Öğrenci e-postanızı kullanın.", { email: "Adres öğrenci numaranızla başlamalı." });
  if (ip) await hitRateLimit(`apply-ip:${ip}`, 60, 3600);
  await hitRateLimit(`apply:${event.id}:${email}`, 4, 3600);
  return { event, email };
}

export async function sendAccessLink({ event, email }: { event: EventRow; email: string }) {
  const [existing] = await ownApplication(db(), { eventId: event.id, email });
  if (!existing && !isOpen(event)) return;
  const token = newToken();
  await db().transaction(async (tx) => {
    await tx.insert(applicationAccess).values({
      eventId: event.id,
      email,
      linkHash: hashToken(token),
      linkExpiresAt: new Date(Date.now() + LINK_MINUTES * 60_000),
    });
    await sendTemplate(
      tx,
      "application_link",
      email,
      {
        etkinlik: event.name,
        baglanti: `${env().APP_URL}/etkinlik/${event.slug}/basvuru/ac?token=${token}`,
        sure: `${LINK_MINUTES} dakika`,
      },
      { eventId: event.id },
    );
  });
}

/** Bağlantıyı tüketir ve kısa ömürlü başvuru oturumu açar. */
export async function openAccess(token: string) {
  const session = newToken();
  const expiresAt = new Date(Date.now() + ACCESS_HOURS * 3600_000);
  const [row] = await db()
    .update(applicationAccess)
    .set({ usedAt: new Date(), sessionHash: hashToken(session), sessionExpiresAt: expiresAt })
    .where(
      and(
        eq(applicationAccess.linkHash, hashToken(token)),
        isNull(applicationAccess.usedAt),
        gt(applicationAccess.linkExpiresAt, new Date()),
      ),
    )
    .returning();
  if (!row) throw new AppError("INVALID", "Bağlantı kullanılmış veya süresi dolmuş. Yeni bir bağlantı isteyin.");
  return { session, expiresAt };
}
export async function resolveAccess(session: string | undefined, slug: string): Promise<Access | null> {
  if (!session) return null;
  const [row] = await db()
    .select({ eventId: applicationAccess.eventId, email: applicationAccess.email })
    .from(applicationAccess)
    .innerJoin(events, eq(events.id, applicationAccess.eventId))
    .where(
      and(
        eq(applicationAccess.sessionHash, hashToken(session)),
        gt(applicationAccess.sessionExpiresAt, new Date()),
        eq(events.slug, slug),
      ),
    );
  return row ?? null;
}
export async function getOwnApplication(access: Access) {
  const [row] = await ownApplication(db(), access);
  if (!row) return null;
  const [file] = row.transcriptId
    ? await db().select({ name: files.originalName }).from(files).where(eq(files.id, row.transcriptId))
    : [];
  return { ...row, transcriptName: file?.name ?? null };
}

const url = (pattern: RegExp, message: string) => z.string().trim().max(300).regex(pattern, message);
const RULES: Record<OptionalField, z.ZodType<string, string>> = {
  githubUrl: url(
    /^https:\/\/github\.com\/[A-Za-z0-9-]{1,39}\/?$/,
    "Adres https://github.com/kullanici biçiminde olmalı.",
  ),
  portfolioUrl: url(/^https:\/\/[^\s"'<>]+\.[^\s"'<>]+$/, "Adres https:// ile başlamalı."),
  experience: z.string().trim().max(2000, "En fazla 2000 karakter."),
  tools: z.string().trim().max(500, "En fazla 500 karakter."),
  motivation: z.string().trim().max(2000, "En fazla 2000 karakter."),
};

/** Form doğrulaması etkinliğin ayarlarından üretilir. */
export function applicationSchema(config: ApplicationConfig, email: string) {
  const optional = Object.fromEntries(
    (Object.keys(OPTIONAL_FIELDS) as OptionalField[]).map((key) => {
      const mode = config.fields[key];
      return [
        key,
        mode === "hidden"
          ? z
              .any()
              .optional()
              .transform(() => null)
          : mode === "required"
            ? z.string("Bu alan zorunlu.").trim().min(1, "Bu alan zorunlu.").pipe(RULES[key])
            : z
                .string()
                .optional()
                .transform((v) => v?.trim() || null)
                .pipe(z.null().or(RULES[key])),
      ];
    }),
  ) as unknown as Record<OptionalField, z.ZodType<string | null>>;
  const answers = z.object(
    Object.fromEntries(
      config.questions.map((q) => {
        const text = z.string("Bu soruyu yanıtlayın.").trim().max(2000, "En fazla 2000 karakter.");
        return [q.id, q.required ? text.min(1, "Bu soruyu yanıtlayın.") : text];
      }),
    ),
  );
  return z.object({
    name: z.string().trim().min(3, "Adınızı ve soyadınızı yazın.").max(120),
    studentNo: config.studentNoFromEmail
      ? z
          .any()
          .optional()
          .transform(() => email.split("@")[0]!)
      : z
          .string()
          .trim()
          .regex(/^\d{9,12}$/, "Öğrenci numaranızı rakamlarla yazın."),
    phone: z
      .string()
      .transform((v) => v.replace(/[\s()-]/g, "").replace(/^(\+?90|0)/, ""))
      .pipe(z.string().regex(/^5\d{9}$/, "Telefonu 05xx xxx xx xx biçiminde yazın."))
      .transform((v) => `+90${v}`),
    departmentId: z.uuid("Bölümünüzü seçin."),
    classYear: z.coerce.number("Sınıfınızı seçin.").int().min(1, "Sınıfınızı seçin.").max(6),
    gpa: z
      .string()
      .trim()
      .regex(/^[0-4]([.,]\d{1,2})?$/, "Ortalamayı 0,00 ile 4,00 arasında yazın.")
      .transform((v) => Number(v.replace(",", ".")))
      .refine((v) => v <= 4, "Ortalamayı 0,00 ile 4,00 arasında yazın.")
      .transform((v) => v.toFixed(2)),
    category: z.enum(Object.keys(CATEGORY_LABELS) as ["programmer", "designer"], "Kategori seçin."),
    consent: z.literal("on", "Devam etmek için onay verin."),
    ...optional,
    answers,
  });
}

/** İlk gönderim ve süre içindeki güncelleme aynı yoldan geçer. */
export async function submitApplication(access: Access, input: unknown, transcript: Upload | null) {
  const { config } = await loadSettings(db(), access.eventId);
  const { consent: _, ...data } = applicationSchema(config, access.email).parse(input);
  const [known] = await ownApplication(db(), access);
  if (!transcript && !known?.transcriptId)
    throw new AppError("INVALID", "İşaretli alanları düzeltin.", { transcript: "Transkriptinizi PDF olarak ekleyin." });
  const stored = transcript ? await storePdf(transcript) : null;
  let cleanup = async () => {};
  try {
    await db().transaction(async (tx) => {
      // Paylaşımlı kilit: süre kontrolüyle kayıt arasında etkinlik değiştirilemez, başvurular birbirini bekletmez.
      const [event] = await tx.select().from(events).where(eq(events.id, access.eventId)).for("share");
      if (!event || !isOpen(event)) throw new AppError("CONFLICT", "Başvuru süresi dışında işlem yapılamaz.");
      // Kilitli ve güncel okuma: eş zamanlı iki güncelleme aynı eski dosyayı silmeye çalışmaz.
      const [existing] = await ownApplication(tx, access).for("update");
      if (!existing && !stored)
        throw new AppError("CONFLICT", "Başvurunuz bu sırada geri çekildi. Transkriptinizi ekleyip yeniden gönderin.");
      const [department] = await tx
        .select({ id: departments.id })
        .from(departments)
        .where(and(eq(departments.id, data.departmentId), eq(departments.isActive, true)));
      if (!department)
        throw new AppError("INVALID", "İşaretli alanları düzeltin.", { departmentId: "Bölümünüzü listeden seçin." });
      const [file] = stored ? await tx.insert(files).values(stored.record).returning({ id: files.id }) : [];
      const set = {
        ...data,
        answers: data.answers as Record<string, string>,
        consentAt: new Date(),
        ...(file && { transcriptId: file.id }),
      };
      let id = existing?.id;
      if (existing) {
        const recheck =
          file ||
          existing.studentNo !== data.studentNo ||
          existing.gpa !== data.gpa ||
          existing.departmentId !== data.departmentId ||
          existing.classYear !== data.classYear;
        const done = await tx
          .update(applications)
          .set({ ...set, updatedAt: new Date(), ...(recheck && { studentCheck: "pending" as const }) })
          .where(and(eq(applications.id, existing.id), eq(applications.status, "submitted")))
          .returning({ id: applications.id });
        if (!done.length) throw new AppError("CONFLICT", "Sonuçlanan başvuru değiştirilemez.");
        if (file && existing.transcriptId) cleanup = await deleteRecord(tx, existing.transcriptId);
      } else {
        const [row] = await tx
          .insert(applications)
          .values({ ...set, eventId: event.id, email: access.email })
          .returning({ id: applications.id });
        id = row!.id;
      }
      await sendTemplate(
        tx,
        "application_received",
        access.email,
        {
          ad: data.name,
          etkinlik: event.name,
          son_tarih: formatDateTime(event.applicationEnd!),
          baglanti: `${env().APP_URL}/etkinlik/${event.slug}/basvuru`,
        },
        { eventId: event.id },
      );
      await audit(tx, {
        actorId: null,
        action: existing ? "application.updated" : "application.submitted",
        entityType: "application",
        entityId: id,
        eventId: event.id,
      });
    });
  } catch (error) {
    await stored?.discard();
    if (isUniqueViolation(error))
      throw new AppError("CONFLICT", "Bu öğrenci numarasıyla bu etkinliğe zaten başvuru yapılmış.");
    throw error;
  }
  await cleanup();
}

export async function withdrawApplication(access: Access) {
  let cleanup = async () => {};
  await db().transaction(async (tx) => {
    const [event] = await tx.select().from(events).where(eq(events.id, access.eventId)).for("share");
    if (!event || !isOpen(event)) throw new AppError("CONFLICT", "Başvuru süresi dışında işlem yapılamaz.");
    const [row] = await tx
      .delete(applications)
      .where(
        and(
          eq(applications.eventId, access.eventId),
          eq(sql`lower(${applications.email})`, access.email),
          eq(applications.status, "submitted"),
        ),
      )
      .returning();
    if (!row) throw new AppError("NOT_FOUND", "Geri çekilecek başvuru yok.");
    if (row.transcriptId) cleanup = await deleteRecord(tx, row.transcriptId);
    await audit(tx, {
      actorId: null,
      action: "application.withdrawn",
      entityType: "application",
      entityId: row.id,
      eventId: event.id,
    });
  });
  await cleanup();
}

/** Saklama süresi dolan transkriptleri siler; başvurunun geri kalanı istatistik için durur. */
export async function purgeTranscripts() {
  const { rows } = await db().execute<{ id: string; transcript_id: string }>(sql`
    select
      a.id,
      a.transcript_id
    from
      applications a
      join events e on e.id = a.event_id
      join application_settings s on s.event_id = e.id
    where
      a.transcript_id is not null
      and e.results_at + make_interval(days => (s.config ->> 'transcriptRetentionDays')::int) < now()
    limit
      200
  `);
  for (const row of rows) {
    const cleanup = await deleteRecord(db(), row.transcript_id);
    await cleanup();
  }
  return rows.length;
}
