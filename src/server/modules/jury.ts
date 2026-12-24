import { createHmac } from "node:crypto";
import { and, asc, count, eq, gt, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { rankGames } from "@/lib/scoring";
import { authorize, can, type Actor } from "@/server/auth/permissions";
import { hashToken, newToken } from "@/server/auth/crypto";
import { hitRateLimit } from "@/server/auth/rate-limit";
import { db, type Executor } from "@/server/db";
import {
  awards,
  awardWinners,
  eventResults,
  events,
  gameResults,
  games,
  juryCriteria,
  juryReviews,
  juryScores,
  teamMembers,
  teams,
  users,
  voteLinks,
  votes,
} from "@/server/db/schema";
import { appSecret, env } from "@/server/env";
import { AppError } from "@/server/errors";
import { audit } from "./audit";
import { emailField } from "./auth";
import { lockActiveEvent } from "./invitations";
import { deadlineFor } from "./jam";
import { membersWith, notify } from "./notifications";
import { loadEventSettings } from "./settings";
import { sendTemplate } from "./templates";
import { writableEvent } from "./trainings";

const criteriaSchema = z
  .array(
    z
      .object({
        name: z.string().trim().min(2, "Kriter adını yazın.").max(80),
        minScore: z.coerce.number("Sayı yazın.").int().min(0, "En az 0.").max(99),
        maxScore: z.coerce.number("Sayı yazın.").int().min(1, "En az 1.").max(100, "En fazla 100."),
        weight: z.coerce.number("Sayı yazın.").int().min(1, "En az 1.").max(100, "En fazla 100."),
      })
      .refine((c) => c.minScore < c.maxScore, { path: ["maxScore"], message: "Üst sınır alt sınırdan büyük olmalı." }),
  )
  .min(1, "En az bir kriter tanımlayın.")
  .max(10)
  .refine((l) => l.reduce((s, c) => s + c.weight, 0) === 100, "Kriter ağırlıklarının toplamı 100 olmalı.");

export const listCriteria = (tx: Executor, eventId: string) =>
  tx.select().from(juryCriteria).where(eq(juryCriteria.eventId, eventId)).orderBy(asc(juryCriteria.position));
export async function saveCriteria(actor: Actor | null, eventId: string, input: unknown) {
  authorize(actor, "jury.manage", eventId);
  const { criteria } = z.object({ criteria: criteriaSchema }).parse(input);
  await db().transaction(async (tx) => {
    await writableEvent(tx, eventId, "update");
    if (await tx.$count(juryReviews, sql`${juryReviews.gameId} in (select id from games where event_id = ${eventId})`))
      throw new AppError("CONFLICT", "Değerlendirme başladığı için kriterler değiştirilemez.");
    await tx.delete(juryCriteria).where(eq(juryCriteria.eventId, eventId));
    await tx.insert(juryCriteria).values(criteria.map((c, position) => ({ ...c, eventId, position })));
    await audit(tx, {
      actorId: actor.id,
      action: "jury.criteria_changed",
      entityType: "event",
      entityId: eventId,
      eventId,
      data: { criteria },
    });
  });
}

async function juryGame(actor: Actor | null, gameId: string) {
  const [game] = z.uuid().safeParse(gameId).success ? await db().select().from(games).where(eq(games.id, gameId)) : [];
  if (
    !game ||
    !actor?.roles.some((r) => r.role === "jury" && r.eventId === game.eventId) ||
    !can(actor, "jury.review", game.eventId)
  )
    throw new AppError("NOT_FOUND", "Oyun bulunamadı.");
  return game;
}
/** Jüri yalnızca kendi değerlendirmesini okur ve yazar; kimlik oturumdan gelir, istekten değil. */
export async function myReview(actor: Actor | null, gameId: string) {
  const game = await juryGame(actor, gameId);
  const [review] = await db()
    .select()
    .from(juryReviews)
    .where(and(eq(juryReviews.gameId, gameId), eq(juryReviews.juryId, actor!.id)));
  const scores = review ? await db().select().from(juryScores).where(eq(juryScores.reviewId, review.id)) : [];
  return {
    criteria: await listCriteria(db(), game.eventId),
    review: review ?? null,
    scores: Object.fromEntries(scores.map((s) => [s.criterionId, s.score])),
  };
}
export async function saveReview(actor: Actor | null, gameId: string, input: unknown) {
  const game = await juryGame(actor, gameId),
    criteria = await listCriteria(db(), game.eventId);
  if (!criteria.length) throw new AppError("CONFLICT", "Organizatör henüz jüri kriterlerini tanımlamadı.");
  const submit = z.object({ submit: z.boolean() }).parse(input).submit;
  const { scores, feedback } = z
    .object({
      scores: z.object(
        Object.fromEntries(
          criteria.map((c) => {
            const value = z
              .string()
              .trim()
              .regex(/^\d+$/, "Tam sayı yazın.")
              .transform(Number)
              .refine((n) => n >= c.minScore && n <= c.maxScore, `${c.minScore} ile ${c.maxScore} arasında yazın.`);
            return [
              c.id,
              submit
                ? value
                : z
                    .literal("")
                    .transform(() => null)
                    .or(value),
            ];
          }),
        ),
      ),
      feedback: submit
        ? z.string().trim().min(10, "Takıma en az bir cümle geri bildirim yazın.").max(3000)
        : z.string().trim().max(3000).default(""),
    })
    .parse(input);
  await db().transaction(async (tx) => {
    const event = await writableEvent(tx, game.eventId);
    if (!game.finalVersionId) throw new AppError("CONFLICT", "Takım sürümünü henüz kesinleştirmedi.");
    const deadline = await deadlineFor(tx, event.id, game.teamId);
    if (!deadline || deadline > new Date())
      throw new AppError("CONFLICT", "Değerlendirme, teslim süresi bitince başlar.");
    if (await tx.$count(teamMembers, and(eq(teamMembers.teamId, game.teamId), eq(teamMembers.userId, actor!.id))))
      throw new AppError("FORBIDDEN", "Kendi takımınızı değerlendiremezsiniz.");
    if (await tx.$count(eventResults, eq(eventResults.eventId, event.id)))
      throw new AppError("CONFLICT", "Sonuçlar kesinleştirildi.");
    await tx.insert(juryReviews).values({ gameId, juryId: actor!.id }).onConflictDoNothing();
    const [review] = await tx
      .select()
      .from(juryReviews)
      .where(and(eq(juryReviews.gameId, gameId), eq(juryReviews.juryId, actor!.id)))
      .for("update");
    if (review!.submittedAt) throw new AppError("CONFLICT", "Onayladığınız değerlendirme değiştirilemez.");
    await tx.delete(juryScores).where(eq(juryScores.reviewId, review!.id));
    const rows = Object.entries(scores).flatMap(([criterionId, score]) =>
      score === null ? [] : [{ reviewId: review!.id, criterionId, score: score as number }],
    );
    if (rows.length) await tx.insert(juryScores).values(rows);
    await tx
      .update(juryReviews)
      .set({ feedback, updatedAt: new Date(), ...(submit && { submittedAt: new Date() }) })
      .where(eq(juryReviews.id, review!.id));
    if (submit)
      await audit(tx, {
        actorId: actor!.id,
        action: "jury.submitted",
        entityType: "game",
        entityId: gameId,
        eventId: event.id,
      });
  });
}
export async function reopenReview(actor: Actor | null, reviewId: string, input: unknown) {
  const [row] = z.uuid().safeParse(reviewId).success
    ? await db()
        .select({ review: juryReviews, game: games })
        .from(juryReviews)
        .innerJoin(games, eq(games.id, juryReviews.gameId))
        .where(eq(juryReviews.id, reviewId))
    : [];
  if (!row) throw new AppError("NOT_FOUND", "Değerlendirme bulunamadı.");
  authorize(actor, "jury.manage", row.game.eventId);
  const { reason } = z
    .object({ reason: z.string().trim().min(10, "Gerekçeyi en az 10 karakterle açıklayın.").max(500) })
    .parse(input);
  await db().transaction(async (tx) => {
    await writableEvent(tx, row.game.eventId);
    if (await tx.$count(eventResults, eq(eventResults.eventId, row.game.eventId)))
      throw new AppError("CONFLICT", "Sonuçlar kesinleştirildi.");
    await tx.execute(sql`select set_config('app.jury_reopen', ${reviewId}, true)`);
    await tx.update(juryReviews).set({ submittedAt: null }).where(eq(juryReviews.id, reviewId));
    await notify(tx, [row.review.juryId], {
      eventId: row.game.eventId,
      href: `/panel/etkinlikler/${row.game.eventId}/juri/${row.game.id}`,
      title: `Değerlendirmeniz yeniden açıldı: ${row.game.title}`,
      body: reason,
    });
    await audit(tx, {
      actorId: actor!.id,
      action: "jury.reopened",
      entityType: "game",
      entityId: row.game.id,
      eventId: row.game.eventId,
      data: { reason },
    });
  });
}
/** Organizatör: kim hangi oyunu bitirdi. Puanlar değil yalnızca ilerleme. Jüri: kendi listesi. */
export async function juryBoard(actor: Actor | null, eventId: string) {
  authorize(actor, "jam.monitor", eventId);
  const manage = can(actor, "jury.manage", eventId);
  const jury = await db()
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(inArray(users.id, [...(await membersWith(db(), eventId, ["jury"])), "00000000-0000-0000-0000-000000000000"]))
    .orderBy(asc(users.name));
  const list = await db()
    .select({
      id: games.id,
      title: games.title,
      team: teams.name,
      coverId: games.coverId,
      finalVersionId: games.finalVersionId,
    })
    .from(games)
    .innerJoin(teams, eq(teams.id, games.teamId))
    .where(eq(games.eventId, eventId))
    .orderBy(asc(games.title));
  const reviews = await db()
    .select({
      id: juryReviews.id,
      gameId: juryReviews.gameId,
      juryId: juryReviews.juryId,
      submittedAt: juryReviews.submittedAt,
    })
    .from(juryReviews)
    .innerJoin(games, eq(games.id, juryReviews.gameId))
    .where(and(eq(games.eventId, eventId), manage ? undefined : eq(juryReviews.juryId, actor.id)));
  return {
    manage,
    jury: manage ? jury : jury.filter((j) => j.id === actor.id),
    games: list,
    reviews,
    criteria: await listCriteria(db(), eventId),
    awards: await listAwards(db(), eventId),
    finalized: (await db().select().from(eventResults).where(eq(eventResults.eventId, eventId)))[0] ?? null,
  };
}

// ───────────── Ödüller ve sonuç ─────────────

export const listAwards = (tx: Executor, eventId: string) =>
  tx
    .select({
      id: awards.id,
      name: awards.name,
      prize: awards.prize,
      kind: awards.kind,
      rank: awards.rank,
      criterionId: awards.criterionId,
      gameId: awards.gameId,
    })
    .from(awards)
    .where(eq(awards.eventId, eventId))
    .orderBy(asc(awards.rank), asc(awards.createdAt));
const assertNotFinal = async (tx: Executor, eventId: string) => {
  if (await tx.$count(eventResults, eq(eventResults.eventId, eventId)))
    throw new AppError("CONFLICT", "Sonuçlar kesinleştirildi.");
};
export async function addAward(actor: Actor | null, eventId: string, input: unknown) {
  authorize(actor, "jury.manage", eventId);
  const blank = z.literal("").transform(() => null);
  const raw = z
    .object({
      name: z.string().trim().min(2, "Ödülün adını yazın.").max(80),
      prize: z.string().trim().max(200).default(""),
      kind: z.enum(["rank", "criterion", "votes", "manual"]),
      rank: blank.or(z.coerce.number().int().min(1).max(50)),
      criterionId: blank.or(z.uuid()),
      gameId: blank.or(z.uuid()),
    })
    .parse(input);
  if (raw.kind === "rank" && !raw.rank) throw new AppError("INVALID", "Sırayı yazın.", { rank: "Sırayı yazın." });
  if (raw.kind === "criterion" && !raw.criterionId)
    throw new AppError("INVALID", "Kriteri seçin.", { criterionId: "Kriteri seçin." });
  await db().transaction(async (tx) => {
    await writableEvent(tx, eventId);
    await assertNotFinal(tx, eventId);
    if (
      raw.criterionId &&
      !(await tx.$count(juryCriteria, and(eq(juryCriteria.id, raw.criterionId), eq(juryCriteria.eventId, eventId))))
    )
      throw new AppError("INVALID", "Kriter bu etkinliğe ait değil.");
    if (raw.gameId && !(await tx.$count(games, and(eq(games.id, raw.gameId), eq(games.eventId, eventId)))))
      throw new AppError("INVALID", "Oyun bu etkinliğe ait değil.");
    const added = await tx
      .insert(awards)
      .values({
        eventId,
        name: raw.name,
        prize: raw.prize,
        kind: raw.kind,
        rank: raw.kind === "rank" ? raw.rank : null,
        criterionId: raw.kind === "criterion" ? raw.criterionId : null,
        gameId: raw.kind === "manual" ? raw.gameId : null,
      })
      .onConflictDoNothing()
      .returning();
    if (!added.length) throw new AppError("CONFLICT", "Bu adla bir ödül var.", { name: "Bu adla bir ödül var." });
  });
}
export async function deleteAward(actor: Actor | null, eventId: string, id: string) {
  authorize(actor, "jury.manage", eventId);
  await db().transaction(async (tx) => {
    await writableEvent(tx, eventId);
    await assertNotFinal(tx, eventId);
    await tx.delete(awards).where(and(eq(awards.id, id), eq(awards.eventId, eventId)));
  });
}

async function compute(tx: Executor, eventId: string) {
  const [criteria, settings, list, reviews, tally] = await Promise.all([
    listCriteria(tx, eventId),
    loadEventSettings(tx, eventId),
    tx
      .select({ id: games.id, title: games.title })
      .from(games)
      .where(and(eq(games.eventId, eventId), isNotNull(games.finalVersionId))),
    tx
      .select({
        reviewId: juryReviews.id,
        gameId: juryReviews.gameId,
        criterionId: juryScores.criterionId,
        score: juryScores.score,
      })
      .from(juryReviews)
      .innerJoin(games, eq(games.id, juryReviews.gameId))
      .innerJoin(juryScores, eq(juryScores.reviewId, juryReviews.id))
      .where(and(eq(games.eventId, eventId), isNotNull(juryReviews.submittedAt))),
    tx.select({ gameId: votes.gameId, n: count() }).from(votes).where(eq(votes.eventId, eventId)).groupBy(votes.gameId),
  ]);
  const rows = list.map((g) => {
    const byReview = new Map<string, Record<string, number>>();
    for (const r of reviews)
      if (r.gameId === g.id) byReview.set(r.reviewId, { ...byReview.get(r.reviewId), [r.criterionId]: r.score });
    return {
      gameId: g.id,
      title: g.title,
      reviews: [...byReview.values()],
      votes: tally.find((t) => t.gameId === g.id)?.n ?? 0,
    };
  });
  return { criteria, settings, rows, ranked: rankGames(criteria, rows, settings.jury.tieBreak) };
}
export async function previewResults(actor: Actor | null, eventId: string) {
  authorize(actor, "jury.manage", eventId);
  const { rows, ranked, settings } = await compute(db(), eventId);
  return {
    ranked: ranked.map((r) => ({
      ...r,
      title: rows.find((x) => x.gameId === r.gameId)!.title,
      reviewCount: rows.find((x) => x.gameId === r.gameId)!.reviews.length,
    })),
    missing: rows.filter((r) => r.reviews.length < settings.jury.minReviews).map((r) => r.title),
  };
}
/** Puanları ve ödülleri sabitler. Katılımcılar, etkinliğin sonuç tarihinde görür. */
export async function finalizeResults(actor: Actor | null, eventId: string) {
  authorize(actor, "jury.manage", eventId);
  await db().transaction(async (tx) => {
    const event = await lockActiveEvent(tx, eventId);
    await assertNotFinal(tx, eventId);
    const { rows: late } = await tx.execute<{ n: number }>(
      sql`
        select
          count(*)::int as n
        from
          jam_extensions x
          join events e on e.id = x.event_id
        where
          x.event_id = ${eventId}
          and x.team_id is not null
        group by
          x.team_id,
          e.jam_end
        having
          e.jam_end + make_interval(mins => sum(x.minutes)::int) > now()
      `,
    );
    if (!event.jamEnd || event.jamEnd > new Date() || late.length)
      throw new AppError("CONFLICT", "Teslim süresi bitmeden sonuç kesinleştirilemez.");
    const { rows, ranked, criteria, settings } = await compute(tx, eventId);
    const missing = rows.filter((r) => r.reviews.length < settings.jury.minReviews);
    if (!rows.length) throw new AppError("CONFLICT", "Değerlendirilecek oyun yok.");
    if (missing.length)
      throw new AppError("CONFLICT", `Eksik değerlendirme var: ${missing.map((m) => m.title).join(", ")}.`);
    const window = votingWindow(event, settings);
    if (settings.voting.enabled && window.end && window.end > new Date())
      throw new AppError("CONFLICT", "Halk oylaması sürüyor.");
    await tx
      .insert(gameResults)
      .values(ranked.map((r) => ({ gameId: r.gameId, eventId, score: r.score, rank: r.rank, votes: r.votes })));
    const top = (value: (r: (typeof ranked)[number]) => number) => {
      const max = Math.max(...ranked.map(value));
      return max > 0 ? ranked.filter((r) => Math.abs(value(r) - max) < 1e-9).map((r) => r.gameId) : [];
    };
    for (const a of await listAwards(tx, eventId)) {
      const winners =
        a.kind === "rank"
          ? ranked.filter((r) => r.rank === a.rank).map((r) => r.gameId)
          : a.kind === "votes"
            ? top((r) => r.votes)
            : a.kind === "criterion"
              ? top((r) => r.byCriterion[a.criterionId!] ?? 0)
              : a.gameId
                ? [a.gameId]
                : [];
      if (winners.length) await tx.insert(awardWinners).values(winners.map((gameId) => ({ awardId: a.id, gameId })));
    }
    await tx.insert(eventResults).values({ eventId, finalizedBy: actor.id });
    await audit(tx, {
      actorId: actor.id,
      action: "jury.results_finalized",
      entityType: "event",
      entityId: eventId,
      eventId,
      data: { criteria: criteria.length, games: ranked.length },
    });
  });
}
/** Sonuç yalnızca kesinleşmiş VE tarihi gelmişse okunur. Organizatör önceden görebilir. */
export async function readResults(tx: Executor, eventId: string, early = false) {
  const [ready] = await tx
    .select({ at: events.resultsAt })
    .from(eventResults)
    .innerJoin(events, eq(events.id, eventResults.eventId))
    .where(and(eq(eventResults.eventId, eventId), early ? undefined : sql`${events.resultsAt} <= now()`));
  if (!ready) return null;
  const [ranking, prizes] = await Promise.all([
    tx
      .select({
        gameId: games.id,
        title: games.title,
        slug: games.slug,
        publishedAt: games.publishedAt,
        coverId: games.coverId,
        team: teams.name,
        rank: gameResults.rank,
        score: gameResults.score,
        votes: gameResults.votes,
      })
      .from(gameResults)
      .innerJoin(games, eq(games.id, gameResults.gameId))
      .innerJoin(teams, eq(teams.id, games.teamId))
      .where(eq(gameResults.eventId, eventId))
      .orderBy(asc(gameResults.rank), asc(games.title)),
    tx
      .select({
        id: awards.id,
        name: awards.name,
        prize: awards.prize,
        gameId: games.id,
        title: games.title,
        slug: games.slug,
        team: teams.name,
        teamId: teams.id,
      })
      .from(awards)
      .innerJoin(awardWinners, eq(awardWinners.awardId, awards.id))
      .innerJoin(games, eq(games.id, awardWinners.gameId))
      .innerJoin(teams, eq(teams.id, games.teamId))
      .where(eq(awards.eventId, eventId))
      .orderBy(asc(awards.rank), asc(awards.createdAt)),
  ]);
  return { ranking, awards: prizes };
}
/** Takım, sonuçlardan sonra jüri geri bildirimlerini isim olmadan okur. */
export async function teamFeedback(teamId: string) {
  const { rows } = await db().execute<{ feedback: string }>(
    sql`
      select
        r.feedback
      from
        jury_reviews r
        join games g on g.id = r.game_id
        join events e on e.id = g.event_id
        join event_results x on x.event_id = e.id
      where
        g.team_id = ${teamId}
        and r.submitted_at is not null
        and e.results_at <= now()
      order by
        md5(r.id::text)
    `,
  );
  return rows.map((r) => r.feedback);
}
export async function announceResults() {
  return db().transaction(async (tx) => {
    const due = await tx
      .update(eventResults)
      .set({ announcedAt: new Date() })
      .where(
        and(
          isNull(eventResults.announcedAt),
          sql`${eventResults.eventId} in (select id from events where results_at <= now() and status = 'published')`,
        ),
      )
      .returning();
    for (const r of due) {
      const [event] = await tx
        .select({ name: events.name, slug: events.slug })
        .from(events)
        .where(eq(events.id, r.eventId));
      await notify(
        tx,
        await membersWith(tx, r.eventId, ["participant", "jury", "instructor", "assistant", "organizer"]),
        {
          eventId: r.eventId,
          href: `/etkinlik/${event!.slug}`,
          email: true,
          title: `${event!.name} sonuçları açıklandı`,
          body: "Kazananları ve bütün oyunları etkinlik sayfasında görebilirsiniz.",
          dedupeKey: `sonuc:${r.eventId}`,
        },
      );
    }
    return due.length;
  });
}

// ───────────── Halk oylaması ─────────────

type VotingSettings = Awaited<ReturnType<typeof loadEventSettings>>;
export function votingWindow(event: { jamEnd: Date | null; resultsAt: Date | null }, s: VotingSettings) {
  return {
    start: s.voting.start ? new Date(s.voting.start) : event.jamEnd,
    end: s.voting.end ? new Date(s.voting.end) : event.resultsAt,
  };
}
/** "ali+1@x" ve "ALI@x" aynı kişidir; Gmail'de noktalar da önemsizdir. */
export function voterKey(eventId: string, email: string) {
  let [name, domain] = email.trim().toLowerCase().split("@") as [string, string];
  name = name.split("+")[0]!;
  if (domain === "googlemail.com") domain = "gmail.com";
  if (domain === "gmail.com") name = name.replace(/\./g, "");
  return createHmac("sha256", appSecret()).update(`${eventId}:${name}@${domain}`).digest("hex");
}
async function votable(tx: Executor, gameId: string) {
  const [row] = z.uuid().safeParse(gameId).success
    ? await tx
        .select({ game: games, event: events })
        .from(games)
        .innerJoin(events, eq(events.id, games.eventId))
        .where(and(eq(games.id, gameId), isNotNull(games.publishedAt), eq(events.status, "published")))
    : [];
  if (!row) throw new AppError("NOT_FOUND", "Oyun bulunamadı.");
  const settings = await loadEventSettings(tx, row.event.id),
    { start, end } = votingWindow(row.event, settings),
    now = new Date();
  if (!settings.voting.enabled || !start || !end || now < start || now >= end)
    throw new AppError("CONFLICT", "Oylama şu anda açık değil.");
  return { ...row, settings };
}
async function assertAllowed(tx: Executor, email: string, row: Awaited<ReturnType<typeof votable>>) {
  const domains = row.settings.voting.emailDomains;
  if (domains.length && !domains.some((d) => email.endsWith(`@${d}`) || email.endsWith(`.${d}`)))
    throw new AppError("INVALID", "Bu e-postayla oy verilemez.", {
      email: `Adres ${domains.join(" veya ")} ile bitmeli.`,
    });
  const { rows } = await tx.execute(
    sql`
      select
        1
      from
        team_members m
        join users u on u.id = m.user_id
      where
        m.team_id = ${row.game.teamId}
        and m.left_at is null
        and lower(u.email) = ${email}
    `,
  );
  if (rows.length) throw new AppError("FORBIDDEN", "Kendi oyununuza oy veremezsiniz.");
}
async function record(tx: Executor, eventId: string, gameId: string, voterHash: string) {
  const added = await tx
    .insert(votes)
    .values({ eventId, gameId, voterHash })
    .onConflictDoNothing()
    .returning({ id: votes.id });
  if (!added.length) throw new AppError("CONFLICT", "Bu etkinlikte oyunuzu zaten kullandınız.");
}
/** Hesabı olan doğrudan oy verir; e-postası zaten doğrulanmıştır. */
export async function castVote(actor: Actor | null, gameId: string) {
  if (!actor) throw new AppError("UNAUTHENTICATED", "Giriş yapın veya e-postanızla oy verin.");
  const row = await votable(db(), gameId);
  await assertAllowed(db(), actor.email.toLowerCase(), row);
  await record(db(), row.event.id, gameId, voterKey(row.event.id, actor.email));
}
export async function requestVote(gameId: string, input: unknown, ip: string | null) {
  const { email } = z.object({ email: emailField }).parse(input),
    row = await votable(db(), gameId);
  await assertAllowed(db(), email, row);
  if (ip) await hitRateLimit(`vote-ip:${ip}`, 30, 3600);
  const voterHash = voterKey(row.event.id, email);
  await hitRateLimit(`vote:${voterHash}`, 3, 3600);
  const token = newToken();
  await db().transaction(async (tx) => {
    await tx.insert(voteLinks).values({
      tokenHash: hashToken(token),
      eventId: row.event.id,
      gameId,
      voterHash,
      expiresAt: new Date(Date.now() + 3600_000),
    });
    await sendTemplate(
      tx,
      "vote_link",
      email,
      {
        etkinlik: row.event.name,
        oyun: row.game.title,
        baglanti: `${env().APP_URL}/oy?token=${token}`,
        sure: "1 saat",
      },
      { eventId: row.event.id },
    );
  });
}
export async function confirmVote(token: string) {
  return db().transaction(async (tx) => {
    const [link] = await tx
      .update(voteLinks)
      .set({ used: true })
      .where(
        and(eq(voteLinks.tokenHash, hashToken(token)), eq(voteLinks.used, false), gt(voteLinks.expiresAt, new Date())),
      )
      .returning();
    if (!link) throw new AppError("INVALID", "Bağlantı kullanılmış veya süresi dolmuş.");
    const row = await votable(tx, link.gameId);
    await record(tx, link.eventId, link.gameId, link.voterHash);
    return row.game.title;
  });
}
export async function votingState(
  eventId: string,
  event: { status: string; jamEnd: Date | null; resultsAt: Date | null },
) {
  const settings = await loadEventSettings(db(), eventId),
    w = votingWindow(event, settings),
    now = new Date();
  return {
    open:
      event.status === "published" && settings.voting.enabled && !!w.start && !!w.end && now >= w.start && now < w.end,
    end: w.end,
  };
}
