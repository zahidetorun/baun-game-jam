import { readdir } from "node:fs/promises";
import { createServer } from "node:net";
import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "@/lib/application";
import { samplePdf } from "@/lib/sample-pdf";
import { db } from "@/server/db";
import { applicationAccess, applications, emailOutbox, events, files, users } from "@/server/db/schema";
import { getSettings, saveSettings } from "@/server/modules/application-settings";
import {
  getOwnApplication,
  openAccess,
  prepareAccess,
  purgeTranscripts,
  resolveAccess,
  sendAccessLink,
  submitApplication,
  withdrawApplication,
} from "@/server/modules/applications";
import { assertSafePdf, scan, storePdf } from "@/server/modules/files";
import { refreshGithub, cachedGithub } from "@/server/modules/github";
import { eraseExpiredApplications } from "@/server/modules/privacy";
import { getApplication, listApplications, readTranscript } from "@/server/modules/selection";
import { actorWith, expectCode, makeApplication, makeDepartment, makePublished, makeUser, resetDb } from "../helpers";

beforeEach(resetDb);
const EMAIL = "202310100001@ogr.balikesir.edu.tr";
const pdf = () => ({ name: "transkript.pdf", bytes: samplePdf("Transkript") });
const input = async (set: Record<string, unknown> = {}) => ({
  name: "Aday Kişi",
  phone: "0555 123 45 67",
  departmentId: (await makeDepartment()).id,
  classYear: "2",
  gpa: "3,25",
  category: "programmer",
  consent: "on",
  answers: {},
  ...set,
});
const stored = async () => (await readdir(process.env.STORAGE_DIR!)).length;

describe("başvuru bağlantısı", () => {
  it("üniversite dışı ve numarasız adresi reddeder", async () => {
    const e = await makePublished(true);
    await expectCode(prepareAccess(e.slug, { email: "biri@gmail.com" }, null), "INVALID");
    await expectCode(prepareAccess(e.slug, { email: "biri@sahte-ogr.balikesir.edu.tr" }, null), "INVALID");
    await expectCode(prepareAccess(e.slug, { email: "takma.ad@ogr.balikesir.edu.tr" }, null), "INVALID");
  });
  it("bir kez kullanılır ve yalnızca kendi etkinliğini açar", async () => {
    const e = await makePublished(true),
      other = await makePublished(true);
    await sendAccessLink(await prepareAccess(e.slug, { email: EMAIL }, null));
    const token = (await db().select().from(emailOutbox))[0]!.body!.match(/token=(\S+)/)![1]!;
    const { session } = await openAccess(token);
    await expectCode(openAccess(token), "INVALID");
    expect(await resolveAccess(session, e.slug)).toEqual({ eventId: e.id, email: EMAIL });
    expect(await resolveAccess(session, other.slug)).toBeNull();
    await db()
      .update(applicationAccess)
      .set({ sessionExpiresAt: new Date(0) });
    expect(await resolveAccess(session, e.slug)).toBeNull();
  });
});

