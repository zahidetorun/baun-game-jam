import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_THEME } from "@/lib/theme";
import { db } from "@/server/db";
import { emailOutbox, events, roleAssignments } from "@/server/db/schema";
import {
  assignStaff,
  createEvent,
  getManagedEvent,
  getPublicEvent,
  listManagedEvents,
  removeStaff,
  setEventStatus,
  updateEvent,
  updateTheme,
} from "@/server/modules/events";
import { readTemplates, saveCertificateTemplate } from "@/server/modules/certificates";
import { readFaqs, saveFaq } from "@/server/modules/content";
import { addAward, listAwards, listCriteria, saveCriteria } from "@/server/modules/jury";
import { listRates, setRate } from "@/server/modules/pay";
import { listTemplates, saveTemplate } from "@/server/modules/templates";
import { enqueueMail, MAX_ATTEMPTS, processOutbox, retryMail } from "@/server/modules/mail";
import { actorWith, expectCode, form, makeEvent, makeUser, resetDb } from "../helpers";

beforeEach(resetDb);
const reload = async (id: string) => (await db().select().from(events).where(eq(events.id, id)))[0]!;

describe("etkinlik yetkileri", () => {
  it("organizatör başka etkinliği göremez ve değiştiremez", async () => {
    const mine = await makeEvent(),
      other = await makeEvent();
    const actor = await actorWith(["organizer", mine.id]);
    await expectCode(getManagedEvent(actor, other.id), "NOT_FOUND");
    await expectCode(updateEvent(actor, other.id, 1, form()), "FORBIDDEN");
    expect((await listManagedEvents(actor)).map((e) => e.id)).toEqual([mine.id]);
  });
  it("eğitmen etkinliği görür ama değiştiremez", async () => {
    const event = await makeEvent(),
      actor = await actorWith(["instructor", event.id]);
    expect((await getManagedEvent(actor, event.id)).id).toBe(event.id);
    await expectCode(updateTheme(actor, event.id, 1, DEFAULT_THEME), "FORBIDDEN");
  });
  it("taslak etkinlik herkese açık adresten okunamaz", async () =>
    expect(await getPublicEvent((await makeEvent()).slug)).toBeNull());
  it("organizatör başka organizatör atayamaz ve kaldıramaz, eğitmen atayabilir", async () => {
    const event = await makeEvent(),
      actor = await actorWith(["organizer", event.id]),
      user = await makeUser();
    await expectCode(assignStaff(actor, event.id, { email: user.email, role: "organizer" }), "FORBIDDEN");
    await assignStaff(actor, event.id, { email: user.email, role: "instructor" });
    const [own] = await db().select().from(roleAssignments).where(eq(roleAssignments.userId, actor.id));
    await expectCode(removeStaff(actor, event.id, own!.id), "FORBIDDEN");
    expect(await db().select().from(roleAssignments).where(eq(roleAssignments.id, own!.id))).toHaveLength(1);
  });
  it("başka etkinliğin görev kaydı silinemez", async () => {
    const mine = await makeEvent(),
      other = await makeEvent();
    const victim = await makeUser(["jury", other.id]);
    const [row] = await db().select().from(roleAssignments).where(eq(roleAssignments.userId, victim.id));
    await expectCode(removeStaff(await actorWith(["organizer", mine.id]), mine.id, row!.id), "NOT_FOUND");
  });
});

