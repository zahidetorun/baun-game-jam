import { stat } from "node:fs/promises";
import path from "node:path";
import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { authorize, can, type Actor } from "@/server/auth/permissions";
import { db, isUniqueViolation, type Executor, type Tx } from "@/server/db";
import { events, files, games, gameShots, gameVersions, teamMembers, teams, users } from "@/server/db/schema";
import { env } from "@/server/env";
import { AppError } from "@/server/errors";
import { audit } from "./audit";
import { borrowObject, clearPlayCache, playRoot } from "@/server/storage";
import { attachFile, deleteRecord } from "./files";
import { deadlineFor } from "./jam";
import { requireMember, teamAccess } from "./membership";
import { notify } from "./notifications";
import { writableEvent } from "./trainings";
import { unpackGame, UnpackError } from "./unpack";

const https = (message: string) =>
  z
    .literal("")
    .transform(() => null)
    .or(
      z
        .string()
        .trim()
        .max(500)
        .regex(/^https:\/\/[^\s"'<>]+\.[^\s"'<>]+$/, message),
    );
const optionalFile = z
  .literal("")
  .transform(() => undefined)
  .or(z.uuid())
  .optional();
export const youtubeId = (url: string | null) =>
  url?.match(/^https:\/\/(?:www\.)?(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([\w-]{11})/)?.[1] ??
  null;
const slugify = (s: string) =>
  s
    .toLocaleLowerCase("tr")
    .replace(/[ığüşöç]/g, (c) => ({ ı: "i", ğ: "g", ü: "u", ş: "s", ö: "o", ç: "c" })[c]!)
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 50) || "oyun";

/** Takım satırını kilitler ve teslim penceresini denetler. Bütün oyun değişiklikleri buradan geçer. */
async function inWindow<T>(
  actor: Actor | null,
  teamId: string,
  work: (tx: Tx, me: Actor, eventId: string) => Promise<T>,
) {
  const access = await requireMember(actor, teamId);
  return db().transaction(async (tx) => {
    const event = await writableEvent(tx, access.team.eventId);
    await tx.select({ id: teams.id }).from(teams).where(eq(teams.id, teamId)).for("update");
    const now = new Date(),
      deadline = await deadlineFor(tx, event.id, teamId);
    if (event.status !== "published" || !event.jamStart || now < event.jamStart)
      throw new AppError("CONFLICT", "Yarışma henüz başlamadı.");
    if (!deadline || now >= deadline)
      throw new AppError("CONFLICT", "Teslim süresi doldu. Oyun bilgileri ve sürümler artık değişmez.");
    return work(tx, access.actor, event.id);
  });
}

const gameSchema = z.object({
  title: z.string().trim().min(2, "Oyunun adını yazın.").max(80),
  description: z.string().trim().min(20, "En az 20 karakterle anlatın.").max(5000),
  genre: z.string().trim().min(2, "Türü yazın.").max(60),
  engine: z.string().trim().min(2, "Oyun motorunu yazın.").max(60),
  technologies: z.string().trim().max(200).default(""),
  instructions: z.string().trim().min(5, "Nasıl oynandığını yazın.").max(3000),
  repoUrl: https("Adres https:// ile başlamalı."),
  videoUrl: z
    .literal("")
    .transform(() => null)
    .or(
      z
        .string()
        .trim()
        .refine((v) => !!youtubeId(v), "YouTube bağlantısı yazın veya video yükleyin."),
    ),
  coverId: optionalFile,
  videoId: optionalFile,
  shots: z.array(z.uuid()).max(8, "En fazla 8 ekran görüntüsü.").default([]),
});
export const saveGame = (actor: Actor | null, teamId: string, input: unknown) => {
  const { coverId, videoId, shots, ...data } = gameSchema.parse(input);
  return inWindow(actor, teamId, async (tx, me, eventId) => {
    const place = { scope: "team" as const, eventId, teamId };
    const [current] = await tx.select().from(games).where(eq(games.teamId, teamId));
    if (!current && !coverId)
      throw new AppError("INVALID", "İşaretli alanları düzeltin.", { coverId: "Kapak görseli ekleyin." });
    if (coverId) await attachFile(tx, me, coverId, "image", place);
    if (videoId) await attachFile(tx, me, videoId, "video", place);
    const set = { ...data, ...(coverId && { coverId }), ...(videoId && { videoId }) };
    let id = current?.id;
    if (current)
      await tx
        .update(games)
        .set({ ...set, updatedAt: new Date() })
        .where(eq(games.id, current.id));
    else {
      const base = slugify(data.title),
        taken = await tx.$count(games, sql`${games.slug} = ${base} or ${games.slug} like ${base + "-%"}`);
      const [row] = await tx
        .insert(games)
        .values({ ...set, teamId, eventId, slug: taken ? `${base}-${teamId.slice(0, 6)}` : base })
        .returning();
      id = row!.id;
    }
    if (shots.length) {
      if ((await tx.$count(gameShots, eq(gameShots.gameId, id!))) + shots.length > 8)
        throw new AppError("INVALID", "En fazla 8 ekran görüntüsü eklenebilir.");
      for (const fileId of shots) {
        await attachFile(tx, me, fileId, "image", place);
        await tx.insert(gameShots).values({ gameId: id!, fileId });
      }
    }
    return id!;
  });
};
export async function removeShot(actor: Actor | null, teamId: string, fileId: string) {
  const cleanup = await inWindow(actor, teamId, async (tx) => {
    const [row] = await tx
      .delete(gameShots)
      .where(
        and(eq(gameShots.fileId, fileId), sql`${gameShots.gameId} in (select id from games where team_id = ${teamId})`),
      )
      .returning();
    if (!row) throw new AppError("NOT_FOUND", "Görsel bulunamadı.");
    return deleteRecord(tx, fileId);
  });
  await cleanup();
}

export const submitVersion = (actor: Actor | null, teamId: string, input: unknown) => {
  const data = z
    .object({
      fileId: optionalFile,
      downloadUrl: https("İndirme bağlantısı https:// ile başlamalı."),
      notes: z.string().trim().max(1000).default(""),
      playable: z.boolean(),
    })
    .refine((v) => v.fileId || v.downloadUrl, {
      path: ["fileId"],
      message: "Dosya yükleyin veya indirme bağlantısı yazın.",
    })
    .refine((v) => !v.playable || v.fileId, { path: ["fileId"], message: "Tarayıcıda oynatmak için ZIP yükleyin." })
    .parse(input);
  return inWindow(actor, teamId, async (tx, me, eventId) => {
    const [game] = await tx.select().from(games).where(eq(games.teamId, teamId));
    if (!game) throw new AppError("CONFLICT", "Önce oyun bilgilerini kaydedin.");
    if (game.finalVersionId)
      throw new AppError("CONFLICT", "Sürüm kesinleştirildi. Yeni sürüm için önce kesinleştirmeyi geri alın.");
    if (data.fileId) await attachFile(tx, me, data.fileId, "game", { scope: "team", eventId, teamId });
    const [last] = await tx
      .select({ n: sql<number>`coalesce(max(${gameVersions.number}), 0)::int` })
      .from(gameVersions)
      .where(eq(gameVersions.gameId, game.id));
    const [version] = await tx
      .insert(gameVersions)
      .values({
        gameId: game.id,
        number: last!.n + 1,
        notes: data.notes,
        fileId: data.fileId,
        downloadUrl: data.downloadUrl,
        play: data.playable ? "pending" : "none",
        authorId: me.id,
      })
      .returning();
    await audit(tx, {
      actorId: me.id,
      action: "game.version_submitted",
      entityType: "game",
      entityId: game.id,
      eventId,
      data: { number: version!.number },
    });
    return version!;
  });
};
/** Jüriye gidecek sürümü seçer; versionId boşsa kesinleştirmeyi geri alır. Yalnızca son tarihe kadar. */
export const finalizeVersion = (actor: Actor | null, teamId: string, versionId: string | null) =>
  inWindow(actor, teamId, async (tx, me, eventId) => {
    const [game] = await tx.select().from(games).where(eq(games.teamId, teamId));
    if (
      !game ||
      (versionId &&
        !(await tx.$count(gameVersions, and(eq(gameVersions.id, versionId), eq(gameVersions.gameId, game.id)))))
    )
      throw new AppError("NOT_FOUND", "Sürüm bulunamadı.");
    await tx.update(games).set({ finalVersionId: versionId }).where(eq(games.id, game.id));
    await audit(tx, {
      actorId: me.id,
      action: versionId ? "game.finalized" : "game.unfinalized",
      entityType: "game",
      entityId: game.id,
      eventId,
      data: { versionId },
    });
  });

/** Süresi dolan ve sürüm seçmeyen takımların son sürümünü kesinleştirir. İşçi sürecinden çağrılır. */
export async function closeSubmissions() {
  const { rows } = await db().execute<{ id: string; event_id: string; version_id: string; team_id: string }>(sql`
    update games g
    set
      final_version_id = v.id
    from
      (
        select distinct
          on (game_id) id,
          game_id
        from
          game_versions
        order by
          game_id,
          number desc
      ) v,
      events e
    where
      v.game_id = g.id
      and e.id = g.event_id
      and e.status = 'published'
      and g.final_version_id is null
      and e.jam_end + make_interval(
        mins => coalesce(
          (
            select
              sum(x.minutes)::int
            from
              jam_extensions x
            where
              x.team_id = g.team_id
          ),
          0
        )
      ) <= now()
    returning
      g.id,
      g.event_id,
      v.id as version_id,
      g.team_id
  `);
  for (const r of rows)
    await audit(db(), {
      actorId: null,
      action: "game.finalized",
      entityType: "game",
      entityId: r.id,
      eventId: r.event_id,
      data: { versionId: r.version_id, automatic: true },
    });
  return rows.length;
}
/** Arşivi oyun klasörüne açar. Geçici alan dolduysa önbellekteki öbür oyunları silip bir kez daha dener. */
async function unpackVersion(versionId: string, storageKey: string) {
  const { file, release } = await borrowObject(storageKey),
    target = path.join(playRoot(), versionId);
  try {
    return await unpackGame(file, target);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOSPC") throw error;
    await clearPlayCache(versionId);
    return await unpackGame(file, target);
  } finally {
    await release();
  }
}
const opening = new Map<string, Promise<unknown>>();
/** Vercel'de açılmış klasör kalıcı değildir; oyun istenince arşivden yeniden açılır. Oynanamayan sürümde false döner. */
export async function ensureUnpacked(versionId: string) {
  if (await stat(path.join(playRoot(), versionId)).catch(() => null)) return true;
  const [row] = await db()
    .select({ key: files.storageKey })
    .from(gameVersions)
    .innerJoin(files, eq(files.id, gameVersions.fileId))
    .where(and(eq(gameVersions.id, versionId), eq(gameVersions.play, "ready")));
  if (!row) return false;
  // Oyunun dosyaları aynı anda istenir; arşiv bir kez açılır.
  if (!opening.has(versionId))
    opening.set(
      versionId,
      unpackVersion(versionId, row.key).finally(() => opening.delete(versionId)),
    );
  await opening.get(versionId);
  return true;
}
/** Bekleyen HTML5 arşivlerini açar. Uzun sürebildiği için istek içinde değil işçi sürecinde çalışır. */
export async function unpackPending(limit = 3) {
  const rows = await db()
    .select({ id: gameVersions.id, key: files.storageKey })
    .from(gameVersions)
    .innerJoin(files, eq(files.id, gameVersions.fileId))
    .where(eq(gameVersions.play, "pending"))
    .orderBy(asc(gameVersions.createdAt))
    .limit(limit);
  for (const row of rows) {
    try {
      const index = await unpackVersion(row.id, row.key);
      await db().update(gameVersions).set({ play: "ready", playInfo: index }).where(eq(gameVersions.id, row.id));
    } catch (error) {
      await db()
        .update(gameVersions)
        .set({ play: "failed", playInfo: error instanceof UnpackError ? error.message : "Arşiv açılamadı." })
        .where(eq(gameVersions.id, row.id));
      if (!(error instanceof UnpackError))
        console.error("Oyun açılamadı:", error instanceof Error ? error.message : "hata");
    }
  }
  return rows.length;
}
/** Oyun ayrı bir kökenden sunulur. */
export const playUrl = (v: { id: string; play: string; playInfo: string | null } | undefined) =>
  v?.play === "ready"
    ? `${new URL(env().GAME_ORIGIN).origin}/${v.id}/${(v.playInfo ?? "index.html").split("/").map(encodeURIComponent).join("/")}`
    : null;

async function details(tx: Executor, game: typeof games.$inferSelect) {
  const [versions, shots, members, [team]] = await Promise.all([
    tx
      .select({
        id: gameVersions.id,
        number: gameVersions.number,
        notes: gameVersions.notes,
        fileId: gameVersions.fileId,
        size: files.size,
        downloadUrl: gameVersions.downloadUrl,
        play: gameVersions.play,
        playInfo: gameVersions.playInfo,
        createdAt: gameVersions.createdAt,
        author: users.name,
      })
      .from(gameVersions)
      .innerJoin(users, eq(users.id, gameVersions.authorId))
      .leftJoin(files, eq(files.id, gameVersions.fileId))
      .where(eq(gameVersions.gameId, game.id))
      .orderBy(desc(gameVersions.number)),
    tx
      .select({ fileId: gameShots.fileId })
      .from(gameShots)
      .where(eq(gameShots.gameId, game.id))
      .orderBy(asc(gameShots.createdAt)),
    tx
      .select({ name: users.name, category: teamMembers.category, duty: teamMembers.duty })
      .from(teamMembers)
      .innerJoin(users, eq(users.id, teamMembers.userId))
      .where(and(eq(teamMembers.teamId, game.teamId), isNull(teamMembers.leftAt)))
      .orderBy(desc(teamMembers.category), asc(users.name)),
    tx.select().from(teams).where(eq(teams.id, game.teamId)),
  ]);
  return {
    game,
    team: team!,
    versions,
    shots: shots.map((s) => s.fileId),
    members,
    final: versions.find((v) => v.id === game.finalVersionId),
  };
}
export type GameDetails = Awaited<ReturnType<typeof details>>;

export async function teamGame(actor: Actor | null, teamId: string) {
  const { team, member } = await teamAccess(actor, teamId);
  const [[game], [event], deadline] = await Promise.all([
    db().select().from(games).where(eq(games.teamId, teamId)),
    db().select().from(events).where(eq(events.id, team.eventId)),
    deadlineFor(db(), team.eventId, teamId),
  ]);
  const now = new Date();
  return {
    team,
    member,
    deadline,
    started: !!event!.jamStart && event!.jamStart <= now,
    open: event!.status === "published" && !!event!.jamStart && event!.jamStart <= now && !!deadline && deadline > now,
    details: game ? await details(db(), game) : null,
  };
}
/** Jüri ve organizatör, yayımlanmadan önce yalnızca kesinleşen sürümü inceler. */
export async function reviewableGame(actor: Actor | null, gameId: string) {
  const [game] = z.uuid().safeParse(gameId).success ? await db().select().from(games).where(eq(games.id, gameId)) : [];
  if (!game || !can(actor, "jam.monitor", game.eventId)) throw new AppError("NOT_FOUND", "Oyun bulunamadı.");
  return details(db(), game);
}
export async function publicGame(slug: string) {
  const [game] = await db()
    .select()
    .from(games)
    .where(and(eq(games.slug, slug), isNotNull(games.publishedAt)));
  if (!game) return null;
  const [event] = await db().select().from(events).where(eq(events.id, game.eventId));
  return event && event.status !== "draft" ? { ...(await details(db(), game)), event } : null;
}
export async function eventGames(tx: Executor, eventId: string, onlyPublished: boolean) {
  return tx
    .select({
      id: games.id,
      slug: games.slug,
      title: games.title,
      genre: games.genre,
      engine: games.engine,
      coverId: games.coverId,
      team: teams.name,
      teamId: teams.id,
      publishedAt: games.publishedAt,
      finalVersionId: games.finalVersionId,
    })
    .from(games)
    .innerJoin(teams, eq(teams.id, games.teamId))
    .where(and(eq(games.eventId, eventId), onlyPublished ? isNotNull(games.publishedAt) : undefined))
    .orderBy(asc(games.title));
}
export async function listGames(actor: Actor | null, eventId: string) {
  authorize(actor, "jam.monitor", eventId);
  return eventGames(db(), eventId, false);
}

/** Yayınla birlikte oyunun dosyaları herkese açılır; yayından kalkınca yeniden takıma kapanır. */
export async function publishGame(actor: Actor | null, gameId: string, publish: boolean) {
  const { game } = await reviewableGame(actor, gameId);
  authorize(actor, "game.moderate", game.eventId);
  await db()
    .transaction(async (tx) => {
      await writableEvent(tx, game.eventId);
      const [row] = await tx.select().from(games).where(eq(games.id, gameId)).for("update");
      const deadline = await deadlineFor(tx, game.eventId, game.teamId);
      if (publish && (!row!.finalVersionId || !deadline || deadline > new Date()))
        throw new AppError("CONFLICT", "Oyun, teslim süresi bitip sürümü kesinleşince yayımlanabilir.");
      await tx
        .update(games)
        .set({ publishedAt: publish ? new Date() : null })
        .where(eq(games.id, gameId));
      const [final] = row!.finalVersionId
        ? await tx
            .select({ fileId: gameVersions.fileId })
            .from(gameVersions)
            .where(eq(gameVersions.id, row!.finalVersionId))
        : [];
      const shots = await tx.select({ id: gameShots.fileId }).from(gameShots).where(eq(gameShots.gameId, gameId));
      const ids = [row!.coverId, row!.videoId, final?.fileId, ...shots.map((s) => s.id)].filter(
        (x): x is string => !!x,
      );
      if (ids.length)
        await tx
          .update(files)
          .set({ scope: publish ? "public" : "team" })
          .where(inArray(files.id, ids));
      const members = (
        await tx
          .select({ id: teamMembers.userId })
          .from(teamMembers)
          .where(and(eq(teamMembers.teamId, game.teamId), isNull(teamMembers.leftAt)))
      ).map((m) => m.id);
      if (publish)
        await notify(tx, members, {
          eventId: game.eventId,
          href: `/oyun/${game.slug}`,
          title: `${game.title} yayında`,
          body: "Oyununuzun sayfası herkese açıldı.",
        });
      await audit(tx, {
        actorId: actor!.id,
        action: publish ? "game.published" : "game.unpublished",
        entityType: "game",
        entityId: gameId,
        eventId: game.eventId,
      });
    })
    .catch((e) => {
      if (isUniqueViolation(e)) throw new AppError("CONFLICT", "Oyun yayımlanamadı.");
      throw e;
    });
}
