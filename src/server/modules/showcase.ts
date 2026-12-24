import { inArray, sql } from "drizzle-orm";
import { db } from "@/server/db";
import { eventAssets } from "@/server/db/schema";
import { publicSponsors, readAssets, readFaqs } from "./content";
import type { EventRow } from "./events";
import { readTheme } from "./jam";
import { readResults } from "./jury";
import { publicMedia } from "./media";
import { loadEventSettings } from "./settings";
import { teamsWithMembers } from "./teams";
import { publicProgramme } from "./trainings";

export type GameCard = {
  id: string;
  slug: string;
  title: string;
  genre: string;
  cover_id: string | null;
  team: string;
  event: string;
  event_slug: string;
  year: number;
  playable: boolean;
  awards: string[];
};
export type GalleryFilter = {
  q?: string;
  year?: number;
  event?: string;
  winners?: boolean;
  page?: number;
  limit?: number;
};

/** Yayımlanmış oyunlar. Ödüller yalnızca sonuçlar açıklandıysa gelir. */
export async function listGallery({ q, year, event, winners, page = 1, limit = 24 }: GalleryFilter = {}) {
  const like = q && `%${q.slice(0, 80).replace(/[\\%_]/g, "\\$&")}%`;
  const { rows } = await db().execute<GameCard & { total: number }>(sql`
    with
      cards as (
        select
          g.id,
          g.slug,
          g.title,
          g.genre,
          g.cover_id,
          t.name as team,
          e.name as event,
          e.slug as event_slug,
          e.year,
          coalesce(v.play = 'ready', false) as playable,
          r.rank,
          g.published_at,
          coalesce(
            (
              select
                array_agg(
                  a.name
                  order by
                    a.rank nulls last,
                    a.created_at
                )
              from
                award_winners w
                join awards a on a.id = w.award_id
                join event_results x on x.event_id = e.id
              where
                w.game_id = g.id
                and e.results_at <= now()
            ),
            '{}'
          ) as awards
        from
          games g
          join teams t on t.id = g.team_id
          join events e on e.id = g.event_id
          left join game_versions v on v.id = g.final_version_id
          left join game_results r on r.game_id = g.id
          and e.results_at <= now()
        where
          g.published_at is not null
          and e.status <> 'draft'
      )
    select
      *,
      count(*) over ()::int as total
    from
      cards
    where
      true
      ${like ? sql`and (title ilike ${like} or team ilike ${like} or genre ilike ${like})` : sql``}
      ${year ? sql`and year = ${year}` : sql``}
      ${event ? sql`and event_slug = ${event}` : sql``}
      ${winners ? sql`and cardinality(awards) > 0` : sql``}
    order by
      year desc,
      rank nulls last,
      title
    limit
      ${limit}
    offset
      ${(page - 1) * limit}
  `);
  return { rows, total: rows[0]?.total ?? 0, pageSize: limit };
}
/** Yayındaki etkinliklerin eğitmenleri: yalnızca ad, görev ve eğitim başlıkları. */
export async function listTeachers() {
  const { rows } = await db().execute<{
    name: string;
    role: "instructor" | "assistant";
    events: string[];
    topics: string[];
  }>(sql`
    select
      u.name,
      min(s.role::text) as role,
      array_agg(distinct e.name) as events,
      (array_agg(distinct t.title)) [1:3] as topics
    from
      training_staff s
      join trainings t on t.id = s.training_id
      join events e on e.id = t.event_id
      join users u on u.id = s.user_id
    where
      e.status = 'published'
      and t.cancelled_at is null
    group by
      u.id,
      u.name
    order by
      min(s.role::text) desc,
      u.name
    limit
      8
  `);
  return rows;
}