describe("başvuru formu", () => {
  it("numarayı e-postadan alır, formdan gelen numarayı yok sayar", async () => {
    const e = await makePublished(true),
      access = { eventId: e.id, email: EMAIL };
    await submitApplication(access, await input({ studentNo: "999999999999", status: "accepted" }), pdf());
    expect(await getOwnApplication(access)).toMatchObject({
      studentNo: "202310100001",
      gpa: "3.25",
      phone: "+905551234567",
      status: "submitted",
    });
  });
  it("eş zamanlı iki gönderim tek başvuru ve tek dosya bırakır", async () => {
    const e = await makePublished(true),
      access = { eventId: e.id, email: EMAIL },
      data = await input(),
      before = await stored();
    const results = await Promise.allSettled([
      submitApplication(access, data, pdf()),
      submitApplication(access, data, pdf()),
    ]);
    // İkincisi ya mükerrer diye reddedilir ya da güncelleme sayılır; ikisi de tek kayıtla biter.
    expect(results.some((r) => r.status === "fulfilled")).toBe(true);
    expect(await db().select().from(applications)).toHaveLength(1);
    expect((await stored()) - before).toBe(1);
    await Promise.all([1, 2, 3].map(() => submitApplication(access, data, pdf())));
    expect(await db().select().from(files)).toHaveLength(1);
    expect((await stored()) - before).toBe(1);
  });
  it("güncelleme eski transkripti siler ve öğrencilik kontrolünü sıfırlar", async () => {
    const e = await makePublished(true),
      access = { eventId: e.id, email: EMAIL },
      data = await input(),
      before = await stored();
    await submitApplication(access, data, pdf());
    await db().update(applications).set({ studentCheck: "verified" });
    await submitApplication(access, { ...data, phone: "05550000000" }, null);
    expect((await getOwnApplication(access))!.studentCheck).toBe("verified");
    await submitApplication(access, data, pdf());
    expect((await getOwnApplication(access))!.studentCheck).toBe("pending");
    expect((await stored()) - before).toBe(1);
  });
  it("süre dolunca ne gönderilir ne değişir ne geri çekilir", async () => {
    const e = await makePublished(false),
      access = { eventId: e.id, email: EMAIL };
    await expectCode(submitApplication(access, await input(), pdf()), "CONFLICT");
    await expectCode(withdrawApplication(access), "CONFLICT");
  });
  it("ayarda zorunlu yapılan alanı ve özel soruyu ister", async () => {
    const e = await makePublished(
      true,
      {},
      {
        fields: { ...DEFAULT_CONFIG.fields, motivation: "required" },
        questions: [{ id: "s1", label: "Soru", long: false, required: true }],
      },
    );
    const access = { eventId: e.id, email: EMAIL };
    const error = await submitApplication(access, await input(), pdf()).catch((x) => x);
    expect(error.issues.map((i: { path: string[] }) => i.path.join(".")).sort()).toEqual(["answers.s1", "motivation"]);
    await submitApplication(access, await input({ motivation: "İstiyorum", answers: { s1: "Yanıt" } }), pdf());
  });
  it("geri çekince kayıt ve dosya silinir", async () => {
    const e = await makePublished(true),
      access = { eventId: e.id, email: EMAIL },
      before = await stored();
    await submitApplication(access, await input(), pdf());
    await withdrawApplication(access);
    expect(await getOwnApplication(access)).toBeNull();
    expect(await stored()).toBe(before);
  });
});

