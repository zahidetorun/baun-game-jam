import { readdir, readFile } from "node:fs/promises";
import { Readable } from "node:stream";
import { eq, sql } from "drizzle-orm";
import sharp from "sharp";
import { beforeEach, describe, expect, it } from "vitest";
import { settingsSchema } from "@/lib/settings";
import { samplePdf } from "@/lib/sample-pdf";
import { db } from "@/server/db";
import {
  announcements,
  certificates,
  emailOutbox,
  eventResults,
  events,
  eventSettings,
  files,
  mediaPosts,
  notifications,
  payEntries,
} from "@/server/db/schema";
import {
  createAnnouncement,
  dispatchAnnouncements,
  listAnnouncements,
  sendReminders,
} from "@/server/modules/announcements";
import {
  certificateFor,
  issueAutomatically,
  issueCertificates,
  myCertificates,
  revokeCertificate,
  verifyCertificate,
} from "@/server/modules/certificates";
import { publicSponsors, readAssets, saveSponsor, setAsset } from "@/server/modules/content";
import { readableFile, receiveUpload } from "@/server/modules/files";
import { locate } from "@/server/storage";
import {
  createPost,
  deletePost,
  eventMedia,
  getPost,
  moderate,
  publicMedia,
  removeMyTag,
  reportMedia,
  toggleLike,
} from "@/server/modules/media";
import { isTeamMember } from "@/server/modules/membership";
import { budgetSummary, saveRecord } from "@/server/modules/organization";
import { certificatePdf, tablePdf } from "@/server/modules/pdf";
import { approveEntry, recordMinutes, setRate } from "@/server/modules/pay";
import { compareEvents, makeReport, REPORTS, toCsv } from "@/server/modules/reports";
import { eventShowcase, listArchive, listGallery } from "@/server/modules/showcase";
import { saveTraining } from "@/server/modules/trainings";
import { toXlsx } from "@/server/modules/xlsx";
import {
  actorWith,
  expectCode,
  makeApplication,
  makeFile,
  makeJam,
  makeParticipant,
  makePublished,
  makeTeam,
  resetDb,
  signIn,
  trainingForm,
} from "../helpers";

beforeEach(resetDb);
const REASON = "Yanlış kişiye düzenlenmiş.";
const png = () =>
  sharp({ create: { width: 1200, height: 900, channels: 3, background: "#20D6C7" } })
    .withExif({ IFD0: { Copyright: "gizli-konum" } })
    .png()
    .toBuffer();

describe("genel dosya yükleme", () => {
  const up = (actor: Parameters<typeof receiveUpload>[0], kind: "image", name: string, body: Buffer) =>
    receiveUpload(actor, kind, name, Readable.from([body]));
  it("görseli yeniden kodlar, üst verisini siler, küçük sürüm üretir", async () => {
    const f = await up(await actorWith(), "image", "foto.png", await png());
    expect(f).toMatchObject({ mime: "image/webp", scope: "owner" });
    expect((await readFile(locate(f.storageKey))).toString("latin1")).not.toContain("gizli-konum");
    expect((await sharp(await readFile(locate(f.thumbKey!))).metadata()).width).toBe(640);
  });
  it("uzantısı veya içeriği uymayan dosyayı iz bırakmadan reddeder", async () => {
    const a = await actorWith(),
      before = (await readdir(process.env.STORAGE_DIR!)).length;
    const bad: [string, string, Buffer][] = [
      ["image", "a.svg", Buffer.from("<svg onload=alert(1)>")],
      ["image", "a.png", Buffer.from("<script>")],
      ["video", "a.mp4", Buffer.from("MZ......")],
      ["document", "a.exe", Buffer.from("MZ")],
      ["document", "a.pdf", Buffer.concat([Buffer.from("%PDF-1.4 /JavaScript\n"), samplePdf("x")])],
      ["document", "a.zip", Buffer.from("zip değil")],
      ["document", "a.txt", Buffer.from([0xff, 0xfe, 0, 1])],
      ["game", "a.zip", Buffer.alloc(0)],
    ];
    for (const [kind, name, body] of bad) await expectCode(up(a, kind as "image", name, body), "INVALID");
    expect((await readdir(process.env.STORAGE_DIR!)).length).toBe(before);
    expect(await db().select().from(files)).toHaveLength(0);
  });
  it("kişi kotasını uygular", async () => {
    const a = await actorWith(),
      id = await makeFile(a.id, "video");
    await db()
      .update(files)
      .set({ size: 600 * 1024 * 1024 })
      .where(eq(files.id, id));
    await expectCode(up(a, "image", "foto.png", await png()), "INVALID");
  });
});

