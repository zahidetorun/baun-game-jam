import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { samplePdf } from "@/lib/sample-pdf";
import { db } from "@/server/db";
import { emailOutbox, files } from "@/server/db/schema";
import { receiveUpload, scan, storePdf } from "@/server/modules/files";
import { cachedGithub, refreshGithub } from "@/server/modules/github";
import { enqueueMail, processOutbox } from "@/server/modules/mail";
import { actorWith, makeApplication, makePublished, makeZip, resetDb } from "../helpers";

/**
 * Taklit sunucu kullanmaz: gerçek clamd, gerçek SMTP sunucusu (Mailpit) ve gerçek GitHub API'si ile konuşur.
 * Adresler verilmezse atlanır; CI üçünü de çalıştırır. Yerelde kurulum: docs/test-raporu.md.
 */
const { CLAMAV, MAILPIT, GITHUB } = vi.hoisted(() => {
  const { TEST_CLAMAV_HOST, TEST_SMTP_URL, TEST_MAILPIT_URL, TEST_GITHUB_LOGIN } = process.env;
  process.env.CLAMAV_HOST = TEST_CLAMAV_HOST ?? "";
  process.env.SMTP_URL = TEST_SMTP_URL ?? "";
  return { CLAMAV: TEST_CLAMAV_HOST, MAILPIT: TEST_SMTP_URL && TEST_MAILPIT_URL, GITHUB: TEST_GITHUB_LOGIN };
});
beforeEach(resetDb);

// Zararsız standart deneme imzası; bu dosya da karantinaya alınmasın diye parçalı yazılır.
const EICAR = ["X5O!P%@AP[4\\PZX54(P^)7CC)7}$", "EICAR-STANDARD-ANTIVIRUS-TEST-FILE", "!$H+H*"].join("");

describe.skipIf(!CLAMAV)("gerçek ClamAV", () => {
  it("zararlı imzayı bulur, temiz dosyayı geçirir", async () => {
    expect(await scan(Buffer.from(EICAR), CLAMAV!)).toBe(false);
    expect(await scan(samplePdf("Transkript"), CLAMAV!)).toBe(true);
  });
  it("oyun arşivinin içindeki zararlı dosyayı reddeder ve iz bırakmaz", async () => {
    const event = await makePublished(true),
      actor = await actorWith(["participant", event.id]);
    const upload = async (entries: Record<string, string>) =>
      receiveUpload(actor, "game", "oyun.zip", Readable.from([await makeZip(entries)]));
    await expect(upload({ "index.html": "<h1>Oyun</h1>", "veri.com": EICAR })).rejects.toThrow("zararlı içerik");
    expect(await db().select().from(files)).toHaveLength(0);
    expect((await upload({ "index.html": "<h1>Oyun</h1>" })).kind).toBe("game");
  });
  it("temiz transkripti kabul eder", async () => {
    const stored = await storePdf({ name: "transkript.pdf", bytes: samplePdf("Transkript") });
    expect(stored.record.mime).toBe("application/pdf");
    await stored.discard();
  });
});

describe.skipIf(!MAILPIT)("gerçek SMTP", () => {
  it("kuyruktaki e-posta Türkçe karakterleri bozulmadan alıcıya ulaşır", async () => {
    const recipient = `${randomUUID()}@ogr.balikesir.edu.tr`,
      subject = "Başvurunuz kabul edildi: ğüşıöç İĞÜŞÖÇ",
      body = "Merhaba Çağrı,\n\nKatılımınızı onaylayın: http://localhost:3000/onay?token=abc";
    await enqueueMail(db(), { recipient, subject, body });
    expect(await processOutbox()).toEqual({ claimed: 1, sent: 1 });
    const get = (path: string) => fetch(`${MAILPIT}/api/v1/${path}`).then((r) => r.json());
    const { messages } = await get(`search?query=${encodeURIComponent(`to:${recipient}`)}`);
    expect(messages).toHaveLength(1);
    expect(messages[0].Subject).toBe(subject);
    const message = await get(`message/${messages[0].ID}`);
    expect(message.From.Name).toBe("BAÜN Game Jam");
    expect(message.Text.replace(/\r/g, "").trim()).toBe(body);
    // Tek kullanımlık bağlantı, gönderimden sonra veritabanında kalmaz.
    const [row] = await db().select().from(emailOutbox).where(eq(emailOutbox.recipient, recipient));
    expect(row).toMatchObject({ status: "sent", body: null });
  });
});

describe.skipIf(!GITHUB)("gerçek GitHub API", () => {
  it("adayın herkese açık özetini alır ve saklar", async () => {
    const event = await makePublished(true),
      actor = await actorWith(["organizer", event.id]),
      githubUrl = `https://github.com/${GITHUB}`;
    const application = await makeApplication(event.id, { githubUrl });
    await refreshGithub(actor, application.id);
    const summary = await cachedGithub(githubUrl);
    expect(summary!.data.publicRepos).toBeGreaterThan(0);
    expect(summary!.data.repos.every((r) => r.url.startsWith(`https://github.com/`))).toBe(true);
  });
});
