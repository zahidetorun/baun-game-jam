import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { authorize, can, type Actor } from "@/server/auth/permissions";
import { hitRateLimit } from "@/server/auth/rate-limit";
import { db, type Tx } from "@/server/db";
import {
  albums,
  files,
  mediaComments,
  mediaLikes,
  mediaPosts,
  mediaReports,
  mediaTags,
  roleAssignments,
  teams,
  users,
} from "@/server/db/schema";
import { AppError } from "@/server/errors";
import { audit } from "./audit";
import { attachFile, deleteRecord } from "./files";
import { membersWith, notify } from "./notifications";
import { loadEventSettings } from "./settings";
import { writableEvent } from "./trainings";

export type MediaCard = {
  id: string;
  event_id: string;
  event: string;
  event_slug: string;
  file_id: string;
  kind: "image" | "video";
  caption: string;
  author: string;
  author_id: string;
  album: string | null;
  visibility: "public" | "event";
  status: "pending" | "visible" | "hidden";
  at: string;
  likes: number;
  comments: number;
  liked: boolean;
  reports: number;
  tags: { id: string; name: string; mine: boolean }[];
};
/** Dosyanın görünürlüğü paylaşımla aynı tutulur: gizlenen görselin adresi de kapanır. */
const scopeFor = (status: string, visibility: string) =>
  (status !== "visible" ? "owner" : visibility === "public" ? "public" : "event") as "owner" | "public" | "event";

export async function createPost(actor: Actor | null, eventId: string, input: unknown) {
  authorize(actor, "event.member", eventId);
  await hitRateLimit(`media:${actor.id}`, 40, 3600);
  const data = z
    .object({
      fileId: z.uuid("Fotoğraf veya video yükleyin."),
      kind: z.enum(["image", "video"]),
      caption: z.string().trim().max(1000, "En fazla 1000 karakter.").default(""),
      visibility: z.enum(["public", "event"]),
      albumId: z
        .literal("")
        .transform(() => null)
        .or(z.uuid()),
      tags: z.array(z.string().regex(/^(user|team):[0-9a-f-]{36}$/)).max(20),
    })
    .parse(input);
  return db().transaction(async (tx) => {
    await writableEvent(tx, eventId);
    const { media } = await loadEventSettings(tx, eventId);
    if (data.visibility === "public" && !media.allowPublic)
      throw new AppError("INVALID", "Bu etkinlikte herkese açık paylaşım kapalı.", {
        visibility: "Yalnızca etkinliğe paylaşabilirsiniz.",
      });
    if (data.albumId && !(await tx.$count(albums, and(eq(albums.id, data.albumId), eq(albums.eventId, eventId)))))
      throw new AppError("INVALID", "Albüm bulunamadı.");
    const status =
      media.premoderation && !can(actor, "media.moderate", eventId) ? ("pending" as const) : ("visible" as const);
    await attachFile(tx, actor, data.fileId, data.kind, { scope: "event", eventId });
    await tx
      .update(files)
      .set({ scope: scopeFor(status, data.visibility) })
      .where(eq(files.id, data.fileId));
    const [post] = await tx
      .insert(mediaPosts)
      .values({
        eventId,
        authorId: actor.id,
        fileId: data.fileId,
        caption: data.caption,
        visibility: data.visibility,
        albumId: data.albumId,
        status,
      })
      .returning();
    for (const tag of new Set(data.tags)) {
      const [type, id] = tag.split(":") as ["user" | "team", string];
      const ok =
        type === "user"
          ? await tx.$count(roleAssignments, and(eq(roleAssignments.eventId, eventId), eq(roleAssignments.userId, id)))
          : await tx.$count(teams, and(eq(teams.id, id), eq(teams.eventId, eventId)));
      if (!ok) throw new AppError("INVALID", "Yalnızca bu etkinlikteki kişi ve takımlar etiketlenebilir.");
      await tx.insert(mediaTags).values({ postId: post!.id, [type === "user" ? "userId" : "teamId"]: id });
      if (type === "user" && id !== actor.id && status === "visible")
        await notify(tx, [id], {
          eventId,
          href: `/panel/etkinlikler/${eventId}/medya`,
          title: `${actor.name} sizi etiketledi`,
          body: "Etiketi istediğiniz zaman kaldırabilirsiniz.",
        });
    }
    if (status === "pending")
      await notify(tx, await membersWith(tx, eventId, ["organizer"]), {
        eventId,
        href: `/panel/etkinlikler/${eventId}/medya?durum=bekleyen`,
        title: "Onay bekleyen paylaşım",
        body: data.caption.slice(0, 120),
      });
    return post!.id;
  });
}
/** Paylaşımı bulur ve görme yetkisini denetler. Gizli paylaşımı yalnızca sahibi ve moderatör görür. */
async function visiblePost(actor: Actor | null, id: string) {
  const [post] = z.uuid().safeParse(id).success
    ? await db().select().from(mediaPosts).where(eq(mediaPosts.id, id))
    : [];
  if (
    !actor ||
    !post ||
    !can(actor, "event.member", post.eventId) ||
    (post.status !== "visible" && post.authorId !== actor.id && !can(actor, "media.moderate", post.eventId))
  )
    throw new AppError("NOT_FOUND", "Paylaşım bulunamadı.");
  return { post, me: actor };
}
const inEvent = async <T>(eventId: string, work: (tx: Tx) => Promise<T>) =>
  db().transaction(async (tx) => {
    await writableEvent(tx, eventId);
    return work(tx);
  });

