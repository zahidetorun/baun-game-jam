import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_THEME } from "@/lib/theme";
import { db } from "@/server/db";
import { emailOutbox, events, roleAssignments } from "@/server/db/schema";
import { assignStaff, createEvent, getManagedEvent, getPublicEvent, listManagedEvents, removeStaff, setEventStatus, updateEvent, updateTheme } from "@/server/modules/events";
import { enqueueMail, MAX_ATTEMPTS, processOutbox, retryMail } from "@/server/modules/mail";
import { actorWith, expectCode, form, makeEvent, makeUser, resetDb } from "../helpers";

beforeEach(resetDb);
const reload = async (id: string) => (await db().select().from(events).where(eq(events.id, id)))[0]!;

describe("etkinlik yetkileri", () => {
  it("organizatör başka etkinliği göremez ve değiştiremez", async () => {
    const mine = await makeEvent(), other = await makeEvent();
    const actor = await actorWith(["organizer", mine.id]);
    await expectCode(getManagedEvent(actor, other.id), "NOT_FOUND");
    await expectCode(updateEvent(actor, other.id, 1, form()), "FORBIDDEN");
    expect((await listManagedEvents(actor)).map((e) => e.id)).toEqual([mine.id]);
  });
  it("eğitmen etkinliği görür ama değiştiremez", async () => {
    const event = await makeEvent(), actor = await actorWith(["instructor", event.id]);
    expect((await getManagedEvent(actor, event.id)).id).toBe(event.id);
    await expectCode(updateTheme(actor, event.id, 1, DEFAULT_THEME), "FORBIDDEN");
  });
  it("taslak etkinlik herkese açık adresten okunamaz", async () => expect(await getPublicEvent((await makeEvent()).slug)).toBeNull());
  it("organizatör başka organizatör atayamaz ve kaldıramaz, eğitmen atayabilir", async () => {
    const event = await makeEvent(), actor = await actorWith(["organizer", event.id]), user = await makeUser();
    await expectCode(assignStaff(actor, event.id, { email: user.email, role: "organizer" }), "FORBIDDEN");
    await assignStaff(actor, event.id, { email: user.email, role: "instructor" });
    const [own] = await db().select().from(roleAssignments).where(eq(roleAssignments.userId, actor.id));
    await expectCode(removeStaff(actor, event.id, own!.id), "FORBIDDEN");
    expect(await db().select().from(roleAssignments).where(eq(roleAssignments.id, own!.id))).toHaveLength(1);
  });
  it("başka etkinliğin görev kaydı silinemez", async () => {
    const mine = await makeEvent(), other = await makeEvent();
    const victim = await makeUser(["jury", other.id]);
    const [row] = await db().select().from(roleAssignments).where(eq(roleAssignments.userId, victim.id));
    await expectCode(removeStaff(await actorWith(["organizer", mine.id]), mine.id, row!.id), "NOT_FOUND");
  });
});

describe("etkinlik yaşam döngüsü", () => {
  it("bir etkinliğe birden çok organizatör, bir kişiye birden çok rol atanır", async () => {
    const event = await makeEvent(), admin = await actorWith(["admin", null]), a = await makeUser(), b = await makeUser();
    await assignStaff(admin, event.id, { email: a.email, role: "organizer" });
    await assignStaff(admin, event.id, { email: b.email, role: "organizer" });
    await assignStaff(admin, event.id, { email: b.email, role: "jury" });
    await expectCode(assignStaff(admin, event.id, { email: b.email, role: "jury" }), "CONFLICT");
  });
  it("ters sıralı tarihleri reddeder", async () => {
    const event = await makeEvent(), admin = await actorWith(["admin", null]);
    await expect(updateEvent(admin, event.id, 1, form({ jamEnd: "2030-02-01T09:00" }))).rejects.toThrow();
  });
  it("eksik bilgiyle yayınlanmaz; tamamlanınca yayınlanır", async () => {
    const admin = await actorWith(["admin", null]), id = await createEvent(admin, { name: "Yeni Jam", slug: "yeni-jam", year: "2030" });
    await expectCode(setEventStatus(admin, id, "published"), "INVALID");
    await updateEvent(admin, id, 1, form({ slug: "yeni-jam" }));
    await setEventStatus(admin, id, "published");
    expect((await getPublicEvent("yeni-jam"))?.id).toBe(id);
    await expectCode(setEventStatus(admin, id, "archived"), "INVALID");
  });
  it("eş zamanlı iki düzenlemeden ikincisi uyarılır", async () => {
    const event = await makeEvent(), admin = await actorWith(["admin", null]);
    const results = await Promise.allSettled([updateEvent(admin, event.id, 1, form()), updateEvent(admin, event.id, 1, form())]);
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
  it("arşiv, yöneticiye ve doğrudan SQL'e karşı da korunur", async () => {
    const admin = await actorWith(["admin", null]), old = await makeEvent({ status: "archived" });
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
      await processOutbox(async () => { throw new Error("SMTP kapalı"); });
      await db().update(emailOutbox).set({ nextAttemptAt: new Date(0) });
    }
    expect(await row()).toMatchObject({ status: "failed", attempts: MAX_ATTEMPTS, lastError: "SMTP kapalı" });
    await retryMail(await actorWith(["admin", null]), (await row()).id);
    await processOutbox(async () => {});
    expect(await row()).toMatchObject({ status: "sent", body: null });
  });
  it("iki işçi aynı postayı iki kez göndermez", async () => {
    await enqueueMail(db(), mail);
    let sent = 0;
    const transport = async () => { sent++; };
    await Promise.all([processOutbox(transport), processOutbox(transport)]);
    expect(sent).toBe(1);
  });
});
