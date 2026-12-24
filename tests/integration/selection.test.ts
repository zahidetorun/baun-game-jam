import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { applications, emailOutbox, evaluationCriteria, roleAssignments, users } from "@/server/db/schema";
import { getSettings, saveSettings } from "@/server/modules/application-settings";
import { updateEvent } from "@/server/modules/events";
import { expireInvitations, listInvitations, respond } from "@/server/modules/invitations";
import { processOutbox } from "@/server/modules/mail";
import {
  applySelection,
  csvCell,
  decideManually,
  exportCsv,
  getApplication,
  listApplications,
  previewSelection,
  saveReview,
  setStudentCheck,
} from "@/server/modules/selection";
import {
  actorWith,
  expectCode,
  form,
  makeApplication,
  makeEvent,
  makePublished,
  PASSWORD,
  resetDb,
  signIn,
} from "../helpers";
import { hashPassword } from "@/server/auth/crypto";

beforeEach(resetDb);
const REASON = "Portfolyosu kampa çok uygun.";
const statusOf = async (id: string) => (await db().select().from(applications).where(eq(applications.id, id)))[0]!;
async function review(
  actor: Awaited<ReturnType<typeof actorWith>>,
  app: { id: string; eventId: string },
  score: number,
  note = "",
) {
  const criteria = await db().select().from(evaluationCriteria).where(eq(evaluationCriteria.eventId, app.eventId));
  await saveReview(actor, app.id, { scores: Object.fromEntries(criteria.map((c) => [c.id, String(score)])), note });
}
const accept = (actor: Awaited<ReturnType<typeof actorWith>>, id: string) =>
  decideManually(actor, id, { decision: "accept", reason: REASON });
/** Adayın açılan hesabına parola verip giriş yapar. */
async function candidate(email: string) {
  await db()
    .update(users)
    .set({ passwordHash: await hashPassword(PASSWORD) })
    .where(eq(users.email, email));
  return (await signIn(email)).actor;
}

describe("puanlama ve sıralama", () => {
  it("ağırlıklı ortalamaya sınıf ve tekrar başvuru önceliği ekler", async () => {
    const e = await makePublished(false, { year: 2030 }),
      old = await makeEvent({ year: 2029 });
    const a = await actorWith(["organizer", e.id]),
      b = await actorWith(["organizer", e.id]);
    const plain = await makeApplication(e.id, { classYear: 4 }),
      second = await makeApplication(e.id, { classYear: 2 }),
      again = await makeApplication(e.id, { classYear: 3 });
    await makeApplication(old.id, { studentNo: again.studentNo, status: "rejected" });
    for (const app of [plain, second, again]) {
      await review(a, app, 6);
      await review(b, app, 8);
    }
    const { rows } = await listApplications(a, e.id, {});
    expect(rows.map((r) => [r.id, r.total, r.reapplicant])).toEqual([
      [again.id, 85, true],
      [second.id, 80, false],
      [plain.id, 70, false],
    ]);
  });
  it("aynı yıl veya sonraki yıldaki ret, tekrar başvuru sayılmaz", async () => {
    const e = await makePublished(false, { year: 2030 }),
      same = await makeEvent({ year: 2030 }),
      actor = await actorWith(["organizer", e.id]);
    const app = await makeApplication(e.id);
    await makeApplication(same.id, { studentNo: app.studentNo, status: "rejected" });
    expect((await listApplications(actor, e.id, {})).rows[0]!.reapplicant).toBe(false);
  });
  it("kendi puanını vermeyen başkasının puanını, kimse başkasının özel notunu göremez", async () => {
    const e = await makePublished(false),
      a = await actorWith(["organizer", e.id]),
      b = await actorWith(["organizer", e.id]),
      app = await makeApplication(e.id);
    await review(a, app, 9, "gizli not");
    const before = await getApplication(b, app.id);
    expect(before).toMatchObject({ others: [], hiddenReviews: 1 });
    expect((await listApplications(b, e.id, {})).rows[0]).toMatchObject({ total: null, base: null });
    await review(b, app, 5);
    const after = await getApplication(b, app.id);
    expect(after.others).toHaveLength(1);
    expect(JSON.stringify(after)).not.toContain("gizli not");
  });
  it("aralık dışı puanı, başka etkinliğin organizatörünü ve puanlama sonrası kriter değişikliğini reddeder", async () => {
    const e = await makePublished(false),
      other = await makePublished(false),
      a = await actorWith(["organizer", e.id]),
      app = await makeApplication(e.id);
    await expect(review(a, app, 11)).rejects.toThrow();
    await expectCode(review(await actorWith(["organizer", other.id]), app, 5), "FORBIDDEN");
    await review(a, app, 5);
    const { config } = await getSettings(a, e.id);
    await expectCode(
      saveSettings(a, e.id, { ...config, criteria: [{ name: "Tek", maxScore: 10, weight: 100 }] }),
      "CONFLICT",
    );
  });
  it("süzgeçteki SQL denemesi zararsızdır", async () => {
    const e = await makePublished(false),
      a = await actorWith(["organizer", e.id]);
    await makeApplication(e.id);
    expect(
      (
        await listApplications(a, e.id, {
          q: "'; drop table applications; --",
          sort: "name; drop table users" as "name",
        })
      ).rows,
    ).toHaveLength(0);
    expect((await listApplications(a, e.id, { q: "%" })).rows).toHaveLength(0);
    expect((await listApplications(a, e.id, {})).rows).toHaveLength(1);
  });
});

