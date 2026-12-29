import { eq } from "drizzle-orm";
import { beforeEach, expect, it, vi } from "vitest";
import { db } from "@/server/db";
import { emailOutbox } from "@/server/db/schema";
import { enqueueMail, processOutbox, retryMail } from "@/server/modules/mail";
import { actorWith, resetDb } from "../helpers";

const { sendMail } = vi.hoisted(() => {
  process.env.SMTP_URL = "smtp://kullanici:parola@smtp.jam.test:587";
  return { sendMail: vi.fn(async (_: { to: string }) => {}) };
});
vi.mock("nodemailer", () => ({ default: { createTransport: () => ({ sendMail }) } }));

beforeEach(async () => {
  await resetDb();
  sendMail.mockClear();
});

it("SMTP açıkken örnek adrese gönderilmez, gerçek adrese gönderilir", async () => {
  const ornek = "202300000104@ogr.jam.test",
    gercek = "202300000777@ogr.balikesir.edu.tr";
  const row = async (to: string) => (await db().select().from(emailOutbox).where(eq(emailOutbox.recipient, to)))[0]!;
  for (const recipient of [ornek, gercek]) await enqueueMail(db(), { recipient, subject: "Konu", body: "Gövde" });

  expect(await processOutbox()).toEqual({ claimed: 2, sent: 1 });
  expect(sendMail.mock.calls.map(([m]) => m.to)).toEqual([gercek]);
  expect(await row(gercek)).toMatchObject({ status: "sent" });
  // Yeniden denenmez ve "gönderildi" görünmez.
  expect(await row(ornek)).toMatchObject({ status: "failed", attempts: 1, lastError: expect.stringMatching(/Örnek/) });
  expect(await processOutbox()).toEqual({ claimed: 0, sent: 0 });

  // Panelden elle yeniden göndermek de aynı denetimden geçer.
  await retryMail(await actorWith(["admin", null]), (await row(ornek)).id);
  await processOutbox();
  expect(sendMail).toHaveBeenCalledTimes(1);
});
