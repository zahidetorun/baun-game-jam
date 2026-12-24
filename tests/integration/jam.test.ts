import { mkdtemp, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { settingsSchema, type EventSettings } from "@/lib/settings";
import { resolveSession } from "@/server/modules/auth";
import { db } from "@/server/db";
import {
  auditLogs,
  creativeInputs,
  emailOutbox,
  events,
  eventSettings,
  games,
  gameVersions,
  jamThemes,
  juryCriteria,
  juryReviews,
  teamRuns,
  teams,
  votes,
} from "@/server/db/schema";
import { readableFile } from "@/server/modules/files";
import {
  closeSubmissions,
  finalizeVersion,
  publicGame,
  publishGame,
  saveGame,
  submitVersion,
  teamGame,
  unpackPending,
} from "@/server/modules/games";
import { announceThemes, extendJam, readTheme, setTheme, themeStatus } from "@/server/modules/jam";
import {
  addAward,
  castVote,
  confirmVote,
  finalizeResults,
  juryBoard,
  myReview,
  readResults,
  reopenReview,
  requestVote,
  saveCriteria,
  saveReview,
  teamFeedback,
  voterKey,
} from "@/server/modules/jury";
import { isTeamMember } from "@/server/modules/membership";
import {
  applyTeams,
  generateTeams,
  getTeam,
  leaveEvent,
  listTeams,
  moveMember,
  openSupport,
  replySupport,
  saveTask,
  updateTeam,
} from "@/server/modules/teams";
import { unpackGame } from "@/server/modules/unpack";
import {
  actorWith,
  expectCode,
  makeFile,
  makeJam,
  makeParticipant,
  makePublished,
  makeTeam,
  makeZip,
  resetDb,
  signIn,
} from "../helpers";

beforeEach(resetDb);
const REASON = "Takım dengesi için gerekli.";
const setRules = (eventId: string, config: Partial<EventSettings>) =>
  db()
    .insert(eventSettings)
    .values({ eventId, config: { ...settingsSchema.parse({}), ...config } })
    .onConflictDoUpdate({ target: eventSettings.eventId, set: { config: { ...settingsSchema.parse({}), ...config } } });
const small = (set: object = {}) => ({
  teams: settingsSchema.shape.teams.parse({ teamCount: 2, programmersPerTeam: 2, designersPerTeam: 1, ...set }),
});

describe("takımlar", () => {
  async function full(designers = 2) {
    const e = await makePublished(false),
      organizer = await actorWith(["organizer", e.id]);
    await setRules(e.id, small());
    const people = [];
    for (let i = 0; i < 4; i++) people.push(await makeParticipant(e.id));
    for (let i = 0; i < designers; i++) people.push(await makeParticipant(e.id, "designer"));
    return { e, organizer, people };
  }
  it("yetersiz tasarımcıda ne taslak ne takım oluşur", async () => {
    const { e, organizer } = await full(1);
    await expectCode(generateTeams(organizer, e.id), "INVALID");
    expect(await db().select().from(teamRuns)).toHaveLength(0);
    expect(await db().select().from(teams)).toHaveLength(0);
  });
  it("taslak uygulanınca kurulur; iki kez uygulanamaz; katılımcı değişirse durur", async () => {
    const { e, organizer } = await full();
    const run = await generateTeams(organizer, e.id, 42);
    expect(await db().select().from(teams)).toHaveLength(0);
    const results = await Promise.allSettled([applyTeams(organizer, e.id, run), applyTeams(organizer, e.id, run)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await listTeams(organizer, e.id)).map((t) => t.members.map((m) => m.category).sort())).toEqual([
      ["designer", "programmer", "programmer"],
      ["designer", "programmer", "programmer"],
    ]);
    const second = await generateTeams(organizer, e.id);
    await makeParticipant(e.id);
    await expectCode(applyTeams(organizer, e.id, second), "CONFLICT");
  });
  it("elle değişiklik gerekçe ister ve geçmişe yazılır; yer değiştirme dağılımı korur", async () => {
    const { e, organizer } = await full();
    await applyTeams(organizer, e.id, await generateTeams(organizer, e.id));
    const [a, b] = await listTeams(organizer, e.id),
      x = a!.members.find((m) => m.category === "programmer")!,
      y = b!.members.find((m) => m.category === "programmer")!;
    await expect(
      moveMember(organizer, e.id, { userId: x.userId, target: `user:${y.userId}`, reason: "" }),
    ).rejects.toThrow();
    await moveMember(organizer, e.id, { userId: x.userId, target: `user:${y.userId}`, reason: REASON });
    const after = await listTeams(organizer, e.id);
    expect(after.find((t) => t.id === b!.id)!.members.some((m) => m.userId === x.userId)).toBe(true);
    expect(after.every((t) => t.members.length === 3)).toBe(true);
    expect((await db().select().from(teamRuns)).some((r) => r.kind === "manual" && r.note.includes(REASON))).toBe(true);
    await expectCode(
      moveMember((await signIn((await makeParticipant(e.id)).email)).actor, e.id, {
        userId: x.userId,
        target: `team:${b!.id}`,
        reason: REASON,
      }),
      "FORBIDDEN",
    );
  });
  it("ayrılan üyenin bütün erişimi açık oturumunda bile hemen düşer", async () => {
    const e = await makeJam("running"),
      { team, user } = await makeTeam(e.id),
      { token } = await signIn(user.email);
    const before = (await resolveSession(token))!;
    await saveTask(before, team.id, null, { title: "Menü", assigneeId: user.id });
    await leaveEvent(await actorWith(["organizer", e.id]), e.id, user.id, { reason: "Sağlık nedeniyle ayrıldı." });
    const after = (await resolveSession(token))!;
    expect(after.roles).toEqual([]);
    // Eski yetki bilgisi elinde olsa da üyelik veritabanından okunur.
    for (const actor of [before, after]) await expectCode(getTeam(actor, team.id), "NOT_FOUND");
    await expectCode(saveGame(after, team.id, GAME({})), "NOT_FOUND");
    expect((await db().execute(sql`select assignee_id from team_tasks`)).rows).toEqual([{ assignee_id: null }]);
  });
  it("yaratıcı girdileri yalnızca takım arkadaşları görür", async () => {
    const e = await makeJam("running"),
      a = await makeTeam(e.id),
      b = await makeTeam(e.id),
      teacher = await actorWith(["instructor", e.id]);
    await db()
      .insert(creativeInputs)
      .values({ eventId: e.id, userId: a.user.id, values: { kavram1: "Gizli fener" } });
    expect((await getTeam(a.actor, a.team.id)).inputs).toHaveLength(1);
    expect(JSON.stringify(await getTeam(teacher, a.team.id))).not.toContain("Gizli fener");
    await expectCode(getTeam(b.actor, a.team.id), "NOT_FOUND");
  });
  it("başka takıma görev yazılamaz, adı değiştirilemez; destek talebi izlenir", async () => {
    const e = await makeJam("running"),
      a = await makeTeam(e.id),
      b = await makeTeam(e.id),
      t1 = await actorWith(["instructor", e.id]),
      t2 = await actorWith(["assistant", e.id]);
    await expectCode(updateTeam(b.actor, a.team.id, { name: "Ele geçirildi", repoUrl: "" }), "NOT_FOUND");
    await expectCode(saveTask(a.actor, a.team.id, null, { title: "Görev", assigneeId: b.user.id }), "INVALID");
    await openSupport(a.actor, a.team.id, { title: "Çarpışma", body: "Karakter duvardan geçiyor." });
    const [request] = (await getTeam(a.actor, a.team.id)).support;
    const claims = await Promise.allSettled([
      replySupport(t1, request!.id, { next: "claim" }),
      replySupport(t2, request!.id, { next: "claim" }),
    ]);
    expect(claims.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    await expectCode(replySupport(b.actor, request!.id, { next: "reply", body: "Merhaba" }), "NOT_FOUND");
    await replySupport(a.actor, request!.id, { next: "resolve", body: "Çözüldü" });
    await expectCode(replySupport(t1, request!.id, { next: "reply", body: "Geç kaldım" }), "CONFLICT");
  });
});

describe("yarışma teması", () => {
  it("açıklanma anından önce katılımcıya, jüriye ve denetim kaydına sızmaz", async () => {
    const e = await makeJam("running"),
      organizer = await actorWith(["organizer", e.id]);
    await setTheme(organizer, e.id, { title: "Gelgit sırrı", description: "", revealAt: "2035-01-01T10:00" });
    expect(await readTheme(db(), e.id)).toBeNull();
    for (const role of ["participant", "jury", "instructor"] as const)
      expect(JSON.stringify(await themeStatus(await actorWith([role, e.id]), e.id))).not.toContain("Gelgit");
    expect(JSON.stringify(await db().select().from(auditLogs))).not.toContain("Gelgit");
    expect(await announceThemes()).toBe(0);
    await db()
      .update(jamThemes)
      .set({ revealAt: new Date(Date.now() - 1000) });
    expect((await themeStatus(await actorWith(["participant", e.id]), e.id)).theme!.title).toBe("Gelgit sırrı");
    const results = await Promise.all([announceThemes(), announceThemes()]);
    expect(results[0]! + results[1]!).toBe(1);
    await expectCode(setTheme(organizer, e.id, { title: "Başka", revealAt: "2035-01-01T10:00" }), "CONFLICT");
  });
  it("süre uzatma etkinliğin ya da tek takımın son tarihini değiştirir", async () => {
    const e = await makeJam("ended"),
      organizer = await actorWith(["organizer", e.id]),
      a = await makeTeam(e.id),
      b = await makeTeam(e.id);
    expect((await teamGame(a.actor, a.team.id)).open).toBe(false);
    await extendJam(organizer, e.id, { minutes: "120", reason: "Elektrik kesintisi yaşandı.", teamId: a.team.id });
    expect((await teamGame(a.actor, a.team.id)).open).toBe(true);
    expect((await teamGame(b.actor, b.team.id)).open).toBe(false);
    await extendJam(organizer, e.id, { minutes: "120", reason: "Elektrik kesintisi yaşandı.", teamId: "" });
    expect((await teamGame(b.actor, b.team.id)).open).toBe(true);
    await expectCode(extendJam(a.actor, e.id, { minutes: "600", reason: REASON, teamId: "" }), "FORBIDDEN");
  });
});

const GAME = (set: object) => ({
  title: "Fener Bekçisi",
  description: "Işığı açık tutarak gemileri kıyıya ulaştırdığımız bir oyun.",
  genre: "Bulmaca",
  engine: "Unity",
  instructions: "Ok tuşları",
  repoUrl: "",
  videoUrl: "",
  shots: [],
  ...set,
});
async function withGame(state: "running" | "ended" | "results" = "running") {
  const e = await makeJam("running"),
    t = await makeTeam(e.id);
  const gameId = await saveGame(t.actor, t.team.id, GAME({ coverId: await makeFile(t.user.id, "image") }));
  const zip = await makeZip({ "index.html": "<h1>Oyun</h1>" });
  const version = await submitVersion(t.actor, t.team.id, {
    fileId: await makeFile(t.user.id, "game", zip),
    downloadUrl: "",
    playable: true,
  });
  if (state !== "running") await shift(e.id, state);
  return { e, ...t, gameId, version };
}
const shift = (id: string, state: "ended" | "results") =>
  db().execute(
    sql`
      update events
      set
        jam_end = now() - interval '2 hours',
        results_at = ${state === "results" ? sql`now() - interval '1 hour'` : sql`now() + interval '1 day'`}
      where
        id = ${id}
    `,
  );

describe("oyun teslimi", () => {
  it("sürümler numaralanır; eş zamanlı iki teslim ayrı numara alır", async () => {
    const g = await withGame(),
      send = async () =>
        submitVersion(g.actor, g.team.id, { downloadUrl: "https://ornek.com/oyun.zip", playable: false });
    await Promise.all([send(), send()]);
    expect((await db().select().from(gameVersions)).map((v) => v.number).sort()).toEqual([1, 2, 3]);
  });
  it("süre dolunca bilgiler, sürüm ve kesinleştirme kapanır; doğrudan SQL de reddedilir", async () => {
    const g = await withGame("ended");
    await expectCode(saveGame(g.actor, g.team.id, GAME({ title: "Son anda" })), "CONFLICT");
    await expectCode(
      submitVersion(g.actor, g.team.id, { downloadUrl: "https://ornek.com/x.zip", playable: false }),
      "CONFLICT",
    );
    await expectCode(finalizeVersion(g.actor, g.team.id, g.version.id), "CONFLICT");
    await expect(
      db()
        .insert(gameVersions)
        .values({ gameId: g.gameId, number: 9, downloadUrl: "https://x.com/a", authorId: g.user.id }),
    ).rejects.toThrow();
    await expect(db().update(gameVersions).set({ notes: "değişti" })).rejects.toThrow();
  });
  it("seçilmeyen son sürüm kendiliğinden kesinleşir", async () => {
    const g = await withGame("ended");
    expect(await closeSubmissions()).toBe(1);
    expect((await db().select().from(games))[0]!.finalVersionId).toBe(g.version.id);
    expect(await closeSubmissions()).toBe(0);
  });
  it("başkasının yüklediği dosya bağlanamaz; yayımlanmadan dosyayı yalnızca ilgililer açar", async () => {
    const g = await withGame(),
      other = await makeTeam(g.e.id),
      organizer = await actorWith(["organizer", g.e.id]);
    await expectCode(
      submitVersion(g.actor, g.team.id, {
        fileId: await makeFile(other.user.id, "game"),
        downloadUrl: "",
        playable: false,
      }),
      "INVALID",
    );
    const file = g.version.fileId!;
    await expectCode(readableFile(other.actor, file, isTeamMember), "NOT_FOUND");
    await expectCode(readableFile(null, file, isTeamMember), "NOT_FOUND");
    expect((await readableFile(g.actor, file, isTeamMember)).id).toBe(file);
    await expectCode(publishGame(organizer, g.gameId, true), "CONFLICT");
    await shift(g.e.id, "ended");
    await closeSubmissions();
    expect(await publicGame("fener-bekcisi")).toBeNull();
    await publishGame(organizer, g.gameId, true);
    expect((await publicGame("fener-bekcisi"))!.game.id).toBe(g.gameId);
    expect((await readableFile(null, file, isTeamMember)).id).toBe(file);
  });
  it("HTML5 arşivi işçide açılır; tehlikeli arşivler iz bırakmadan reddedilir", async () => {
    const g = await withGame();
    await unpackPending();
    expect((await db().select().from(gameVersions).where(eq(gameVersions.id, g.version.id)))[0]).toMatchObject({
      play: "ready",
      playInfo: "index.html",
    });
    const dir = await mkdtemp(path.join(tmpdir(), "ac-"));
    const attempt = async (
      entries: Record<string, string | Buffer>,
      edit: (b: Buffer<ArrayBufferLike>) => Buffer<ArrayBufferLike> = (b) => b,
    ) => {
      const zip = path.join(dir, "a.zip");
      await writeFile(zip, edit(await makeZip(entries)) as never);
      return unpackGame(zip, path.join(dir, "cikti"));
    };
    const rename = (from: string, to: string) => (b: Buffer) =>
      Buffer.from(b.toString("latin1").replaceAll(from, to), "latin1");
    await expect(
      attempt({ "index.html": "x", "AAAAAAAAA.js": "x" }, rename("AAAAAAAAA.js", "../../kac.js")),
    ).rejects.toThrow();
    await expect(attempt({ "index.html": "x", "kur.exe": "MZ" })).rejects.toThrow("izin verilmez");
    await expect(attempt({ "oyun.js": "x" })).rejects.toThrow("index.html");
    await expect(attempt({ "index.html": "x", "bomba.json": Buffer.alloc(60 * 1024 * 1024) })).rejects.toThrow(
      "aşırı büyüyor",
    );
    expect(await readdir(dir)).toEqual(["a.zip"]);
    expect(await attempt({ "Build/index.html": "x" })).toBe("Build/index.html");
  });
});

describe("jüri", () => {
  const criteria = (w = 40) => [
    { name: "Oynanış", minScore: "1", maxScore: "10", weight: "60" },
    { name: "Görsel", minScore: "0", maxScore: "5", weight: String(w) },
  ];
  async function ready() {
    const g = await withGame("ended"),
      organizer = await actorWith(["organizer", g.e.id]),
      a = await actorWith(["jury", g.e.id]),
      b = await actorWith(["jury", g.e.id]);
    await closeSubmissions();
    await saveCriteria(organizer, g.e.id, { criteria: criteria() });
    const [c1, c2] = await db().select().from(juryCriteria).orderBy(juryCriteria.position);
    const score = (x: number, y: number, submit = true) => ({
      scores: { [c1!.id]: String(x), [c2!.id]: String(y) },
      feedback: "Işık kullanımı çok iyi olmuş.",
      submit,
    });
    return { ...g, organizer, a, b, score };
  }
  it("toplamı 100 olmayan ağırlıkları reddeder; puanlama başlayınca kriter değişmez", async () => {
    const j = await ready();
    await expect(saveCriteria(j.organizer, j.e.id, { criteria: criteria(30) })).rejects.toThrow("100");
    await saveReview(j.a, j.gameId, j.score(8, 4, false));
    await expectCode(saveCriteria(j.organizer, j.e.id, { criteria: criteria() }), "CONFLICT");
  });
  it("taslak değişir, onaylanan değişmez; başka jürinin puanına dokunulamaz", async () => {
    const j = await ready();
    await saveReview(j.a, j.gameId, j.score(5, 2, false));
    await saveReview(j.a, j.gameId, j.score(9, 4));
    await expectCode(saveReview(j.a, j.gameId, j.score(1, 0)), "CONFLICT");
    await expect(db().execute(sql`update jury_scores set score = 1`)).rejects.toThrow();
    await expect(db().execute(sql`update jury_reviews set feedback = 'x'`)).rejects.toThrow();
    // b'nin kaydı yalnızca b'ye yazılır; a'nınki aynı kalır.
    await saveReview(j.b, j.gameId, j.score(2, 1));
    expect(Object.values((await myReview(j.a, j.gameId)).scores).sort()).toEqual([4, 9]);
    expect((await juryBoard(j.a, j.e.id)).reviews).toHaveLength(1);
    await expect(saveReview(j.b, j.gameId, j.score(99, 1))).rejects.toThrow();
    await expectCode(myReview(j.organizer, j.gameId), "NOT_FOUND");
  });
  it("organizatör gerekçeyle yeniden açar; puanı kendisi değiştiremez", async () => {
    const j = await ready();
    await saveReview(j.a, j.gameId, j.score(9, 4));
    const [review] = await db().select().from(juryReviews);
    await expectCode(reopenReview(j.b, review!.id, { reason: REASON }), "FORBIDDEN");
    await reopenReview(j.organizer, review!.id, { reason: REASON });
    await saveReview(j.a, j.gameId, j.score(8, 4));
  });
  it("eksik değerlendirmeyle kesinleşmez; sonuç tarihinden önce kimse göremez", async () => {
    const j = await ready();
    await addAward(j.organizer, j.e.id, { name: "Birincilik", kind: "rank", rank: "1", criterionId: "", gameId: "" });
    await db()
      .update(events)
      .set({ jamEnd: new Date(Date.now() - 1000) });
    await setRules(j.e.id, { voting: settingsSchema.shape.voting.parse({ enabled: false }) });
    await expectCode(finalizeResults(j.organizer, j.e.id), "CONFLICT");
    await saveReview(j.a, j.gameId, j.score(10, 5));
    await finalizeResults(j.organizer, j.e.id);
    expect(await readResults(db(), j.e.id)).toBeNull();
    expect(await teamFeedback(j.team.id)).toEqual([]);
    await shift(j.e.id, "results");
    const results = (await readResults(db(), j.e.id))!;
    expect(results.ranking[0]).toMatchObject({ rank: 1, score: 100 });
    expect(results.awards[0]).toMatchObject({ name: "Birincilik", title: "Fener Bekçisi" });
    expect(await teamFeedback(j.team.id)).toHaveLength(1);
    await expectCode(saveReview(j.b, j.gameId, j.score(1, 1)), "CONFLICT");
  });
});

describe("halk oylaması", () => {
  async function open() {
    const g = await withGame("ended"),
      organizer = await actorWith(["organizer", g.e.id]);
    await closeSubmissions();
    await publishGame(organizer, g.gameId, true);
    return { ...g, organizer };
  }
  it("eş zamanlı oylardan yalnızca biri sayılır; kendi oyununa oy verilemez", async () => {
    const g = await open(),
      voter = await actorWith();
    const results = await Promise.allSettled(Array.from({ length: 8 }, () => castVote(voter, g.gameId)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await db().select().from(votes)).toHaveLength(1);
    await expectCode(castVote(g.actor, g.gameId), "FORBIDDEN");
    await expect(db().execute(sql`update votes set voter_hash = 'x'`)).rejects.toThrow();
  });
  it("ziyaretçi e-postasını doğrular; +takma ad ve nokta yeni oy hakkı vermez; adres saklanmaz", async () => {
    const g = await open();
    await requestVote(g.gameId, { email: "ayse.kaya@gmail.com" }, null);
    expect(await db().select().from(votes)).toHaveLength(0);
    const token = (
      await db().select().from(emailOutbox).where(eq(emailOutbox.recipient, "ayse.kaya@gmail.com"))
    )[0]!.body!.match(/token=(\S+)/)![1]!;
    await confirmVote(token);
    await expectCode(confirmVote(token), "INVALID");
    expect(voterKey(g.e.id, "AyseKaya+2@googlemail.com")).toBe(voterKey(g.e.id, "ayse.kaya@gmail.com"));
    expect(JSON.stringify(await db().select().from(votes))).not.toContain("ayse");
  });
  it("oylama penceresi ve alan adı kısıtı uygulanır", async () => {
    const g = await open();
    await setRules(g.e.id, { voting: settingsSchema.shape.voting.parse({ emailDomains: ["balikesir.edu.tr"] }) });
    await expectCode(requestVote(g.gameId, { email: "a@gmail.com" }, null), "INVALID");
    await requestVote(g.gameId, { email: "a@ogr.balikesir.edu.tr" }, null);
    await shift(g.e.id, "results");
    await expectCode(castVote(await actorWith(), g.gameId), "CONFLICT");
  });
});