describe("seçim", () => {
  it("son kontenjan için eş zamanlı iki kabulden yalnızca biri başarılı olur", async () => {
    const e = await makePublished(false, { programmerQuota: 1 }),
      a = await actorWith(["organizer", e.id]),
      b = await actorWith(["organizer", e.id]);
    const x = await makeApplication(e.id),
      y = await makeApplication(e.id);
    const results = await Promise.allSettled([accept(a, x.id), accept(b, y.id)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await db().select().from(applications)).filter((r) => r.status === "accepted")).toHaveLength(1);
  });
  it("listeleri kontenjana göre oluşturur; iki kez uygulanamaz", async () => {
    const e = await makePublished(false, { programmerQuota: 1, designerQuota: 0 }),
      a = await actorWith(["organizer", e.id]);
    const apps = [await makeApplication(e.id), await makeApplication(e.id), await makeApplication(e.id)];
    for (const [i, app] of apps.entries()) await review(a, app, 9 - i);
    const fake = await makeApplication(e.id, { studentCheck: "rejected" });
    const p = await previewSelection(a, e.id, 1);
    const go = () => applySelection(a, e.id, { waitlistSize: 1, fingerprint: p.fingerprint });
    const results = await Promise.allSettled([go(), go()]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await Promise.all([...apps, fake].map(async (x) => (await statusOf(x.id)).status))).toEqual([
      "accepted",
      "waitlisted",
      "rejected",
      "rejected",
    ]);
  });
  it("eksik kontrol veya ön izleme sonrası değişiklik varsa durur", async () => {
    const e = await makePublished(false),
      a = await actorWith(["organizer", e.id]),
      b = await actorWith(["organizer", e.id]);
    const x = await makeApplication(e.id),
      y = await makeApplication(e.id, { studentCheck: "pending" });
    await review(a, x, 9);
    await review(a, y, 5);
    const run = async (fingerprint: string) => applySelection(a, e.id, { waitlistSize: 0, fingerprint });
    await expectCode(run((await previewSelection(a, e.id, 0)).fingerprint), "CONFLICT");
    await setStudentCheck(a, y.id, "verified");
    const p = await previewSelection(a, e.id, 0);
    await review(b, x, 0);
    await expectCode(run(p.fingerprint), "CONFLICT");
    await run((await previewSelection(a, e.id, 0)).fingerprint);
  });
  it("gerekçesiz, süre bitmeden veya doğrulanmamış adaya manuel kabul yapılmaz", async () => {
    const open = await makePublished(true),
      closed = await makePublished(false),
      a = await actorWith(["organizer", open.id], ["organizer", closed.id]);
    await expectCode(accept(a, (await makeApplication(open.id)).id), "CONFLICT");
    await expectCode(accept(a, (await makeApplication(closed.id, { studentCheck: "pending" })).id), "CONFLICT");
    await expect(
      decideManually(a, (await makeApplication(closed.id)).id, { decision: "accept", reason: "" }),
    ).rejects.toThrow();
  });
  it("kontenjan, kabul edilenlerin altına indirilemez", async () => {
    const e = await makePublished(false),
      a = await actorWith(["organizer", e.id]);
    await accept(a, (await makeApplication(e.id)).id);
    await expectCode(updateEvent(a, e.id, 1, form({ programmerQuota: "0" })), "INVALID");
  });
});