describe("duyuru ve hatırlatma", () => {
  it("zamanlanan duyuru yalnızca vakti gelince ve hedef role görünür; bir kez dağıtılır", async () => {
    const e = await makePublished(true),
      o = await actorWith(["organizer", e.id]),
      p = await actorWith(["participant", e.id]),
      j = await actorWith(["jury", e.id]);
    await createAnnouncement(o, e.id, {
      title: "Yemek saati",
      body: "Öğle yemeği 12.30'da.",
      roles: ["participant"],
      sendEmail: true,
      publishAt: "2035-01-01T10:00",
    });
    expect(await listAnnouncements(p, e.id)).toHaveLength(0);
    expect(await dispatchAnnouncements()).toBe(0);
    await db()
      .update(announcements)
      .set({ publishAt: new Date(0) });
    const n = await Promise.all([dispatchAnnouncements(), dispatchAnnouncements()]);
    expect(n[0]! + n[1]!).toBe(1);
    expect(await listAnnouncements(p, e.id)).toHaveLength(1);
    expect(await listAnnouncements(j, e.id)).toHaveLength(0);
    expect(await db().select().from(emailOutbox)).toHaveLength(1);
    await expectCode(
      createAnnouncement(p, e.id, {
        title: "Sahte",
        body: "Duyuru",
        roles: ["participant"],
        sendEmail: false,
        publishAt: "",
      }),
      "FORBIDDEN",
    );
  });
  it("eğitim ve katılım onayı hatırlatmaları bir kez gider, 0 yazılırsa gitmez", async () => {
    const e = await makePublished(false),
      o = await actorWith(["organizer", e.id]),
      p = await makeParticipant(e.id),
      invited = await actorWith();
    await saveTraining(o, e.id, null, trainingForm(10));
    await makeApplication(e.id, { status: "accepted", userId: invited.id, confirmBy: new Date(Date.now() + 3600_000) });
    await db().delete(notifications);
    expect(await sendReminders()).toBe(2);
    expect(await sendReminders()).toBe(0);
    expect((await db().select().from(notifications)).map((x) => x.userId).sort()).toEqual([p.id, invited.id].sort());
    await db().delete(notifications);
    await db()
      .insert(eventSettings)
      .values({
        eventId: e.id,
        config: { reminders: settingsSchema.shape.reminders.parse({ trainingHours: 0, confirmHours: 0 }) },
      });
    expect(await sendReminders()).toBe(0);
  });
});

