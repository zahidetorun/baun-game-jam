import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { settingsSchema } from "@/lib/settings";
import { db } from "@/server/db";
import { attendance, attendanceCodes, emailOutbox, eventSettings, notifications, payEntries } from "@/server/db/schema";
import {
  attendanceReport,
  checkIn,
  currentQr,
  openQr,
  ROTATE_SECONDS,
  setAttendance,
  warnAbsences,
} from "@/server/modules/attendance";
import { creativeTracking, myCreative, saveCreative } from "@/server/modules/creative";
import { amountFor, approveEntry, correctEntry, listPay, markPaid, recordMinutes, setRate } from "@/server/modules/pay";
import { saveSection } from "@/server/modules/settings";
import { saveTemplate, sendTemplate } from "@/server/modules/templates";
import {
  addMaterial,
  answerQuestion,
  askQuestion,
  cancelTraining,
  getTraining,
  giveFeedback,
  listTrainings,
  saveTraining,
} from "@/server/modules/trainings";
import { actorWith, expectCode, makeEvent, makePublished, resetDb, trainingForm } from "../helpers";

beforeEach(resetDb);
const REASON = "Yoklama listesine göre düzeltildi.";

async function camp() {
  const event = await makePublished(false);
  const organizer = await actorWith(["organizer", event.id]),
    teacher = await actorWith(["instructor", event.id]),
    helper = await actorWith(["assistant", event.id]);
  const student = await actorWith(["participant", event.id]);
  const staff = [`instructor:${teacher.id}`, `assistant:${helper.id}`];
  const training = (offset: number, set = {}) =>
    saveTraining(organizer, event.id, null, trainingForm(offset, staff, set));
  return { event, organizer, teacher, helper, student, staff, training };
}

describe("eğitimler", () => {
  it("yer değişince katılımcı ve eğitmenlere bildirim ve e-posta gider", async () => {
    const c = await camp(),
      id = await c.training(48);
    await saveTraining(c.organizer, c.event.id, id, trainingForm(48, c.staff, { location: "Konferans salonu" }));
    const rows = await db()
      .select()
      .from(notifications)
      .where(sql`title like 'Program değişti%'`);
    expect(rows.map((r) => r.userId).sort()).toEqual([c.teacher.id, c.helper.id, c.student.id].sort());
    expect((await db().select().from(emailOutbox)).length).toBe(3);
  });
  it("başka etkinliğin eğitimi ne okunur ne değişir", async () => {
    const c = await camp(),
      id = await c.training(1),
      other = await makePublished(false),
      stranger = await actorWith(["organizer", other.id], ["participant", other.id]);
    await expectCode(getTraining(stranger, id), "NOT_FOUND");
    await expectCode(listTrainings(stranger, c.event.id), "FORBIDDEN");
    await expectCode(saveTraining(stranger, c.event.id, id, trainingForm(1)), "FORBIDDEN");
    await expectCode(cancelTraining(c.teacher, id, { reason: "Hastayım" }), "FORBIDDEN");
  });
  it("görevli olmayan eğitmen materyal ekleyemez; soru ve yanıt çalışır", async () => {
    const c = await camp(),
      id = await c.training(1),
      outsider = await actorWith(["instructor", c.event.id]);
    await expectCode(addMaterial(outsider, id, { kind: "note", title: "Not", body: "Metin" }), "FORBIDDEN");
    await expect(
      addMaterial(c.teacher, id, { kind: "link", title: "Kötü", url: "javascript:alert(1)" }),
    ).rejects.toThrow();
    await addMaterial(c.teacher, id, { kind: "link", title: "Belge", url: "https://docs.unity3d.com" });
    await askQuestion(c.student, id, { body: "Hangi sürüm?" });
    const q = (await getTraining(c.student, id)).questions[0]!;
    await expectCode(answerQuestion(c.student, q.id, { body: "Bilmem" }), "FORBIDDEN");
    await answerQuestion(c.helper, q.id, { body: "2026 LTS" });
    expect((await getTraining(c.student, id)).questions[0]!.answers).toHaveLength(1);
  });
  it("değerlendirme yalnızca bitince verilir ve eğitmene isimsiz görünür", async () => {
    const c = await camp(),
      future = await c.training(5),
      past = await c.training(-5);
    await expectCode(giveFeedback(c.student, future, { rating: "5" }), "CONFLICT");
    await giveFeedback(c.student, past, { rating: "4", comment: "Güzeldi" });
    const seen = await getTraining(c.teacher, past);
    expect(seen.feedback).toEqual({ count: 1, average: 4, comments: [{ rating: 4, comment: "Güzeldi" }] });
    expect((await getTraining(c.student, past)).feedback).toBeNull();
  });
  it("arşivlenen etkinliğe eğitim eklenemez", async () => {
    const e = await makeEvent({ status: "archived" });
    await expectCode(saveTraining(await actorWith(["organizer", e.id]), e.id, null, trainingForm(1)), "CONFLICT");
  });
});