export async function toggleLike(actor: Actor | null, id: string) {
  const { post, me } = await visiblePost(actor, id);
  await inEvent(post.eventId, async (tx) => {
    const removed = await tx
      .delete(mediaLikes)
      .where(and(eq(mediaLikes.postId, id), eq(mediaLikes.userId, me.id)))
      .returning();
    if (!removed.length) await tx.insert(mediaLikes).values({ postId: id, userId: me.id }).onConflictDoNothing();
  });
}
export async function addComment(actor: Actor | null, id: string, input: unknown) {
  const { post, me } = await visiblePost(actor, id);
  await hitRateLimit(`comment:${me.id}`, 30, 600);
  const { body } = z
    .object({ body: z.string().trim().min(1, "Yorumunuzu yazın.").max(500, "En fazla 500 karakter.") })
    .parse(input);
  await inEvent(post.eventId, async (tx) => {
    await tx.insert(mediaComments).values({ postId: id, userId: me.id, body });
    if (post.authorId !== me.id)
      await notify(tx, [post.authorId], {
        eventId: post.eventId,
        href: `/panel/etkinlikler/${post.eventId}/medya/${id}`,
        title: `${me.name} paylaşımınıza yorum yaptı`,
        body: body.slice(0, 120),
      });
  });
}
export async function reportMedia(actor: Actor | null, id: string, input: unknown) {
  const { post, me } = await visiblePost(actor, id);
  const { reason, commentId } = z
    .object({
      reason: z.string().trim().min(5, "Nedenini kısaca yazın.").max(500),
      commentId: z
        .literal("")
        .transform(() => null)
        .or(z.uuid()),
    })
    .parse(input);
  await inEvent(post.eventId, async (tx) => {
    if (
      commentId &&
      !(await tx.$count(mediaComments, and(eq(mediaComments.id, commentId), eq(mediaComments.postId, id))))
    )
      throw new AppError("NOT_FOUND", "Yorum bulunamadı.");
    const added = await tx
      .insert(mediaReports)
      .values({ postId: id, commentId, userId: me.id, reason })
      .onConflictDoNothing()
      .returning();
    if (!added.length) throw new AppError("CONFLICT", "Bunu zaten bildirdiniz.");
    await notify(tx, await membersWith(tx, post.eventId, ["organizer"]), {
      eventId: post.eventId,
      href: `/panel/etkinlikler/${post.eventId}/medya/${id}`,
      title: "Uygunsuz içerik bildirimi",
      body: reason,
    });
  });
}
export async function moderate(actor: Actor | null, id: string, input: unknown) {
  const { post, me } = await visiblePost(actor, id);
  authorize(me, "media.moderate", post.eventId);
  const { action, commentId } = z
    .object({ action: z.enum(["show", "hide", "dismiss", "hideComment"]), commentId: z.uuid().optional() })
    .parse(input);
  await inEvent(post.eventId, async (tx) => {
    if (action === "hideComment" && commentId)
      await tx
        .update(mediaComments)
        .set({ hidden: true })
        .where(and(eq(mediaComments.id, commentId), eq(mediaComments.postId, id)));
    if (action === "show" || action === "hide") {
      const status = action === "show" ? "visible" : "hidden";
      await tx.update(mediaPosts).set({ status }).where(eq(mediaPosts.id, id));
      await tx
        .update(files)
        .set({ scope: scopeFor(status, post.visibility) })
        .where(eq(files.id, post.fileId));
    }
    await tx.update(mediaReports).set({ resolvedAt: new Date() }).where(eq(mediaReports.postId, id));
    await audit(tx, {
      actorId: me.id,
      action: `media.${action}`,
      entityType: "media",
      entityId: id,
      eventId: post.eventId,
    });
  });
}
export async function deletePost(actor: Actor | null, id: string) {
  const { post, me } = await visiblePost(actor, id);
  if (post.authorId !== me.id) authorize(me, "media.moderate", post.eventId);
  const cleanup = await inEvent(post.eventId, async (tx) => {
    await audit(tx, {
      actorId: me.id,
      action: "media.deleted",
      entityType: "media",
      entityId: id,
      eventId: post.eventId,
    });
    return deleteRecord(tx, post.fileId);
  });
  await cleanup();
}
/** Kişi, kendi etiketini paylaşımı yapana sormadan kaldırır. */
export async function removeMyTag(actor: Actor | null, id: string) {
  const { post, me } = await visiblePost(actor, id);
  await inEvent(post.eventId, (tx) =>
    tx.delete(mediaTags).where(and(eq(mediaTags.postId, id), eq(mediaTags.userId, me.id))),
  );
}
export async function createAlbum(actor: Actor | null, eventId: string, input: unknown) {
  authorize(actor, "media.moderate", eventId);
  const { title } = z.object({ title: z.string().trim().min(2, "Albümün adını yazın.").max(80) }).parse(input);
  await inEvent(eventId, async (tx) => {
    if (!(await tx.insert(albums).values({ eventId, title }).onConflictDoNothing().returning()).length)
      throw new AppError("CONFLICT", "Bu adla bir albüm var.", { title: "Bu adla bir albüm var." });
  });
}
export const listAlbums = (eventId: string) =>
  db().select().from(albums).where(eq(albums.eventId, eventId)).orderBy(asc(albums.createdAt));