describe("dosya güvenliği", () => {
  it("PDF olmayan, boş, çok büyük ve etkin içerikli dosyayı reddeder", () => {
    const evil = (s: string) => Buffer.concat([Buffer.from(`%PDF-1.4\n${s}\n`), samplePdf("x")]);
    expect(() => assertSafePdf(pdf())).not.toThrow();
    for (const bytes of [
      Buffer.alloc(0),
      Buffer.from("<script>alert(1)</script>%%EOF"),
      Buffer.from("MZ program"),
      evil("<< /S /JavaScript /JS (app.alert(1)) >>"),
      evil("<< /S /#4AavaScript >>"),
      evil("<< /S /Launch >>"),
    ])
      expect(() => assertSafePdf({ name: "a.pdf", bytes })).toThrow();
  });
  it("10 MB üzerindeki transkripti reddeder", () =>
    expect(
      storePdf({ name: "a.pdf", bytes: Buffer.concat([samplePdf("x"), Buffer.alloc(10 * 1024 * 1024)]) }),
    ).rejects.toThrow("10 MB"));
  it("ClamAV yanıtını yorumlar; tarayıcı kapalıysa hata verir", async () => {
    for (const [reply, clean] of [
      ["stream: OK\0", true],
      ["stream: Eicar-Test FOUND\0", false],
    ] as const) {
      const server = createServer((s) => {
        let n = 0;
        s.on("data", (d) => {
          n += d.length;
          if (n >= 10 + 4 + 5 + 4) s.end(reply);
        });
      });
      await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
      expect(await scan(Buffer.from("merha"), `127.0.0.1:${(server.address() as { port: number }).port}`)).toBe(clean);
      server.close();
    }
    await expect(scan(Buffer.from("x"), "127.0.0.1:1")).rejects.toThrow();
  });
  it("transkripti yalnızca kendi etkinliğinin organizatörü açar ve açılış kaydedilir", async () => {
    const e = await makePublished(true),
      other = await makePublished(true),
      access = { eventId: e.id, email: EMAIL };
    await submitApplication(access, await input(), pdf());
    const id = (await getOwnApplication(access))!.id;
    await expectCode(readTranscript(await actorWith(["organizer", other.id]), id), "FORBIDDEN");
    await expectCode(readTranscript(await actorWith(["jury", e.id], ["participant", e.id]), id), "FORBIDDEN");
    await expectCode(readTranscript(null, id), "UNAUTHENTICATED");
    expect((await readTranscript(await actorWith(["organizer", e.id]), id)).bytes.subarray(0, 4).toString()).toBe(
      "%PDF",
    );
    const { rows } = await db().execute(sql`select 1 from audit_logs where action = 'transcript.viewed'`);
    expect(rows).toHaveLength(1);
  });
  it("saklama süresi dolan transkript silinir, başvuru kalır", async () => {
    const e = await makePublished(true),
      before = await stored();
    await submitApplication({ eventId: e.id, email: EMAIL }, await input(), pdf());
    expect(await purgeTranscripts()).toBe(0);
    await db().execute(
      sql`
        update events
        set
          application_start = null,
          application_end = null,
          training_start = null,
          training_end = null,
          jam_start = null,
          jam_end = null,
          results_at = now() - interval '181 days'
        where
          id = ${e.id}
      `,
    );
    expect(await purgeTranscripts()).toBe(1);
    expect(await stored()).toBe(before);
    expect(await db().select().from(files)).toHaveLength(0);
    expect((await db().select().from(applications))[0]!.transcriptId).toBeNull();
  });
});

