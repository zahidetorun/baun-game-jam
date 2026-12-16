import { sql } from "drizzle-orm";
import { db } from "@/server/db";

export type GameCard = { id: string; slug: string; title: string; genre: string; cover_id: string | null; team: string; event: string; event_slug: string; year: number; playable: boolean; awards: string[] };
export type GalleryFilter = { q?: string; year?: number; event?: string; winners?: boolean; page?: number; limit?: number };

/** Yayımlanmış oyunlar. Ödüller yalnızca sonuçlar açıklandıysa gelir. */
export async function listGallery({ q, year, event, winners, page = 1, limit = 24 }: GalleryFilter = {}) {
  const like = q && `%${q.slice(0, 80).replace(/[\\%_]/g, "\\$&")}%`;
  const { rows } = await db().execute<GameCard & { total: number }>(sql`
    with cards as (
      select g.id, g.slug, g.title, g.genre, g.cover_id, t.name as team, e.name as event, e.slug as event_slug, e.year, coalesce(v.play = 'ready', false) as playable, r.rank, g.published_at,
        coalesce((select array_agg(a.name order by a.rank nulls last, a.created_at) from award_winners w join awards a on a.id = w.award_id join event_results x on x.event_id = e.id where w.game_id = g.id and e.results_at <= now()), '{}') as awards
      from games g join teams t on t.id = g.team_id join events e on e.id = g.event_id left join game_versions v on v.id = g.final_version_id
        left join game_results r on r.game_id = g.id and e.results_at <= now()
      where g.published_at is not null and e.status <> 'draft'
    ) select *, count(*) over ()::int as total from cards where true
      ${like ? sql`and (title ilike ${like} or team ilike ${like} or genre ilike ${like})` : sql``} ${year ? sql`and year = ${year}` : sql``} ${event ? sql`and event_slug = ${event}` : sql``} ${winners ? sql`and cardinality(awards) > 0` : sql``}
    order by year desc, rank nulls last, title limit ${limit} offset ${(page - 1) * limit}`);
  return { rows, total: rows[0]?.total ?? 0, pageSize: limit };
}
/** Yayındaki etkinliklerin eğitmenleri: yalnızca ad, görev ve eğitim başlıkları. */
export async function listTeachers() {
  const { rows } = await db().execute<{ name: string; role: "instructor" | "assistant"; events: string[]; topics: string[] }>(sql`
    select u.name, min(s.role::text) as role, array_agg(distinct e.name) as events, (array_agg(distinct t.title))[1:3] as topics
    from training_staff s join trainings t on t.id = s.training_id join events e on e.id = t.event_id join users u on u.id = s.user_id
    where e.status = 'published' and t.cancelled_at is null group by u.id, u.name order by min(s.role::text) desc, u.name limit 8`);
  return rows;
}