/** Arşiv: yıl ve ada göre arama; kişisel veri içermez. */
export async function listArchive({ q, year }: { q?: string; year?: number }) {
  const like = q && `%${q.slice(0, 80).replace(/[\\%_]/g, "\\$&")}%`;
  const { rows } = await db().execute<{
    id: string;
    participants: number;
    teams: number;
    games: number;
    winner: string | null;
    theme: string | null;
  }>(sql`
    select
      e.id,
      (
        select
          count(*)::int
        from
          role_assignments r
        where
          r.event_id = e.id
          and r.role = 'participant'
      ) as participants,
      (
        select
          count(*)::int
        from
          teams t
        where
          t.event_id = e.id
      ) as teams,
      (
        select
          count(*)::int
        from
          games g
        where
          g.event_id = e.id
          and g.published_at is not null
      ) as games,
      (
        select
          g.title
        from
          game_results r
          join games g on g.id = r.game_id
        where
          r.event_id = e.id
          and r.rank = 1
        order by
          g.title
        limit
          1
      ) as winner,
      (
        select
          t.title
        from
          jam_themes t
        where
          t.event_id = e.id
          and t.reveal_at <= now()
      ) as theme
    from
      events e
    where
      (
        e.status = 'archived'
        or (
          e.status = 'published'
          and e.results_at <= now()
          and exists (
            select
              1
            from
              event_results x
            where
              x.event_id = e.id
          )
        )
      ) ${year ? sql`and e.year = ${year}` : sql``} ${
        like
          ? sql`
        and (
          e.name ilike ${like}
          or e.description ilike ${like}
          or exists (
            select
              1
            from
              games g
              join teams t on t.id = g.team_id
            where
              g.event_id = e.id
              and g.published_at is not null
              and (
                g.title ilike ${like}
                or t.name ilike ${like}
              )
          )
        )
      `
          : sql``
      }
    order by
      e.year desc,
      e.jam_start desc
  `);
  const { rows: years } = await db().execute<{ year: number }>(
    sql`
      select distinct
        year
      from
        events
      where
        status = 'archived'
        or (
          status = 'published'
          and results_at <= now()
        )
      order by
        year desc
    `,
  );
  return { rows, years: years.map((y) => y.year) };
}
/** Etkinlik sayfasının herkese açık ek bölümleri. Kişilerden yalnızca ad ve görev gelir. */
export async function eventShowcase(eventId: string) {
  const [people, stats] = await Promise.all([
    db().execute<{ name: string; role: "organizer" | "instructor" | "assistant" | "jury" }>(
      sql`
        select distinct
          u.name,
          r.role
        from
          role_assignments r
          join users u on u.id = r.user_id
        where
          r.event_id = ${eventId}
          and r.role in ('organizer', 'instructor', 'assistant', 'jury')
        order by
          r.role,
          u.name
      `,
    ),
    db().execute<{
      applications: number;
      participants: number;
      hours: number;
      teams: number;
      games: number;
      votes: number;
    }>(sql`
      select
        (
          select
            count(*)::int
          from
            applications
          where
            event_id = ${eventId}
        ) as applications,
        (
          select
            count(*)::int
          from
            role_assignments
          where
            event_id = ${eventId}
            and role = 'participant'
        ) as participants,
        (
          select
            coalesce(
              sum(
                extract(
                  epoch
                  from
                    ends_at - starts_at
                ) / 3600
              ),
              0
            )::float8
          from
            trainings
          where
            event_id = ${eventId}
            and cancelled_at is null
        ) as hours,
        (
          select
            count(*)::int
          from
            teams
          where
            event_id = ${eventId}
        ) as teams,
        (
          select
            count(*)::int
          from
            games
          where
            event_id = ${eventId}
            and published_at is not null
        ) as games,
        (
          select
            count(*)::int
          from
            votes
          where
            event_id = ${eventId}
        ) as votes
    `),
  ]);
  return { people: people.rows, stats: stats.rows[0]! };
}

/** Kapak, logo ve arka planlar; kart listeleri tek sorguyla alır. */
export async function assetsOf(eventIds: string[]) {
  const rows = eventIds.length
    ? await db().select().from(eventAssets).where(inArray(eventAssets.eventId, eventIds))
    : [];
  return (eventId: string) =>
    Object.fromEntries(rows.filter((r) => r.eventId === eventId).map((r) => [r.kind, r.fileId])) as Assets;
}
export type Assets = Partial<Record<"logo" | "cover" | "background", string>>;

/** Etkinlik sayfasının bütün bölümleri. Her biri kendi açıklanma kuralına uyar: tema, takım ve sonuç vaktinden önce gelmez. */
export async function eventPageData(event: EventRow) {
  const ended = !!event.jamEnd && event.jamEnd <= new Date(),
    id = event.id;
  const [assets, faqs, sponsors, programme, theme, results, show, games, media, teams, settings] = await Promise.all([
    readAssets(db(), id),
    readFaqs(db(), id),
    publicSponsors(db(), id),
    publicProgramme(id),
    readTheme(db(), id),
    readResults(db(), id),
    eventShowcase(id),
    listGallery({ event: event.slug, limit: 60 }),
    publicMedia({ eventId: id, limit: 8 }),
    ended ? teamsWithMembers(db(), id) : [],
    loadEventSettings(db(), id),
  ]);
  return {
    teamSize: settings.teams.programmersPerTeam + settings.teams.designersPerTeam,
    assets,
    faqs,
    sponsors,
    programme,
    theme,
    results,
    ...show,
    games: games.rows,
    media: media.rows,
    teams: teams.map((t) => ({
      id: t.id,
      name: t.name,
      members: settings.archive.showParticipants ? t.members.map((m) => m.name) : [],
    })),
  };
}
export type EventPageData = Awaited<ReturnType<typeof eventPageData>>;