type Filter = {
  eventId?: string;
  slug?: string;
  album?: string;
  date?: string;
  pending?: boolean;
  postId?: string;
  page?: number;
  limit?: number;
};
/** actor boşsa yalnızca herkese açık ve görünür paylaşımlar gelir; koşul sorgunun içindedir. */
async function query(actor: Actor | null, f: Filter) {
  const limit = f.limit ?? 24,
    member = !!actor && !!f.eventId && can(actor, "event.member", f.eventId),
    mod = member && can(actor, "media.moderate", f.eventId!);
  const me = actor?.id ?? "00000000-0000-0000-0000-000000000000";
  const access = mod
    ? sql`true`
    : member
      ? sql`(p.status = 'visible' or p.author_id = ${me})`
      : sql`p.status = 'visible' and p.visibility = 'public' and e.status <> 'draft'`;
  const { rows } = await db().execute<MediaCard & { total: number }>(sql`
    select
      p.id,
      p.event_id,
      e.name as event,
      e.slug as event_slug,
      p.file_id,
      f.kind,
      p.caption,
      u.name as author,
      p.author_id,
      a.title as album,
      p.visibility,
      p.status,
      to_char(p.created_at at time zone 'Europe/Istanbul', 'DD.MM.YYYY HH24:MI') as at,
      (
        select
          count(*)::int
        from
          media_likes l
        where
          l.post_id = p.id
      ) as likes,
      (
        select
          count(*)::int
        from
          media_comments c
        where
          c.post_id = p.id
          and not c.hidden
      ) as comments,
      exists (
        select
          1
        from
          media_likes l
        where
          l.post_id = p.id
          and l.user_id = ${me}
      ) as liked,
      ${
        mod
          ? sql`
        (
          select
            count(*)::int
          from
            media_reports r
          where
            r.post_id = p.id
            and r.resolved_at is null
        )
      `
          : sql`0`
      } as reports,
      coalesce(
        (
          select
            json_agg(
              json_build_object(
                'id',
                t.id,
                'name',
                coalesce(tu.name, tt.name),
                'mine',
                coalesce(t.user_id = ${me}, false)
              )
            )
          from
            media_tags t
            left join users tu on tu.id = t.user_id
            left join teams tt on tt.id = t.team_id
          where
            t.post_id = p.id
        ),
        '[]'
      ) as tags,
      count(*) over ()::int as total
    from
      media_posts p
      join events e on e.id = p.event_id
      join files f on f.id = p.file_id
      join users u on u.id = p.author_id
      left join albums a on a.id = p.album_id
    where
      ${access}
      ${f.eventId ? sql`and p.event_id = ${f.eventId}` : sql``}
      ${f.slug ? sql`and e.slug = ${f.slug}` : sql``}
      ${f.postId ? sql`and p.id = ${f.postId}` : sql``}
      ${f.album && z.uuid().safeParse(f.album).success ? sql`and p.album_id = ${f.album}` : sql``}
      ${f.date && /^\d{4}-\d{2}-\d{2}$/.test(f.date) && !Number.isNaN(Date.parse(f.date)) ? sql`and (p.created_at at time zone 'Europe/Istanbul')::date = ${f.date}::date` : sql``}
      ${
        f.pending
          ? sql`
        and (
          p.status = 'pending'
          or exists (
            select
              1
            from
              media_reports r
            where
              r.post_id = p.id
              and r.resolved_at is null
          )
        )
      `
          : sql``
      }
    order by
      p.created_at desc,
      p.id
    limit
      ${limit}
    offset
      ${((f.page ?? 1) - 1) * limit}
  `);
  return { rows, total: rows[0]?.total ?? 0, pageSize: limit };
}
export const publicMedia = (f: Omit<Filter, "pending">) => query(null, f);
export async function eventMedia(actor: Actor | null, eventId: string, f: Omit<Filter, "eventId" | "slug"> = {}) {
  authorize(actor, "event.member", eventId);
  return query(actor, { ...f, eventId });
}
export async function getPost(actor: Actor | null, id: string) {
  const { post, me } = await visiblePost(actor, id),
    mod = can(me, "media.moderate", post.eventId);
  const { rows } = await query(me, { eventId: post.eventId, postId: id });
  const comments = await db()
    .select({
      id: mediaComments.id,
      body: mediaComments.body,
      hidden: mediaComments.hidden,
      author: users.name,
      createdAt: mediaComments.createdAt,
    })
    .from(mediaComments)
    .innerJoin(users, eq(users.id, mediaComments.userId))
    .where(and(eq(mediaComments.postId, id), mod ? undefined : eq(mediaComments.hidden, false)))
    .orderBy(asc(mediaComments.createdAt))
    .limit(300);
  const reports = mod
    ? await db()
        .select({ id: mediaReports.id, reason: mediaReports.reason, commentId: mediaReports.commentId })
        .from(mediaReports)
        .where(and(eq(mediaReports.postId, id), sql`${mediaReports.resolvedAt} is null`))
    : [];
  return { post: rows[0]!, comments, reports, mod, own: post.authorId === me.id };
}
export async function taggables(actor: Actor | null, eventId: string) {
  authorize(actor, "event.member", eventId);
  const [people, list] = await Promise.all([
    db()
      .selectDistinct({ id: users.id, name: users.name })
      .from(roleAssignments)
      .innerJoin(users, eq(users.id, roleAssignments.userId))
      .where(and(eq(roleAssignments.eventId, eventId), sql`${roleAssignments.role} <> 'applicant'`))
      .orderBy(asc(users.name)),
    db()
      .select({ id: teams.id, name: teams.name })
      .from(teams)
      .where(eq(teams.eventId, eventId))
      .orderBy(asc(teams.name)),
  ]);
  return { people, teams: list };
}
