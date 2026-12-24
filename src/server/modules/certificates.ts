import { randomInt } from "node:crypto";
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { fillTemplate } from "@/lib/email-templates";
import { formatDate } from "@/lib/dates";
import { authorize, can, type Actor } from "@/server/auth/permissions";
import { db, type Executor, type Tx } from "@/server/db";
import {
  certificates,
  certificateTemplates,
  eventResults,
  events,
  users,
  type CertificateSnapshot,
} from "@/server/db/schema";
import { AppError } from "@/server/errors";
import { summarize } from "./attendance";
import { audit } from "./audit";
import { notify } from "./notifications";
import { loadEventSettings } from "./settings";
import { writableEvent } from "./trainings";

export const KINDS = {
  participant: "Katılım belgesi",
  instructor: "Eğitmen belgesi",
  assistant: "Yardımcı eğitmen belgesi",
  jury: "Jüri belgesi",
  award: "Ödül belgesi",
} as const;
export type Kind = keyof typeof KINDS;
export const VARS = ["ad", "etkinlik", "yil", "tarih", "odul", "oyun", "saat"];
const DEFAULTS: Record<Kind, { title: string; body: string }> = {
  participant: {
    title: "Katılım Belgesi",
    body: "{{tarih}} tarihinde tamamlanan {{etkinlik}} {{yil}} eğitim kampına ve Game Jam yarışmasına katılmıştır.",
  },
  instructor: {
    title: "Teşekkür Belgesi",
    body: "{{etkinlik}} {{yil}} kapsamında eğitmen olarak görev almış, {{saat}} saat eğitim vermiştir.",
  },
  assistant: {
    title: "Teşekkür Belgesi",
    body: "{{etkinlik}} {{yil}} kapsamında yardımcı eğitmen olarak görev almış, {{saat}} saat eğitime destek vermiştir.",
  },
  jury: { title: "Teşekkür Belgesi", body: "{{etkinlik}} {{yil}} yarışmasında jüri üyesi olarak görev almıştır." },
  award: {
    title: "Başarı Belgesi",
    body: "{{etkinlik}} {{yil}} yarışmasında {{oyun}} oyunuyla {{odul}} ödülünü kazanmıştır.",
  },
};
// Karışan karakterler (0/O, 1/I) yoktur; 12 karakter ≈ 60 bit, tahmin edilemez.
const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const newNumber = (year: number) =>
  `BAUN-${year}-${Array.from({ length: 12 }, (_, i) => (i === 6 ? "-" : "") + ALPHABET[randomInt(32)]).join("")}`;

export async function readTemplates(tx: Executor, eventId: string) {
  const rows = await tx.select().from(certificateTemplates).where(eq(certificateTemplates.eventId, eventId));
  return Object.fromEntries(
    (Object.keys(KINDS) as Kind[]).map((k) => {
      const r = rows.find((x) => x.kind === k);
      return [
        k,
        {
          title: r?.title ?? DEFAULTS[k].title,
          body: r?.body ?? DEFAULTS[k].body,
          signer: r?.signer ?? "",
          signerTitle: r?.signerTitle ?? "",
        },
      ];
    }),
  ) as Record<Kind, { title: string; body: string; signer: string; signerTitle: string }>;
}
export async function saveCertificateTemplate(actor: Actor | null, eventId: string, input: unknown) {
  authorize(actor, "certificate.manage", eventId);
  const data = z
    .object({
      kind: z.enum(Object.keys(KINDS) as [Kind, ...Kind[]]),
      title: z.string().trim().min(3, "Başlığı yazın.").max(80),
      body: z.string().trim().min(10, "Metni yazın.").max(600),
      signer: z.string().trim().max(80).default(""),
      signerTitle: z.string().trim().max(100).default(""),
    })
    .superRefine((v, ctx) => {
      for (const [, n] of v.body.matchAll(/\{\{(\w+)\}\}/g))
        if (!VARS.includes(n!)) ctx.addIssue({ code: "custom", path: ["body"], message: `{{${n}}} kullanılamaz.` });
    })
    .parse(input);
  await db().transaction(async (tx) => {
    await writableEvent(tx, eventId);
    const { kind, ...set } = data;
    await tx
      .insert(certificateTemplates)
      .values({ eventId, kind, ...set })
      .onConflictDoUpdate({ target: [certificateTemplates.eventId, certificateTemplates.kind], set });
  });
}

