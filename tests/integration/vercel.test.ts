import { readdirSync, rmSync, utimesSync } from "node:fs";
import path from "node:path";
import { put } from "@vercel/blob/client";
import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { samplePdf } from "@/lib/sample-pdf";
import { db } from "@/server/db";
import { files, gameVersions, jobRuns } from "@/server/db/schema";
import { runDueJobs } from "@/server/jobs";
import {
  deleteRecord,
  directUploadTicket,
  finishDirectUpload,
  purgeIncoming,
  readStored,
  receiveUpload,
  storePdf,
} from "@/server/modules/files";
import { ensureUnpacked, unpackPending } from "@/server/modules/games";
import { servePlay } from "@/server/play";
import { openObject, playRoot } from "@/server/storage";
import { actorWith, expectCode, makeJam, makeTeam, makeZip, resetDb } from "../helpers";

// Vercel'deki düzen: kalıcı disk yok, dosyalar Blob'da. Ortam, modüller yüklenmeden önce hazırlanmalı.
const depot = await vi.hoisted(async () => {
  process.env.BLOB_READ_WRITE_TOKEN = "vercel_blob_rw_testdeposu_gizli";
  const { mkdtempSync: make } = await import("node:fs"),
    { tmpdir: tmp } = await import("node:os");
  const folder = make(`${tmp()}/jam-blob-`);
  process.env.BLOB_TAKLIT_DIR = folder;
  process.env.TMPDIR = make(`${tmp()}/jam-vercel-`);
  // @ts-expect-error -- tür bildirimi olmayan test yardımcısı
  await import("../blob-taklidi.mjs");
  return folder;
});
beforeEach(async () => {
  await resetDb();
  await db().delete(jobRuns);
  for (const name of readdirSync(depot)) rmSync(path.join(depot, name));
});
const uploadDirect = async (
  actor: Awaited<ReturnType<typeof actorWith>>,
  kind: "video" | "game" | "document",
  name: string,
  bytes: Buffer,
) => {
  const { key, token } = await directUploadTicket(actor, kind, name, bytes.length);
  await put(key, bytes, { access: "private", token });
  return { key, token };
};
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypisom"), Buffer.alloc(6_000_000, 7)]);

describe("Vercel Blob deposu", () => {
  it("transkript depoya yazılır, okunur ve kaydıyla birlikte silinir", async () => {
    const actor = await actorWith(),
      pdf = samplePdf("deneme"),
      { record } = await storePdf({ name: "t.pdf", bytes: pdf });
    const [row] = await db()
      .insert(files)
      .values({ ...record, ownerId: actor.id })
      .returning();
    expect((await readStored(row!.id)).bytes.equals(pdf)).toBe(true);
    await (
      await deleteRecord(db(), row!.id)
    )();
    expect(readdirSync(depot)).toEqual([]);
  });
  it("4 MB üzerindeki transkripti reddeder", () =>
    expect(storePdf({ name: "t.pdf", bytes: Buffer.alloc(4 * 1024 * 1024 + 1) })).rejects.toThrow("4 MB"));
  it("aralık isteği dosyanın yalnızca o bölümünü verir", async () => {
    const { record } = await storePdf({ name: "t.pdf", bytes: samplePdf("aralık") }),
      part = await openObject(record.storageKey, { start: 0, end: 4 });
    if (!part || part === "range") throw new Error("açılmadı");
    expect(await new Response(part.stream).text()).toBe("%PDF-");
    expect(part).toMatchObject({ start: 0, end: 4, size: record.size, partial: true });
    expect(await openObject(record.storageKey, { start: 9_999_999 })).toBe("range");
    expect(await openObject("yok.pdf")).toBeNull();
  });
  it("depo aralığı uygulamasa da istenen bölüm verilir", async () => {
    const pdf = samplePdf("aralık"),
      { record } = await storePdf({ name: "t.pdf", bytes: pdf });
    process.env.BLOB_TAKLIT_ARALIKSIZ = "1";
    try {
      for (const [start, end] of [
        [0, 4],
        [10, 25],
        [7, undefined],
      ] as const) {
        const part = await openObject(record.storageKey, { start, end });
        if (!part || part === "range") throw new Error("açılmadı");
        expect(part.partial).toBe(true);
        const bytes = Buffer.from(await new Response(part.stream).arrayBuffer());
        expect(bytes.equals(pdf.subarray(start, end === undefined ? undefined : end + 1))).toBe(true);
      }
      expect(await openObject(record.storageKey, { start: 9_999_999 })).toBe("range");
    } finally {
      delete process.env.BLOB_TAKLIT_ARALIKSIZ;
    }
  });
  it("büyük dosya doğrudan depoya gider, denetlenip kaydedilir", async () => {
    const actor = await actorWith(),
      { key } = await uploadDirect(actor, "video", "tanitim.mp4", MP4),
      row = await finishDirectUpload(actor, "video", "tanitim.mp4", key);
    expect(row).toMatchObject({ storageKey: key, size: MP4.length, mime: "video/mp4", scope: "owner" });
    await expect(finishDirectUpload(actor, "video", "tanitim.mp4", key)).rejects.toThrow("zaten");
    expect((await readStored(row.id)).bytes.equals(MP4)).toBe(true);
  });
  it("izin tek dosyaya, tek kez geçerlidir; denetlenen dosya sonradan değiştirilemez", async () => {
    const actor = await actorWith(),
      { key, token } = await uploadDirect(actor, "video", "a.mp4", MP4);
    await expect(put(key, "baska", { access: "private", token })).rejects.toThrow();
    await expect(put("baska.mp4", "baska", { access: "private", token })).rejects.toThrow();
  });
  it("içeriği uymayan dosya depodan silinir; başkasının yüklemesi kaydedilemez", async () => {
    const actor = await actorWith(),
      other = await actorWith(),
      { key } = await uploadDirect(actor, "video", "a.mp4", Buffer.from("MZ......"));
    await expectCode(finishDirectUpload(other, "video", "a.mp4", key), "NOT_FOUND");
    await expectCode(finishDirectUpload(actor, "video", "../../a.mp4", "../a.mp4"), "NOT_FOUND");
    expect(readdirSync(depot)).toHaveLength(1);
    await expect(finishDirectUpload(actor, "video", "a.mp4", key)).rejects.toThrow("uyuşmuyor");
    expect(readdirSync(depot)).toEqual([]);
  });
  it("sınırı aşan ya da türü uymayan dosyaya izin verilmez", async () => {
    const actor = await actorWith();
    await expectCode(directUploadTicket(actor, "video", "a.mp4", 101 * 1024 * 1024), "INVALID");
    await expectCode(directUploadTicket(actor, "video", "a.exe", 10), "INVALID");
  });
  it("bir gün içinde tamamlanmayan yüklemeler silinir, kaydedilenler kalır", async () => {
    const actor = await actorWith(),
      kept = await uploadDirect(actor, "video", "a.mp4", MP4);
    await finishDirectUpload(actor, "video", "a.mp4", kept.key);
    await uploadDirect(actor, "video", "b.mp4", MP4);
    expect(await purgeIncoming()).toBe(0);
    const old = new Date(Date.now() - 2 * 86_400_000);
    for (const name of readdirSync(depot)) utimesSync(path.join(depot, name), old, old);
    expect(await purgeIncoming()).toBe(1);
    expect(readdirSync(depot).map(decodeURIComponent)).toEqual([kept.key]);
  });
});