describe("kabul ve onay", () => {
  it("SMTP hatasında kabul ve hesap korunur, e-posta sonra gider", async () => {
    const e = await makePublished(false),
      a = await actorWith(["organizer", e.id]),
      app = await makeApplication(e.id);
    await accept(a, app.id);
    await processOutbox(async () => {
      throw new Error("SMTP kapalı");
    });
    expect((await statusOf(app.id)).status).toBe("accepted");
    expect(await db().select().from(users).where(eq(users.email, app.email))).toHaveLength(1);
    await db()
      .update(emailOutbox)
      .set({ nextAttemptAt: new Date(0) });
    const subjects: string[] = [];
    await processOutbox(async (m) => {
      subjects.push(m.subject);
    });
    expect(subjects).toHaveLength(2);
  });
  it("katılımcı rolü yalnızca onayla verilir; davete başkası yanıt veremez", async () => {
    const e = await makePublished(false),
      a = await actorWith(["organizer", e.id]),
      app = await makeApplication(e.id);
    await accept(a, app.id);
    await expectCode(respond(a, app.id, true), "NOT_FOUND");
    const me = await candidate(app.email);
    expect(me.roles.map((r) => r.role)).toEqual(["applicant"]);
    expect(await listInvitations(me)).toHaveLength(1);
    await respond(me, app.id, true);
    const roles = await db().select().from(roleAssignments).where(eq(roleAssignments.userId, me.id));
    expect(roles.map((r) => r.role)).toEqual(["participant"]);
    await expectCode(respond(me, app.id, false), "CONFLICT");
  });
  it("ret ve süre dolumu, sıradaki yedeği davet eder", async () => {
    const e = await makePublished(false, { programmerQuota: 1 }),
      a = await actorWith(["organizer", e.id]);
    const [x, y, z] = [await makeApplication(e.id), await makeApplication(e.id), await makeApplication(e.id)] as const;
    await accept(a, x.id);
    for (const w of [y, z]) await decideManually(a, w.id, { decision: "waitlist", reason: REASON });
    await respond(await candidate(x.email), x.id, false);
    expect(await Promise.all([x, y, z].map(async (r) => (await statusOf(r.id)).status))).toEqual([
      "declined",
      "accepted",
      "waitlisted",
    ]);
    await db()
      .update(applications)
      .set({ confirmBy: new Date(0) })
      .where(eq(applications.id, y.id));
    await expectCode(respond(await candidate(y.email), y.id, true), "CONFLICT");
    const [m, n] = await Promise.all([expireInvitations(), expireInvitations()]);
    expect(m + n).toBe(1);
    expect(await Promise.all([y, z].map(async (r) => (await statusOf(r.id)).status))).toEqual(["expired", "accepted"]);
  });
});

describe("dışa aktarma", () => {
  it("formül enjeksiyonunu etkisizleştirir ve yetki ister", async () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    const e = await makePublished(false);
    await makeApplication(e.id, { name: "=1+1 Aday" });
    expect(await exportCsv(await actorWith(["organizer", e.id]), e.id)).toContain(`"'=1+1 Aday"`);
    await expectCode(exportCsv(await actorWith(["jury", e.id]), e.id), "FORBIDDEN");
  });
});
