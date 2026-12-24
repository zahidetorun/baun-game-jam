import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { samplePdf } from "@/lib/sample-pdf";
import { db } from "@/server/db";
import { applications, files, gameVersions, jamThemes, votes } from "@/server/db/schema";
import { submitApplication } from "@/server/modules/applications";
import { closeSubmissions, publishGame, saveGame, submitVersion } from "@/server/modules/games";
import { castVote } from "@/server/modules/jury";
import { actorWith, makeDepartment, makeFile, makeJam, makePublished, makeTeam, resetDb } from "../helpers";

beforeEach(resetDb);
const pdf = () => ({ name: "t.pdf", bytes: samplePdf("Transkript") });
async function game(state: "running" | "ended", eventId?: string) {
  const id = eventId ?? (await makeJam("running")).id,
    t = await makeTeam(id);
  await db()
    .insert(jamThemes)
    .values({ eventId: id, title: "Tema", revealAt: new Date(0) })
    .onConflictDoNothing();
  const gameId = await saveGame(t.actor, t.team.id, {
    title: `Oyun ${t.team.name}`,
    description: "Işığı açık tutarak gemileri kıyıya ulaştırdığımız bir oyun.",
    genre: "Bulmaca",
    engine: "Unity",
    instructions: "Ok tuşları",
    repoUrl: "",
    videoUrl: "",
    coverId: await makeFile(t.user.id, "image"),
    shots: [],
  });
  return { ...t, eventId: id, gameId, state };
}

describe("eş zamanlı yük", () => {
  it("60 kişi aynı anda, her biri iki kez başvurur: 60 kayıt, 60 dosya", async () => {
    const e = await makePublished(true),
      departmentId = (await makeDepartment()).id;
    const send = (n: number) =>
      submitApplication(
        { eventId: e.id, email: `${202310000000 + n}@ogr.balikesir.edu.tr` },
        {
          name: `Aday ${n}`,
          phone: "05551234567",
          departmentId,
          classYear: "2",
          gpa: "3,00",
          category: n % 3 ? "programmer" : "designer",
          consent: "on",
          answers: {},
        },
        pdf(),
      );
    await Promise.allSettled(Array.from({ length: 120 }, (_, i) => send(i % 60)));
    expect(await db().$count(applications)).toBe(60);
    expect(await db().$count(files)).toBe(60);
  }, 30_000);
  it("12 takım son anda dörder sürüm yükler: numaralar boşluksuz ve tekil", async () => {
    const first = await game("running"),
      list = [first];
    for (let i = 0; i < 11; i++) list.push(await game("running", first.eventId));
    await Promise.all(
      list.flatMap((g) =>
        Array.from({ length: 4 }, () =>
          submitVersion(g.actor, g.team.id, { downloadUrl: "https://ornek.com/o.zip", playable: false }),
        ),
      ),
    );
    const { rows } = await db().execute<{ n: number; top: number }>(
      sql`select count(*)::int as n, max(number)::int as top from ${gameVersions} group by game_id`,
    );
    expect(rows).toHaveLength(12);
    expect(rows.every((r) => r.n === 4 && r.top === 4)).toBe(true);
  }, 30_000);
  it("40 kişi iki oyuna aynı anda oy verir: kişi başına bir oy kalır", async () => {
    const a = await game("running"),
      b = await game("running", a.eventId),
      organizer = await actorWith(["organizer", a.eventId]);
    for (const g of [a, b])
      await submitVersion(g.actor, g.team.id, { downloadUrl: "https://ornek.com/o.zip", playable: false });
    await db().execute(sql`update events set jam_end = now() - interval '1 hour' where id = ${a.eventId}`);
    await closeSubmissions();
    for (const g of [a, b]) await publishGame(organizer, g.gameId, true);
    const voters = await Promise.all(Array.from({ length: 40 }, () => actorWith()));
    const results = await Promise.allSettled(voters.flatMap((v) => [castVote(v, a.gameId), castVote(v, b.gameId)]));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(40);
    expect(await db().$count(votes, eq(votes.eventId, a.eventId))).toBe(40);
  }, 60_000);
});