describe("medya", () => {
  async function shared(visibility = "event", media = {}) {
    const e = await makePublished(true),
      o = await actorWith(["organizer", e.id]),
      a = await actorWith(["participant", e.id]),
      b = await actorWith(["participant", e.id]);
    await db()
      .insert(eventSettings)
      .values({ eventId: e.id, config: { media: settingsSchema.shape.media.parse(media) } });
    const fileId = await makeFile(a.id, "image");
    const id = await createPost(a, e.id, {
      fileId,
      kind: "image",
      caption: "Kamp",
      visibility,
      albumId: "",
      tags: [`user:${b.id}`],
    });
    return { e, o, a, b, id, fileId };
  }
  it("etkinliğe özel paylaşım ve dosyası ziyaretçiye kapalıdır", async () => {
    const m = await shared(),
      stranger = await actorWith(["participant", (await makePublished(true)).id]);
    expect((await publicMedia({})).rows).toHaveLength(0);
    expect((await eventMedia(m.b, m.e.id)).rows).toHaveLength(1);
    for (const x of [null, stranger]) {
      await expectCode(readableFile(x, m.fileId, isTeamMember), "NOT_FOUND");
      await expectCode(getPost(x, m.id), "NOT_FOUND");
    }
  });
  it("gizlenen herkese açık paylaşımın dosya adresi de kapanır", async () => {
    const m = await shared("public");
    expect((await readableFile(null, m.fileId, isTeamMember)).id).toBe(m.fileId);
    await reportMedia(m.b, m.id, { reason: "Uygunsuz", commentId: "" });
    await expectCode(moderate(m.b, m.id, { action: "hide" }), "FORBIDDEN");
    await moderate(m.o, m.id, { action: "hide" });
    await expectCode(readableFile(null, m.fileId, isTeamMember), "NOT_FOUND");
    expect((await publicMedia({})).rows).toHaveLength(0);
    expect((await readableFile(m.o, m.fileId, isTeamMember)).id).toBe(m.fileId);
  });
  it("ön onay açıkken paylaşım bekler; herkese açık paylaşım kapatılabilir", async () => {
    const m = await shared("event", { premoderation: true });
    expect((await eventMedia(m.b, m.e.id)).rows).toHaveLength(0);
    await moderate(m.o, m.id, { action: "show" });
    expect((await eventMedia(m.b, m.e.id)).rows).toHaveLength(1);
    await db()
      .update(eventSettings)
      .set({ config: { media: settingsSchema.shape.media.parse({ allowPublic: false }) } });
    await expectCode(
      createPost(m.a, m.e.id, {
        fileId: await makeFile(m.a.id, "image"),
        kind: "image",
        visibility: "public",
        albumId: "",
        tags: [],
      }),
      "INVALID",
    );
  });
  it("beğeni tekildir; etiket yalnızca etkinlikten seçilir ve kişi kendi etiketini kaldırır; başkası silemez", async () => {
    const m = await shared(),
      outsider = await actorWith();
    await toggleLike(m.b, m.id);
    expect((await getPost(m.b, m.id)).post).toMatchObject({ likes: 1, liked: true });
    await toggleLike(m.b, m.id);
    expect((await getPost(m.b, m.id)).post.likes).toBe(0);
    await removeMyTag(m.b, m.id);
    expect((await getPost(m.b, m.id)).post.tags).toEqual([]);
    await expectCode(
      createPost(m.a, m.e.id, {
        fileId: await makeFile(m.a.id, "image"),
        kind: "image",
        visibility: "event",
        albumId: "",
        tags: [`user:${outsider.id}`],
      }),
      "INVALID",
    );
    expect(await db().select().from(mediaPosts)).toHaveLength(1);
    await expectCode(deletePost(m.b, m.id), "FORBIDDEN");
    await deletePost(m.a, m.id);
    expect(await db().select().from(files).where(eq(files.id, m.fileId))).toHaveLength(0);
  });
});

