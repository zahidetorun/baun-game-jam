import { describe, expect, it } from "vitest";
import { parseLocal, toLocalInput } from "@/lib/dates";
import { eventPhases, nextMilestone } from "@/lib/phases";
import { contrast, DEFAULT_THEME, themeSchema } from "@/lib/theme";
import { can, type Actor } from "@/server/auth/permissions";

describe("tarih", () => {
  it("girdiyi Türkiye saati sayar", () =>
    expect(parseLocal("2030-01-01T00:30")?.toISOString()).toBe("2029-12-31T21:30:00.000Z"));
  it("gidiş dönüşte değişmez", () => expect(toLocalInput(parseLocal("2030-07-15T18:45"))).toBe("2030-07-15T18:45"));
  it("olmayan günü reddeder", () => expect(parseLocal("2030-02-31T10:00")).toBeNull());
});

describe("aşamalar", () => {
  const d = (x: number) => new Date(Date.UTC(2030, 0, x));
  const e = {
    applicationStart: d(1),
    applicationEnd: d(5),
    trainingStart: d(6),
    trainingEnd: d(10),
    jamStart: d(11),
    jamEnd: d(13),
    resultsAt: d(14),
  };
  it("etkin aşamayı bulur", () =>
    expect(eventPhases(e, d(7)).map((p) => p.state)).toEqual(["done", "current", "upcoming", "upcoming"]));
  it("bitiş anında aşama kapanır", () => expect(eventPhases(e, d(5))[0]!.state).toBe("done"));
  it("sonuçlar açıklanınca bütün aşamalar tamamlanır", () =>
    expect(eventPhases(e, d(14)).every((p) => p.state === "done")).toBe(true));
  it("sıradaki anı verir", () => expect(nextMilestone(e, d(12))?.at).toEqual(d(13)));
  it("her şey bitince geri sayım yoktur", () => expect(nextMilestone(e, d(20))).toBeNull());
});

describe("tema", () => {
  it("siyah-beyaz kontrastı 21'dir", () => expect(contrast("#000000", "#ffffff")).toBeCloseTo(21));
  it("okunmayan renk çiftini reddeder", () =>
    expect(themeSchema.safeParse({ ...DEFAULT_THEME, background: "#FFFFFF", ink: "#EEEEEE" }).success).toBe(false));
  it("CSS enjeksiyonunu reddeder", () =>
    expect(themeSchema.safeParse({ ...DEFAULT_THEME, accent: "red;}body{display:none" }).success).toBe(false));
});

describe("yetki matrisi", () => {
  const actor = (roles: Actor["roles"], mustChangePassword = false): Actor => ({
    id: "1",
    email: "",
    name: "",
    sessionId: "",
    mustChangePassword,
    roles,
  });
  it("rol yalnızca kendi etkinliğinde geçerlidir", () => {
    const a = actor([{ role: "organizer", eventId: "A" }]);
    expect(can(a, "event.update", "A")).toBe(true);
    expect(can(a, "event.update", "B")).toBe(false);
    expect(can(a, "event.update")).toBe(false);
  });
  it("katılımcı taslak göremez", () =>
    expect(can(actor([{ role: "participant", eventId: "A" }]), "event.viewDraft", "A")).toBe(false));
  it("ziyaretçinin yetkisi yoktur", () => expect(can(null, "user.manage")).toBe(false));
  it("geçici parolayla yönetici bile işlem yapamaz", () =>
    expect(can(actor([{ role: "admin", eventId: null }], true), "user.manage")).toBe(false));
});