describe("hakediş", () => {
  async function approved() {
    const c = await camp(),
      id = await c.training(-5);
    await setRate(c.organizer, c.event.id, { role: "instructor", userId: "", trainingId: "", hourly: "600" });
    await recordMinutes(c.teacher, id, { userId: c.teacher.id, minutes: "90" });
    const entry = (await db().select().from(payEntries))[0]!;
    await approveEntry(c.organizer, entry.id);
    return {
      ...c,
      trainingId: id,
      entryId: entry.id,
      entry: async () => (await db().select().from(payEntries).where(eq(payEntries.id, entry.id)))[0]!,
    };
  }
  it("tutarı onaylanan süreden hesaplar; en özel tarife kazanır", async () => {
    expect(amountFor(90, 60_000)).toBe(90_000);
    const c = await camp(),
      id = await c.training(-5);
    const rate = (set: object) =>
      setRate(c.organizer, c.event.id, { role: "instructor", userId: "", trainingId: "", hourly: "100", ...set });
    await rate({});
    await rate({ trainingId: id, hourly: "200" });
    await rate({ userId: c.teacher.id, hourly: "300,50" });
    await recordMinutes(c.teacher, id, { userId: c.teacher.id, minutes: "60" });
    const [entry] = await db().select().from(payEntries);
    await approveEntry(c.organizer, entry!.id);
    expect((await listPay(c.organizer, c.event.id)).total).toBe(30_050);
  });
  it("tarife sonradan değişse de onaylı hakediş korunur", async () => {
    const c = await approved();
    await setRate(c.organizer, c.event.id, { role: "instructor", userId: "", trainingId: "", hourly: "900" });
    expect((await c.entry()).amount).toBe(90_000);
  });
  it("onaylı süre kayıt ekranından ve doğrudan SQL ile değişmez; düzeltme eski tarifeyle ve gerekçeyle yapılır", async () => {
    const c = await approved();
    await expectCode(recordMinutes(c.organizer, c.trainingId, { userId: c.teacher.id, minutes: "600" }), "CONFLICT");
    await expect(db().update(payEntries).set({ amount: 1 }).where(eq(payEntries.id, c.entryId))).rejects.toThrow();
    await setRate(c.organizer, c.event.id, { role: "instructor", userId: "", trainingId: "", hourly: "900" });
    await expect(correctEntry(c.organizer, c.entryId, { minutes: "60", reason: "" })).rejects.toThrow();
    await correctEntry(c.organizer, c.entryId, { minutes: "60", reason: REASON });
    expect(await c.entry()).toMatchObject({ amount: 60_000, actualMinutes: 60, status: "approved" });
    expect((await listPay(c.organizer, c.event.id)).corrections[0]).toMatchObject({
      oldMinutes: 90,
      newMinutes: 60,
      oldAmount: 90_000,
      newAmount: 60_000,
      reason: REASON,
    });
    await expect(db().execute(sql`delete from pay_corrections`)).rejects.toThrow();
  });
  it("ödenen hakediş düzeltilemez", async () => {
    const c = await approved();
    await markPaid(c.organizer, c.entryId, { paidOn: new Date().toISOString().slice(0, 10), note: "Havale" });
    await expectCode(correctEntry(c.organizer, c.entryId, { minutes: "60", reason: REASON }), "CONFLICT");
    await expect(db().execute(sql`update pay_entries set pay_note = 'x'`)).rejects.toThrow();
  });
  it("eğitmen yalnızca kendi ücretini görür, başkasının süresini giremez ve onaylayamaz", async () => {
    const c = await approved();
    const seen = await listPay(c.helper, c.event.id);
    expect(seen.entries).toHaveLength(0);
    expect(JSON.stringify(seen)).not.toContain(c.teacher.id);
    expect((await listPay(c.teacher, c.event.id)).entries).toHaveLength(1);
    await expectCode(recordMinutes(c.helper, c.trainingId, { userId: c.teacher.id, minutes: "10" }), "FORBIDDEN");
    await recordMinutes(c.helper, c.trainingId, { userId: c.helper.id, minutes: "10" });
    const own = (await listPay(c.helper, c.event.id)).entries[0]!;
    await expectCode(approveEntry(c.helper, own.id), "FORBIDDEN");
  });
  it("organizatör kendi hakedişini onaylayamaz", async () => {
    const e = await makePublished(false),
      both = await actorWith(["organizer", e.id], ["instructor", e.id]);
    const id = await saveTraining(both, e.id, null, trainingForm(-5, [`instructor:${both.id}`]));
    await recordMinutes(both, id, { userId: both.id, minutes: "60" });
    await expectCode(approveEntry(both, (await db().select().from(payEntries))[0]!.id), "FORBIDDEN");
  });
});