describe("kişisel veri saklama", () => {
  const finish = (id: string, days: number) =>
    db().execute(
      sql`
        update events
        set
          application_start = null,
          application_end = null,
          training_start = null,
          training_end = null,
          jam_start = null,
          jam_end = null,
          results_at = now() - make_interval(days => ${days}::int)
        where
          id = ${id}
      `,
    );
  it("süre dolunca kişisel alanlar, transkript ve e-posta kaydı silinir; istatistik ve önceki ret bilgisi kalır", async () => {
    const e = await makePublished(true, { year: 2020 }),
      before = await stored();
    await prepareAccess(e.slug, { email: EMAIL }, null).then(sendAccessLink);
    await submitApplication(
      { eventId: e.id, email: EMAIL },
      await input({ motivation: "Oyun yapmak istiyorum" }),
      pdf(),
    );
    const user = await makeUser();
    await db().update(users).set({ phone: "+905551234567" }).where(eq(users.id, user.id));
    await db()
      .update(applications)
      .set({ status: "rejected", userId: user.id, decisionReason: "Aday Kişi hakkında not" });
    await db()
      .update(emailOutbox)
      .set({ status: "sent", createdAt: sql`now() - interval '800 days'` });
    await finish(e.id, 729);
    expect(await eraseExpiredApplications()).toBe(0);
    await finish(e.id, 731);
    expect(await eraseExpiredApplications()).toBe(1);
    expect(await eraseExpiredApplications()).toBe(0);

    const [row] = await db().select().from(applications);
    expect(row).toMatchObject({
      phone: "",
      motivation: null,
      decisionReason: null,
      transcriptId: null,
      status: "rejected",
      classYear: 2,
      gpa: "3.25",
    });
    expect(JSON.stringify(row)).not.toMatch(/202310100001|Aday Kişi|5551234567/);
    expect(await stored()).toBe(before);
    expect(await db().select().from(applicationAccess)).toHaveLength(0);
    expect(await db().select().from(emailOutbox)).toHaveLength(0);
    expect((await db().select().from(users).where(eq(users.id, user.id)))[0]!.phone).toBeNull();

    // Numarası silinmiş olsa da aynı öğrencinin yeni başvurusu önceki retle eşleşir, başkasınınki eşleşmez.
    const next = await makePublished(false),
      actor = await actorWith(["organizer", next.id]);
    const again = await makeApplication(next.id, { studentNo: "202310100001" });
    await makeApplication(next.id);
    expect((await listApplications(actor, next.id, { reapplicant: "1" })).rows.map((r) => r.id)).toEqual([again.id]);
    expect((await getApplication(actor, again.id)).history).toMatchObject([{ year: 2020, status: "rejected" }]);
  });
  it("süre etkinlikten ayarlanır; ayarı olmayan eski etkinlikte varsayılan geçerlidir", async () => {
    const short = await makePublished(false, {}, { personalDataRetentionDays: 30 }),
      old = await makePublished(false);
    await db().execute(
      sql`update application_settings set config = config - 'personalDataRetentionDays' where event_id = ${old.id}`,
    );
    await makeApplication(short.id);
    await makeApplication(old.id);
    await finish(short.id, 31);
    await finish(old.id, 31);
    expect(await eraseExpiredApplications()).toBe(1);
    expect((await getSettings(await actorWith(["organizer", old.id]), old.id)).config.personalDataRetentionDays).toBe(
      730,
    );
  });
});

describe("ayarlar ve GitHub", () => {
  it("toplamı 100 olmayan ağırlıkları ve yetkisiz kişiyi reddeder", async () => {
    const e = await makePublished(true),
      actor = await actorWith(["organizer", e.id]);
    const criteria = (w: number) => [
      { name: "Teknik", maxScore: 10, weight: 60 },
      { name: "Tasarım", maxScore: 10, weight: w },
    ];
    await expect(saveSettings(actor, e.id, { ...DEFAULT_CONFIG, criteria: criteria(30) })).rejects.toThrow("100");
    await saveSettings(actor, e.id, { ...DEFAULT_CONFIG, criteria: criteria(40) });
    await expectCode(
      saveSettings(await actorWith(["instructor", e.id]), e.id, { ...DEFAULT_CONFIG, criteria: criteria(40) }),
      "FORBIDDEN",
    );
  });
  it("GitHub kesintisinde son özet korunur", async () => {
    const e = await makePublished(true),
      actor = await actorWith(["organizer", e.id]);
    const app = await makeApplication(e.id, { githubUrl: "https://github.com/Ornek" });
    const ok = (async (u: string) =>
      Response.json(
        u.includes("/repos")
          ? [
              {
                name: "oyun",
                language: "C#",
                stargazers_count: 2,
                html_url: "https://github.com/ornek/oyun",
                fork: false,
              },
            ]
          : { name: "Örnek", public_repos: 3, followers: 1, created_at: "2020-01-01T00:00:00Z" },
      )) as unknown as typeof fetch;
    await refreshGithub(actor, app.id, ok);
    await expectCode(
      refreshGithub(actor, app.id, (async () => {
        throw new Error("ağ yok");
      }) as typeof fetch),
      "CONFLICT",
    );
    await expectCode(
      refreshGithub(actor, app.id, (async () => new Response("", { status: 503 })) as typeof fetch),
      "CONFLICT",
    );
    expect((await cachedGithub(app.githubUrl))!.data.repos[0]!.name).toBe("oyun");
    expect(await db().select().from(events).where(eq(events.id, e.id))).toHaveLength(1);
  });
});
