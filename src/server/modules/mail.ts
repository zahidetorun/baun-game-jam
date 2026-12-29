import { mkdir, writeFile } from "node:fs/promises";
import { and, count, desc, eq, inArray, lte, or, sql } from "drizzle-orm";
import nodemailer from "nodemailer";
import { authorize, type Actor } from "@/server/auth/permissions";
import { db, type Executor } from "@/server/db";
import { emailOutbox } from "@/server/db/schema";
import { env } from "@/server/env";
import { AppError } from "@/server/errors";
import { audit } from "./audit";

export type Mail = { recipient: string; subject: string; body: string };
export type Transport = (mail: Mail) => Promise<void>;
export const MAX_ATTEMPTS = 5;

/** Asıl işlemle aynı transaction'da kuyruğa yazar; SMTP arızası asıl kaydı bozamaz. */
export const enqueueMail = (tx: Executor, mail: Mail) => tx.insert(emailOutbox).values(mail);

/** Gerçek posta kutusu olamayacak, ayrılmış alan adları (RFC 2606). Örnek veriler `.test` kullanır. */
const isReserved = (recipient: string) => /\.(test|example|invalid|localhost)$/i.test(recipient.trim());
class UndeliverableAddress extends Error {}

const defaultTransport: Transport = async (mail) => {
  const { SMTP_URL, MAIL_FROM, NODE_ENV } = env();
  if (SMTP_URL) {
    // SMTP sunucusuna verilirse her ileti için gönderen hesaba "teslim edilemedi" postası döner.
    if (isReserved(mail.recipient)) throw new UndeliverableAddress("Örnek adres: gerçek e-posta gönderilmedi.");
    const smtp = nodemailer.createTransport(SMTP_URL, { connectionTimeout: 10_000, socketTimeout: 15_000 } as object);
    await smtp.sendMail({ from: MAIL_FROM, to: mail.recipient, subject: mail.subject, text: mail.body });
  } else if (NODE_ENV === "production") {
    throw new Error("SMTP_URL tanımlı değil.");
  } else {
    await mkdir(".mail", { recursive: true });
    await writeFile(
      `.mail/${Date.now()}-${mail.recipient.replace(/[^a-z0-9@.-]/gi, "_")}.txt`,
      `Kime: ${mail.recipient}\nKonu: ${mail.subject}\n\n${mail.body}\n`,
    );
  }
};

/** Kuyruğu işler. SKIP LOCKED sayesinde iki işçi aynı postayı göndermez. */
export async function processOutbox(transport: Transport = defaultTransport, limit = 20) {
  // Zaman karşılaştırmaları veritabanı saatiyle yapılır; sunucu saatleri arasındaki fark kuyruğu etkilemez.
  const claimed = await db().transaction(async (tx) => {
    const due = await tx
      .select({ id: emailOutbox.id })
      .from(emailOutbox)
      // "sending" durumunda kalan kayıt, çöken bir işçiden artakalmıştır; kira süresi dolunca yeniden alınır.
      .where(and(inArray(emailOutbox.status, ["pending", "sending"]), lte(emailOutbox.nextAttemptAt, sql`now()`)))
      .orderBy(emailOutbox.createdAt)
      .limit(limit)
      .for("update", { skipLocked: true });
    if (!due.length) return [];
    return tx
      .update(emailOutbox)
      .set({
        status: "sending",
        attempts: sql`${emailOutbox.attempts} + 1`,
        nextAttemptAt: sql`now() + interval '5 minutes'`,
      })
      .where(
        inArray(
          emailOutbox.id,
          due.map((d) => d.id),
        ),
      )
      .returning();
  });

  let sent = 0;
  for (const mail of claimed) {
    try {
      await transport({ recipient: mail.recipient, subject: mail.subject, body: mail.body ?? "" });
      await db()
        .update(emailOutbox)
        .set({ status: "sent", sentAt: new Date(), body: null, lastError: null })
        .where(eq(emailOutbox.id, mail.id));
      sent++;
    } catch (error) {
      // Örnek adres yeniden denenmez; sonuç değişmez.
      const giveUp = error instanceof UndeliverableAddress || mail.attempts >= MAX_ATTEMPTS;
      await db()
        .update(emailOutbox)
        .set({
          status: giveUp ? "failed" : "pending",
          nextAttemptAt: sql`now() + make_interval(mins => ${2 ** mail.attempts})`,
          lastError: (error instanceof Error ? error.message : "Bilinmeyen hata").slice(0, 300),
        })
        .where(eq(emailOutbox.id, mail.id));
    }
  }
  return { claimed: claimed.length, sent };
}

export async function listMail(actor: Actor | null, page = 1, pageSize = 30) {
  authorize(actor, "email.manage");
  // Gövde bilerek seçilmez: tek kullanımlık bağlantı içerebilir.
  const rows = await db()
    .select({
      id: emailOutbox.id,
      recipient: emailOutbox.recipient,
      subject: emailOutbox.subject,
      status: emailOutbox.status,
      attempts: emailOutbox.attempts,
      lastError: emailOutbox.lastError,
      createdAt: emailOutbox.createdAt,
    })
    .from(emailOutbox)
    .orderBy(desc(emailOutbox.createdAt))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  const [total] = await db().select({ n: count() }).from(emailOutbox);
  return { rows, total: total!.n, pageSize };
}

export async function retryMail(actor: Actor | null, id: string) {
  authorize(actor, "email.manage");
  await db().transaction(async (tx) => {
    const updated = await tx
      .update(emailOutbox)
      .set({ status: "pending", attempts: 0, nextAttemptAt: sql`now()` })
      .where(and(eq(emailOutbox.id, id), or(eq(emailOutbox.status, "failed"), eq(emailOutbox.status, "pending"))))
      .returning({ id: emailOutbox.id });
    if (!updated.length) throw new AppError("CONFLICT", "Bu e-posta yeniden gönderilemez.");
    await audit(tx, { actorId: actor.id, action: "email.retry", entityType: "email", entityId: id });
  });
}
