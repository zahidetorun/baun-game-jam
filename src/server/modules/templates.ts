import { and, eq, isNull, or } from "drizzle-orm";
import { z } from "zod";
import { EMAIL_TEMPLATES, fillTemplate, type TemplateKey } from "@/lib/email-templates";
import { authorize, type Actor } from "@/server/auth/permissions";
import { db, type Executor } from "@/server/db";
import { emailOutbox, emailTemplates } from "@/server/db/schema";
import { audit } from "./audit";

/** Etkinliğe özel şablon, yoksa sistem geneli, o da yoksa koddaki varsayılan. */
async function resolve(tx: Executor, key: TemplateKey, eventId: string | null) {
  const rows = await tx
    .select()
    .from(emailTemplates)
    .where(
      and(
        eq(emailTemplates.key, key),
        eventId
          ? or(eq(emailTemplates.eventId, eventId), isNull(emailTemplates.eventId))
          : isNull(emailTemplates.eventId),
      ),
    );
  return rows.find((r) => r.eventId) ?? rows[0] ?? EMAIL_TEMPLATES[key];
}

/** Asıl işlemle aynı transaction'da kuyruğa yazar; SMTP arızası asıl kaydı bozamaz. */
export async function sendTemplate(
  tx: Executor,
  key: TemplateKey,
  recipient: string,
  vars: Record<string, string>,
  options: { eventId?: string | null; dedupeKey?: string } = {},
) {
  const template = await resolve(tx, key, options.eventId ?? null);
  // Konu satırına satır sonu girerse başlık enjeksiyonu olur.
  const subject = fillTemplate(template.subject, vars)
    .replace(/[\r\n]+/g, " ")
    .slice(0, 200);
  await tx
    .insert(emailOutbox)
    .values({ recipient, subject, body: fillTemplate(template.body, vars), dedupeKey: options.dedupeKey })
    .onConflictDoNothing();
}

const scopeOf = (actor: Actor | null, eventId: string | null) =>
  eventId ? authorize(actor, "announcement.manage", eventId) : authorize(actor, "email.manage");

export async function listTemplates(actor: Actor | null, eventId: string | null) {
  scopeOf(actor, eventId);
  return Promise.all(
    (Object.keys(EMAIL_TEMPLATES) as TemplateKey[]).map(async (key) => {
      const { subject, body } = await resolve(db(), key, eventId);
      return { key, label: EMAIL_TEMPLATES[key].label, vars: EMAIL_TEMPLATES[key].vars, subject, body };
    }),
  );
}
export async function saveTemplate(actor: Actor | null, eventId: string | null, input: unknown) {
  scopeOf(actor, eventId);
  const data = z
    .object({
      key: z.enum(Object.keys(EMAIL_TEMPLATES) as [TemplateKey, ...TemplateKey[]]),
      subject: z
        .string()
        .trim()
        .min(3, "Konuyu yazın.")
        .max(200)
        .refine((v) => !/[\r\n]/.test(v), "Konu tek satır olmalı."),
      body: z.string().trim().min(10, "Metni yazın.").max(5000),
    })
    .superRefine((v, ctx) => {
      const { vars, required } = EMAIL_TEMPLATES[v.key] as { vars: string[]; required?: string };
      for (const field of ["subject", "body"] as const)
        for (const [, name] of v[field].matchAll(/\{\{(\w+)\}\}/g))
          if (!vars.includes(name!))
            ctx.addIssue({ code: "custom", path: [field], message: `{{${name}}} bu şablonda kullanılamaz.` });
      if (required && !v.body.includes(`{{${required}}}`))
        ctx.addIssue({ code: "custom", path: ["body"], message: `Metinde {{${required}}} bulunmalı.` });
    })
    .parse(input);
  await db()
    .insert(emailTemplates)
    .values({ ...data, eventId })
    .onConflictDoUpdate({
      target: [emailTemplates.key, emailTemplates.eventId],
      set: { subject: data.subject, body: data.body, updatedAt: new Date() },
    });
  await audit(db(), {
    actorId: actor!.id,
    action: "template.changed",
    entityType: "template",
    entityId: data.key,
    eventId: eventId ?? undefined,
  });
}