describe("yoklama", () => {
  const parse = (url: string) => {
    const u = new URL(url);
    return [u.pathname.split("/").at(-1)!, u.searchParams.get("k")!] as const;
  };
  it("QR ile bir kez kaydolunur; eş zamanlı okutma tek kayıt bırakır", async () => {
    const c = await camp(),
      id = await c.training(0);
    await openQr(c.teacher, id);
    const [code, key] = parse((await currentQr(c.teacher, id))!.url);
    const results = await Promise.allSettled([checkIn(c.student, code, key), checkIn(c.student, code, key)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    await expectCode(checkIn(c.student, code, key), "CONFLICT");
    expect(await db().select().from(attendance)).toHaveLength(1);
  });
  it("eskiyen, süresi dolan, uydurma kodu ve katılımcı olmayanı reddeder", async () => {
    const c = await camp(),
      id = await c.training(0),
      now = Date.now();
    await openQr(c.teacher, id);
    const [code, key] = parse((await currentQr(c.teacher, id, now))!.url);
    await expectCode(checkIn(c.student, code, key, now + 2 * ROTATE_SECONDS * 1000), "INVALID");
    await expectCode(checkIn(c.student, code, "x".repeat(22), now), "INVALID");
    await expectCode(checkIn(c.helper, code, key, now), "FORBIDDEN");
    await db()
      .update(attendanceCodes)
      .set({ expiresAt: new Date(now - 1) });
    await expectCode(checkIn(c.student, code, key, now), "INVALID");
    await expectCode(openQr(c.student, id), "FORBIDDEN");
  });
  it("iptal edilen eğitimde açık QR ile yoklama verilemez", async () => {
    const c = await camp(),
      id = await c.training(0);
    await openQr(c.teacher, id);
    const [code, key] = parse((await currentQr(c.teacher, id))!.url);
    await cancelTraining(c.organizer, id, { reason: "Eğitmen gelemedi" });
    await expectCode(checkIn(c.student, code, key), "INVALID");
    // İptal ile okutma aynı ana denk gelirse: kod geçerli görünse de eğitimin güncel durumu belirler.
    await db()
      .update(attendanceCodes)
      .set({ expiresAt: new Date(Date.now() + 60_000) });
    await expectCode(checkIn(c.student, code, key), "CONFLICT");
    expect(await db().select().from(attendance)).toHaveLength(0);
  });
  it("geç kalanı ayarlanan dakikaya göre işaretler", async () => {
    const c = await camp(),
      id = await c.training(-0.5);
    await openQr(c.teacher, id);
    expect((await checkIn(c.student, ...parse((await currentQr(c.teacher, id))!.url))).status).toBe("late");
  });
  it("alınmış yoklama gerekçesiz değişmez; değişiklik geçmişe yazılır", async () => {
    const c = await camp(),
      id = await c.training(-5),
      set = (status: string, reason = "") =>
        setAttendance(c.teacher, id, { entries: [{ userId: c.student.id, status }], reason });
    await set("absent");
    await expectCode(set("excused"), "INVALID");
    await set("excused", "Rapor getirdi");
    const { rows } = await db().execute(
      sql`select from_status, to_status, reason from attendance_history order by created_at`,
    );
    expect(rows).toEqual([
      { from_status: null, to_status: "absent", reason: "" },
      { from_status: "absent", to_status: "excused", reason: "Rapor getirdi" },
    ]);
    await expect(db().execute(sql`update attendance_history set reason = 'x'`)).rejects.toThrow();
  });
  it("oranı ayarlara göre hesaplar; katılımcı yalnızca kendini görür", async () => {
    const c = await camp(),
      other = await actorWith(["participant", c.event.id]);
    const ids = [await c.training(-30), await c.training(-20), await c.training(-10), await c.training(-5)];
    for (const [i, status] of (["present", "late", "excused"] as const).entries())
      await setAttendance(c.organizer, ids[i]!, { entries: [{ userId: c.student.id, status }], reason: "" });
    const ratio = async () => (await attendanceReport(c.student, c.event.id)).rows[0]!.ratio;
    expect(await ratio()).toBeCloseTo(50); // (1 + 0,5) / 3: mazeretli paydadan düşer
    await saveSection(c.organizer, c.event.id, "attendance", {
      threshold: 70,
      lateAfterMinutes: 15,
      latePercent: 100,
      excused: "count",
      qrMinutes: 10,
    });
    expect(await ratio()).toBeCloseTo(75);
    const seen = await attendanceReport(c.student, c.event.id);
    expect(seen.rows.map((r) => r.user_id)).toEqual([c.student.id]);
    expect((await attendanceReport(c.organizer, c.event.id)).rows).toHaveLength(2);
    expect(other.id).toBeTruthy();
  });
  it("devamsızlık uyarısı bir kez gider", async () => {
    const c = await camp();
    await c.training(-5);
    expect(await warnAbsences()).toBe(1);
    expect(await warnAbsences()).toBe(0);
  });
});

describe("yaratıcı girdi", () => {
  const values = {
    kavram1: "Deniz",
    kavram2: "Fener",
    renk1: "#112233",
    renk2: "#445566",
    cumle: "Işık karşı kıyıdan geliyor.",
  };
  it("kaydeder; organizatör içeriği değil yalnızca eksikleri görür", async () => {
    const c = await camp();
    await saveCreative(c.student, c.event.id, values);
    await expect(saveCreative(c.student, c.event.id, { ...values, renk1: "kırmızı" })).rejects.toThrow();
    const rows = await creativeTracking(c.organizer, c.event.id);
    expect(rows[0]!.updatedAt).toBeInstanceOf(Date);
    expect(JSON.stringify(rows)).not.toContain("Fener");
    await expectCode(creativeTracking(c.student, c.event.id), "FORBIDDEN");
    await expectCode(saveCreative(c.teacher, c.event.id, values), "FORBIDDEN");
  });
  it("son tarihten sonra değişmez; türler ayarlanabilir", async () => {
    const c = await camp();
    const set = (creative: object) =>
      db()
        .insert(eventSettings)
        .values({ eventId: c.event.id, config: { creative: settingsSchema.shape.creative.parse(creative) } })
        .onConflictDoUpdate({
          target: eventSettings.eventId,
          set: { config: { creative: settingsSchema.shape.creative.parse(creative) } },
        });
    await set({ items: [{ id: "ses", label: "Bir ses", type: "word" }] });
    await saveCreative(c.student, c.event.id, { ses: "Dalga" });
    expect((await myCreative(c.student, c.event.id)).values).toEqual({ ses: "Dalga" });
    await set({ deadline: new Date(Date.now() - 1000).toISOString() });
    await expectCode(saveCreative(c.student, c.event.id, values), "CONFLICT");
  });
});

describe("e-posta şablonları", () => {
  it("etkinlik şablonu geneli ezer; zorunlu bağlantı silinemez; konu başlık enjeksiyonuna kapalıdır", async () => {
    const admin = await actorWith(["admin", null]),
      e = await makePublished(true),
      o = await actorWith(["organizer", e.id]);
    await expect(
      saveTemplate(admin, null, { key: "activation", subject: "Merhaba", body: "Bağlantısız uzun metin" }),
    ).rejects.toThrow("baglanti");
    await expectCode(
      saveTemplate(o, null, { key: "rejected", subject: "Genel", body: "Uzunca bir metin" }),
      "FORBIDDEN",
    );
    await saveTemplate(admin, null, { key: "rejected", subject: "Genel {{ad}}", body: "Uzunca bir metin" });
    await saveTemplate(o, e.id, { key: "rejected", subject: "Özel {{ad}}", body: "Uzunca bir metin" });
    await sendTemplate(db(), "rejected", "a@jam.test", { ad: "Ali\r\nBcc: x@y.z" }, { eventId: e.id });
    await sendTemplate(db(), "rejected", "a@jam.test", { ad: "Ali" });
    expect((await db().select().from(emailOutbox)).map((m) => m.subject).sort()).toEqual([
      "Genel Ali",
      "Özel Ali Bcc: x@y.z",
    ]);
  });
});