describe("belgeler", () => {
  async function finished() {
    const e = await makeJam("results"),
      o = await actorWith(["organizer", e.id]),
      good = await makeParticipant(e.id),
      low = await makeParticipant(e.id),
      t = await actorWith(["instructor", e.id]);
    const id = await saveTraining(o, e.id, null, trainingForm(-50, [`instructor:${t.id}`]));
    await db().execute(
      sql`insert into attendance (training_id, user_id, status) values (${id}, ${good.id}, 'present')`,
    );
    await db().insert(eventResults).values({ eventId: e.id, finalizedBy: o.id });
    return { e, o, good, low, t };
  }
  it("devam koşulunu sağlayana ve eğitmene kendiliğinden, bir kez tanımlanır", async () => {
    const c = await finished();
    expect(await issueAutomatically()).toBe(2);
    expect(await issueAutomatically()).toBe(0);
    expect(await issueCertificates(c.o, c.e.id)).toBe(0);
    const rows = await db().select().from(certificates);
    expect(rows.map((r) => r.userId).sort()).toEqual([c.good.id, c.t.id].sort());
    expect(rows.find((r) => r.kind === "instructor")!.snapshot.text).toContain("2 saat");
  });
  it("iptal edilen belge geçersiz görünür ve indirilemez; başkası belgeyi açamaz", async () => {
    const c = await finished(),
      me = (await signIn(c.good.email)).actor,
      other = (await signIn(c.low.email)).actor;
    await issueAutomatically();
    const [mine] = await myCertificates(me);
    expect((await certificateFor(me, mine!.number)).id).toBe(mine!.id);
    await expectCode(certificateFor(other, mine!.number), "NOT_FOUND");
    expect(await verifyCertificate(mine!.number.toLowerCase())).toMatchObject({ name: c.good.name, revokedAt: null });
    expect(await verifyCertificate("BAUN-2030-YOK")).toBeNull();
    await expectCode(revokeCertificate(me, mine!.id, { reason: REASON }), "FORBIDDEN");
    await revokeCertificate(c.o, mine!.id, { reason: REASON });
    expect((await verifyCertificate(mine!.number))!.revokedAt).toBeInstanceOf(Date);
    await expectCode(certificateFor(me, mine!.number), "CONFLICT");
    expect(await issueCertificates(c.o, c.e.id)).toBe(0);
  });
  it("sonuçlardan önce belge çıkmaz; PDF Türkçe metinle üretilir", async () => {
    const e = await makeJam("ended");
    await expectCode(issueCertificates(await actorWith(["organizer", e.id]), e.id), "CONFLICT");
    const pdf = await certificatePdf(
      "BAUN-2030-TEST",
      {
        name: "Işıl Çağrı Öğüş",
        title: "Katılım Belgesi",
        text: "Şimdi ğ, ı ve İ.",
        signer: "Dr. Öğr. Üyesi",
        signerTitle: "Kurul",
        event: "BAÜN",
      },
      new Date(),
    );
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  });
});