describe("oyunlar arşivden sunulur", () => {
  async function version() {
    const e = await makeJam("running"),
      t = await makeTeam(e.id),
      zip = await makeZip({ "index.html": "<h1>Oyun</h1>", "veri/ses 1 ğ.js": "1" }),
      file = await receiveUpload(t.actor, "game", "oyun.zip", new Response(new Uint8Array(zip)).body!);
    const { rows } = await db().execute<{ id: string }>(sql`
      insert into
        games (team_id, event_id, slug, title, description, genre, engine, instructions, cover_id)
      values
        (${t.team.id}, ${e.id}, 'oyun', 'Oyun', 'a', 'a', 'a', 'a', ${file.id})
      returning
        id
    `);
    const [v] = await db()
      .insert(gameVersions)
      .values({ gameId: rows[0]!.id, number: 1, notes: "", fileId: file.id, play: "pending", authorId: t.user.id })
      .returning();
    return v!.id;
  }
  it("açılmış klasör silinse de oyun yeniden hazırlanır; eş zamanlı istekler çakışmaz", async () => {
    const id = await version();
    expect((await servePlay("GET", `/${id}/index.html`, ensureUnpacked)).status).toBe(404);
    expect(await unpackPending()).toBe(1);
    rmSync(playRoot(), { recursive: true });
    const replies = await Promise.all([1, 2, 3, 4].map(() => servePlay("GET", `/${id}/index.html`, ensureUnpacked)));
    for (const r of replies) expect(await r.text()).toBe("<h1>Oyun</h1>");
    expect(replies[0]!.headers.get("content-security-policy")).toContain("sandbox allow-scripts");
    expect((await servePlay("GET", `/${id}/${encodeURIComponent("veri/ses 1 ğ.js")}`, ensureUnpacked)).status).toBe(
      200,
    );
    expect((await servePlay("GET", `/${id}/yok.js`, ensureUnpacked)).status).toBe(404);
  });
  it("bilinmeyen sürüm 404 döner", async () =>
    expect((await servePlay("GET", "/00000000-0000-0000-0000-000000000000/index.html", ensureUnpacked)).status).toBe(
      404,
    ));
});

describe("işçi süreci olmadan arka plan işleri", () => {
  it("zamanı gelen iş bir kez çalışır; aynı anda gelen istek onu yeniden almaz", async () => {
    const [a, b] = await Promise.all([runDueJobs(), runDueJobs()]);
    expect(a + b).toBe(await db().$count(jobRuns));
    expect(await runDueJobs()).toBe(0);
    await db()
      .update(jobRuns)
      .set({ nextRunAt: sql`now() - interval '1 second'` })
      .where(eq(jobRuns.name, "e-postalar"));
    expect(await runDueJobs()).toBe(1);
  });
});