/** Koşulları sağlayan herkes. Yinelenmeyi veritabanı kısıtı önler, tekrar çalıştırmak zararsızdır. */
async function eligible(tx: Tx, eventId: string) {
  const { certificates: rule } = await loadEventSettings(tx, eventId),
    summary = await summarize(tx, eventId);
  const withGame = new Set(
    (
      await tx.execute<{ user_id: string }>(
        sql`
          select
            m.user_id
          from
            team_members m
            join games g on g.team_id = m.team_id
          where
            m.event_id = ${eventId}
            and m.left_at is null
            and g.final_version_id is not null
        `,
      )
    ).rows.map((r) => r.user_id),
  );
  const participants = summary.rows
    .filter(
      (r) =>
        (!rule.requireAttendance || r.held === 0 || (r.ratio ?? 100) >= summary.threshold) &&
        (!rule.requireGame || withGame.has(r.user_id)),
    )
    .map((r) => ({
      userId: r.user_id,
      kind: "participant" as Kind,
      awardId: null as string | null,
      vars: {} as Record<string, string>,
    }));
  const staff = (
    await tx.execute<{ user_id: string; role: "instructor" | "assistant"; minutes: number }>(
      sql`
        select
          s.user_id,
          s.role,
          sum(
            coalesce(
              p.actual_minutes,
              extract(
                epoch
                from
                  t.ends_at - t.starts_at
              ) / 60
            )
          )::float8 as minutes
        from
          training_staff s
          join trainings t on t.id = s.training_id
          left join pay_entries p on p.training_id = t.id
          and p.user_id = s.user_id
        where
          t.event_id = ${eventId}
          and t.cancelled_at is null
          and t.ends_at <= now()
        group by
          s.user_id,
          s.role
      `,
    )
  ).rows.map((r) => ({
    userId: r.user_id,
    kind: r.role as Kind,
    awardId: null,
    vars: { saat: (r.minutes / 60).toLocaleString("tr-TR", { maximumFractionDigits: 1 }) },
  }));
  const jury = (
    await tx.execute<{ jury_id: string }>(
      sql`
        select distinct
          r.jury_id
        from
          jury_reviews r
          join games g on g.id = r.game_id
        where
          g.event_id = ${eventId}
          and r.submitted_at is not null
      `,
    )
  ).rows.map((r) => ({ userId: r.jury_id, kind: "jury" as Kind, awardId: null, vars: {} }));
  const winners = (
    await tx.execute<{ user_id: string; award_id: string; award: string; game: string }>(
      sql`
        select
          m.user_id,
          a.id as award_id,
          a.name as award,
          g.title as game
        from
          award_winners w
          join awards a on a.id = w.award_id
          join games g on g.id = w.game_id
          join team_members m on m.team_id = g.team_id
          and m.left_at is null
        where
          a.event_id = ${eventId}
      `,
    )
  ).rows.map((r) => ({
    userId: r.user_id,
    kind: "award" as Kind,
    awardId: r.award_id,
    vars: { odul: r.award, oyun: r.game },
  }));
  return [...participants, ...staff, ...jury, ...winners];
}
export async function issueIn(tx: Tx, event: typeof events.$inferSelect) {
  const [people, templates] = [await eligible(tx, event.id), await readTemplates(tx, event.id)];
  const names = new Map((await tx.select({ id: users.id, name: users.name }).from(users)).map((u) => [u.id, u.name]));
  let issued = 0;
  for (const p of people) {
    const t = templates[p.kind],
      name = names.get(p.userId)!,
      vars = {
        ad: name,
        etkinlik: event.name,
        yil: String(event.year),
        tarih: formatDate(event.jamEnd ?? new Date()),
        ...p.vars,
      };
    const snapshot: CertificateSnapshot = {
      name,
      title: t.title,
      text: fillTemplate(t.body, vars),
      signer: t.signer,
      signerTitle: t.signerTitle,
      event: `${event.name} ${event.year}`,
    };
    const added = await tx
      .insert(certificates)
      .values({
        number: newNumber(event.year),
        eventId: event.id,
        userId: p.userId,
        kind: p.kind,
        awardId: p.awardId,
        snapshot,
      })
      .onConflictDoNothing()
      .returning();
    if (added.length) {
      issued++;
      await notify(tx, [p.userId], {
        eventId: event.id,
        href: "/panel/belgelerim",
        title: `Belgeniz hazır: ${t.title}`,
        body: `${event.name} ${event.year}`,
      });
    }
  }
  return issued;
}
async function assertResults(tx: Tx, event: typeof events.$inferSelect) {
  if (
    !event.resultsAt ||
    event.resultsAt > new Date() ||
    !(await tx.$count(eventResults, eq(eventResults.eventId, event.id)))
  )
    throw new AppError("CONFLICT", "Belgeler, sonuçlar açıklandıktan sonra oluşturulur.");
}
export async function issueCertificates(actor: Actor | null, eventId: string) {
  authorize(actor, "certificate.manage", eventId);
  return db().transaction(async (tx) => {
    const event = await writableEvent(tx, eventId, "update");
    await assertResults(tx, event);
    const n = await issueIn(tx, event);
    await audit(tx, {
      actorId: actor.id,
      action: "certificate.issued",
      entityType: "event",
      entityId: eventId,
      eventId,
      data: { count: n },
    });
    return n;
  });
}
/** İşçi: sonuçları açıklanan etkinlikte koşulu sağlayanlara belgeyi kendiliğinden tanımlar. */
export async function issueAutomatically() {
  const due = await db()
    .select({ id: events.id })
    .from(events)
    .innerJoin(eventResults, eq(eventResults.eventId, events.id))
    .where(
      and(
        eq(events.status, "published"),
        sql`${events.resultsAt} <= now()`,
        sql`not exists (select 1 from certificates c where c.event_id = ${events.id})`,
      ),
    );
  let n = 0;
  for (const { id } of due)
    n += await db().transaction(async (tx) => issueIn(tx, await writableEvent(tx, id, "update")));
  return n;
}
/** İptal arşivdeki etkinlikte de yapılabilir; belge silinmez, geçersiz görünür. */
export async function revokeCertificate(actor: Actor | null, id: string, input: unknown) {
  const [row] = z.uuid().safeParse(id).success
    ? await db().select().from(certificates).where(eq(certificates.id, id))
    : [];
  if (!row) throw new AppError("NOT_FOUND", "Belge bulunamadı.");
  authorize(actor, "certificate.manage", row.eventId);
  const { reason } = z
    .object({ reason: z.string().trim().min(10, "Gerekçeyi en az 10 karakterle açıklayın.").max(300) })
    .parse(input);
  await db().transaction(async (tx) => {
    const done = await tx
      .update(certificates)
      .set({ revokedAt: new Date(), revokeReason: reason })
      .where(and(eq(certificates.id, id), isNull(certificates.revokedAt)))
      .returning();
    if (!done.length) throw new AppError("CONFLICT", "Belge zaten iptal edilmiş.");
    await notify(tx, [row.userId], {
      eventId: row.eventId,
      href: "/panel/belgelerim",
      title: "Belgeniz iptal edildi",
      body: reason,
    });
    await audit(tx, {
      actorId: actor!.id,
      action: "certificate.revoked",
      entityType: "certificate",
      entityId: id,
      eventId: row.eventId,
      data: { number: row.number, reason },
    });
  });
}
const select = {
  id: certificates.id,
  number: certificates.number,
  kind: certificates.kind,
  snapshot: certificates.snapshot,
  issuedAt: certificates.issuedAt,
  revokedAt: certificates.revokedAt,
  revokeReason: certificates.revokeReason,
  userId: certificates.userId,
  eventId: certificates.eventId,
};
export const myCertificates = (actor: Actor) =>
  db().select(select).from(certificates).where(eq(certificates.userId, actor.id)).orderBy(desc(certificates.issuedAt));
export async function listCertificates(actor: Actor | null, eventId: string) {
  authorize(actor, "certificate.manage", eventId);
  return db()
    .select(select)
    .from(certificates)
    .where(eq(certificates.eventId, eventId))
    .orderBy(asc(certificates.kind), asc(certificates.issuedAt));
}
/** Herkese açık doğrulama: yalnızca belgede yazanlar ve geçerlilik. */
export async function verifyCertificate(number: string) {
  const [row] = await db()
    .select(select)
    .from(certificates)
    .where(eq(certificates.number, number.trim().toUpperCase()));
  return row
    ? {
        number: row.number,
        name: row.snapshot.name,
        title: row.snapshot.title,
        event: row.snapshot.event,
        issuedAt: row.issuedAt,
        revokedAt: row.revokedAt,
      }
    : null;
}
export async function certificateFor(actor: Actor | null, number: string) {
  const [row] = await db().select(select).from(certificates).where(eq(certificates.number, number));
  if (!actor || !row || (row.userId !== actor.id && !can(actor, "certificate.manage", row.eventId)))
    throw new AppError("NOT_FOUND", "Belge bulunamadı.");
  if (row.revokedAt) throw new AppError("CONFLICT", "Bu belge iptal edildi.");
  return row;
}