describe("bütçe, sponsor ve raporlar", () => {
  it("sponsor nakdi, onaylı hakediş ve ikram bütçeye yansır; ayni destek toplamı değiştirmez", async () => {
    const e = await makePublished(false),
      o = await actorWith(["organizer", e.id]),
      t = await actorWith(["instructor", e.id]);
    const id = await saveTraining(o, e.id, null, trainingForm(-5, [`instructor:${t.id}`]));
    await setRate(o, e.id, { role: "instructor", userId: "", trainingId: "", hourly: "600" });
    await recordMinutes(t, id, { userId: t.id, minutes: "60" });
    await saveSponsor(o, e.id, null, {
      name: "Örnek AŞ",
      tier: "Altın",
      url: "",
      cash: "10000",
      inKind: "5 bilgisayar",
      inKindValue: "50000",
    });
    await saveRecord(o, e.id, "budget", null, {
      kind: "expense",
      category: "Ödül",
      title: "Kupa",
      amount: "1500,50",
      happenedOn: "2030-01-01",
    });
    await saveRecord(o, e.id, "meal", null, {
      title: "Öğle yemeği",
      servedAt: "2030-01-01T12:00",
      headcount: "30",
      cost: "900",
    });
    expect((await budgetSummary(db(), e.id)).totalExpense).toBe(240_050);
    await approveEntry(o, (await db().select().from(payEntries))[0]!.id);
    expect(await budgetSummary(db(), e.id)).toMatchObject({
      totalIncome: 1_000_000,
      in_kind: 5_000_000,
      totalExpense: 300_050,
      balance: 699_950,
    });
    expect(JSON.stringify(await publicSponsors(db(), e.id))).not.toMatch(/cash|1000000|bilgisayar/);
    await expectCode(saveRecord(t, e.id, "budget", null, {}), "FORBIDDEN");
    await expectCode(
      saveRecord(o, e.id, "budget", null, {
        kind: "expense",
        category: "Uydurma",
        title: "Kupa",
        amount: "1",
        happenedOn: "2030-01-01",
      }),
      "INVALID",
    );
  });
  it("ekipman ve çalışma alanı tahsisi çakışmaz", async () => {
    const e = await makeJam("running"),
      o = await actorWith(["organizer", e.id]),
      { team } = await makeTeam(e.id),
      other = await makeTeam((await makeJam("running")).id);
    await expect(
      saveRecord(o, e.id, "equipment", null, { name: "Dizüstü", serial: "PC-1", status: "assigned", teamId: "" }),
    ).rejects.toThrow();
    await saveRecord(o, e.id, "equipment", null, {
      name: "Dizüstü",
      serial: "PC-1",
      status: "assigned",
      teamId: team.id,
    });
    await expectCode(
      saveRecord(o, e.id, "equipment", null, { name: "Dizüstü", serial: "PC-1", status: "available", teamId: "" }),
      "CONFLICT",
    );
    await saveRecord(o, e.id, "workspace", null, { name: "Masa 1", capacity: "4", teamId: team.id });
    await expectCode(
      saveRecord(o, e.id, "workspace", null, { name: "Masa 2", capacity: "4", teamId: team.id }),
      "CONFLICT",
    );
    await expectCode(
      saveRecord(o, e.id, "workspace", null, { name: "Masa 3", capacity: "4", teamId: other.team.id }),
      "INVALID",
    );
  });
  it("bütün raporlar üretilir; dışa aktarma formülü etkisizleştirir; yetki ister", async () => {
    const e = await makeJam("running"),
      o = await actorWith(["organizer", e.id]);
    await makeTeam(e.id, "=HYPERLINK(1)");
    for (const type of Object.keys(REPORTS))
      expect((await makeReport(o, e.id, type)).columns.length, type).toBeGreaterThan(1);
    const r = await makeReport(o, e.id, "teslim");
    expect(toCsv(r)).toContain(`"'=HYPERLINK(1)"`);
    expect((await toXlsx(r.title, r.columns, r.rows)).subarray(0, 2).toString()).toBe("PK");
    expect(
      (
        await tablePdf(
          r.title,
          "x",
          r.columns,
          Array.from({ length: 120 }, () => r.rows[0]!),
        )
      ).length,
    ).toBeGreaterThan(5000);
    await expectCode(makeReport(await actorWith(["jury", e.id]), e.id, "butce"), "FORBIDDEN");
    await expectCode(makeReport(o, (await makeJam("running")).id, "butce"), "FORBIDDEN");
    expect((await compareEvents(o)).map((x) => x.id)).toEqual([e.id]);
    await expectCode(compareEvents(await actorWith(["jury", e.id])), "FORBIDDEN");
  });
});

describe("arşiv", () => {
  it("genel sayfalarda iletişim, numara ve ücret bilgisi bulunmaz; yeni etkinliğin görseli eskisini etkilemez", async () => {
    const e = await makeJam("results"),
      o = await actorWith(["organizer", e.id], ["instructor", e.id]),
      { user } = await makeTeam(e.id, "Arşiv Takımı");
    await setAsset(o, e.id, { kind: "cover", fileId: await makeFile(o.id, "image") });
    await db().insert(eventResults).values({ eventId: e.id, finalizedBy: o.id });
    await db().update(events).set({ status: "archived" }).where(eq(events.id, e.id));
    const cover = (await readAssets(db(), e.id)).cover;
    const next = await makePublished(true),
      o2 = await actorWith(["organizer", next.id]);
    await setAsset(o2, next.id, { kind: "cover", fileId: await makeFile(o2.id, "image") });
    expect((await readAssets(db(), e.id)).cover).toBe(cover);
    await expectCode(setAsset(o, e.id, { kind: "cover", fileId: "" }), "CONFLICT");
    const text = JSON.stringify([await listArchive({}), await eventShowcase(e.id), await listGallery()]);
    expect((await listArchive({ year: e.year })).rows.map((r) => r.id)).toEqual([e.id]);
    expect((await listArchive({ q: "yok böyle" })).rows).toHaveLength(0);
    for (const secret of [user.email, o.email, "+9055", "2023000"]) expect(text).not.toContain(secret);
  });
});