describe("etkinlik yaşam döngüsü", () => {
  it("bir etkinliğe birden çok organizatör, bir kişiye birden çok rol atanır", async () => {
    const event = await makeEvent(),
      admin = await actorWith(["admin", null]),
      a = await makeUser(),
      b = await makeUser();
    await assignStaff(admin, event.id, { email: a.email, role: "organizer" });
    await assignStaff(admin, event.id, { email: b.email, role: "organizer" });
    await assignStaff(admin, event.id, { email: b.email, role: "jury" });
    await expectCode(assignStaff(admin, event.id, { email: b.email, role: "jury" }), "CONFLICT");
  });
  it("ters sıralı tarihleri reddeder", async () => {
    const event = await makeEvent(),
      admin = await actorWith(["admin", null]);
    await expect(updateEvent(admin, event.id, 1, form({ jamEnd: "2030-02-01T09:00" }))).rejects.toThrow();
  });
  it("eksik bilgiyle yayınlanmaz; tamamlanınca yayınlanır", async () => {
    const admin = await actorWith(["admin", null]),
      id = await createEvent(admin, { name: "Yeni Jam", slug: "yeni-jam", year: "2030" });
    await expectCode(setEventStatus(admin, id, "published"), "INVALID");
    await updateEvent(admin, id, 1, form({ slug: "yeni-jam" }));
    await setEventStatus(admin, id, "published");
    expect((await getPublicEvent("yeni-jam"))?.id).toBe(id);
    await expectCode(setEventStatus(admin, id, "archived"), "INVALID");
  });
  it("eş zamanlı iki düzenlemeden ikincisi uyarılır", async () => {
    const event = await makeEvent(),
      admin = await actorWith(["admin", null]);
    const results = await Promise.allSettled([
      updateEvent(admin, event.id, 1, form()),
      updateEvent(admin, event.id, 1, form()),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });
  it("kopyanın teması değişince arşivdeki etkinlik aynı kalır", async () => {
    const admin = await actorWith(["admin", null]);
    const old = await makeEvent({ status: "archived", theme: { ...DEFAULT_THEME, background: "#BFE3F2" } });
    const id = await createEvent(admin, { name: "Kopya Jam", slug: "kopya", year: "2031", copyFromId: old.id });
    const copy = await reload(id);
    expect(copy).toMatchObject({ status: "draft", jamStart: null, theme: { background: "#BFE3F2" } });
    await updateTheme(admin, id, copy.version, DEFAULT_THEME);
    expect((await reload(old.id)).theme.background).toBe("#BFE3F2");
  });
  it("kopya; jüri kriterlerini, ödülleri, SSS'yi, şablonları ve görev tarifelerini taşır, kişiye özel ücreti taşımaz", async () => {
    const admin = await actorWith(["admin", null]),
      old = await makeEvent(),
      teacher = await makeUser(["instructor", old.id]);
    await saveCriteria(admin, old.id, {
      criteria: [
        { name: "Oynanış", minScore: 1, maxScore: 10, weight: 60 },
        { name: "Özgünlük", minScore: 0, maxScore: 5, weight: 40 },
      ],
    });
    const [, second] = await listCriteria(db(), old.id);
    await addAward(admin, old.id, {
      name: "En özgün",
      prize: "Kitap",
      kind: "criterion",
      rank: "",
      criterionId: second!.id,
      gameId: "",
    });
    await saveFaq(admin, old.id, null, { question: "Kimler katılabilir?", answer: "BAÜN öğrencileri" });
    await saveCertificateTemplate(admin, old.id, {
      kind: "jury",
      title: "Jüri Teşekkürü",
      body: "Katkıları için teşekkür ederiz.",
    });
    await saveTemplate(admin, old.id, { key: "rejected", subject: "Sonuç", body: "Merhaba {{ad}}" });
    await setRate(admin, old.id, { role: "instructor", userId: "", trainingId: "", hourly: "500" });
    await setRate(admin, old.id, { role: "instructor", userId: teacher.id, trainingId: "", hourly: "900" });
    const id = await createEvent(admin, { name: "Kopya Jam", slug: "kopya-icerik", year: "2031", copyFromId: old.id });

    const criteria = await listCriteria(db(), id);
    expect(criteria.map((c) => [c.name, c.minScore, c.maxScore, c.weight])).toEqual([
      ["Oynanış", 1, 10, 60],
      ["Özgünlük", 0, 5, 40],
    ]);
    expect(await listAwards(db(), id)).toMatchObject([{ name: "En özgün", criterionId: criteria[1]!.id }]);
    expect(await readFaqs(db(), id)).toMatchObject([{ question: "Kimler katılabilir?" }]);
    expect((await readTemplates(db(), id)).jury.title).toBe("Jüri Teşekkürü");
    expect((await listTemplates(admin, id)).find((t) => t.key === "rejected")).toMatchObject({ subject: "Sonuç" });
    expect((await listRates(admin, id)).map((r) => r.hourly)).toEqual([50_000]);
    // Kopya bağımsızdır: değişmesi kaynağı etkilemez.
    await saveCriteria(admin, id, { criteria: [{ name: "Tek", minScore: 0, maxScore: 10, weight: 100 }] });
    expect(await listCriteria(db(), old.id)).toHaveLength(2);
  });
  it("arşiv, yöneticiye ve doğrudan SQL'e karşı da korunur", async () => {
    const admin = await actorWith(["admin", null]),
      old = await makeEvent({ status: "archived" });
    await expectCode(updateEvent(admin, old.id, 1, form()), "CONFLICT");
    await expect(db().update(events).set({ name: "x" }).where(eq(events.id, old.id))).rejects.toThrow();
  });
});

describe("e-posta kuyruğu", () => {
  const mail = { recipient: "a@jam.test", subject: "Konu", body: "gizli bağlantı" };
  const row = async () => (await db().select().from(emailOutbox))[0]!;
  it("hata kaydı korur; denemeler bitince başarısız olur ve elle yeniden gönderilir", async () => {
    await enqueueMail(db(), mail);
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      await processOutbox(async () => {
        throw new Error("SMTP kapalı");
      });
      await db()
        .update(emailOutbox)
        .set({ nextAttemptAt: new Date(0) });
    }
    expect(await row()).toMatchObject({ status: "failed", attempts: MAX_ATTEMPTS, lastError: "SMTP kapalı" });
    await retryMail(await actorWith(["admin", null]), (await row()).id);
    await processOutbox(async () => {});
    expect(await row()).toMatchObject({ status: "sent", body: null });
  });
  it("iki işçi aynı postayı iki kez göndermez", async () => {
    await enqueueMail(db(), mail);
    let sent = 0;
    const transport = async () => {
      sent++;
    };
    await Promise.all([processOutbox(transport), processOutbox(transport)]);
    expect(sent).toBe(1);
  });
});
