import { and, asc, eq, gt, isNull, sql } from "drizzle-orm";
import { authorize, can, type Actor } from "@/server/auth/permissions";
import { db } from "@/server/db";
import { attendance, games, teamMembers, teams, teamTasks, trainings, users } from "@/server/db/schema";
import { summarize } from "./attendance";
import { myCreative } from "./creative";
import type { EventRow } from "./events";
import { juryBoard } from "./jury";
import { deadlineFor, themeStatus } from "./jam";
import { myTeamId } from "./membership";

const has = (actor: Actor, eventId: string, ...roles: string[]) =>
  actor.roles.some((r) => r.eventId === eventId && roles.includes(r.role));

/** Organizatör: bekleyen işler, sayılar ve iki grafik. Hepsi tek sorgu grubunda, sayfalamasız küçük sonuçlar. */
export async function organizerBoard(actor: Actor, event: EventRow) {
  authorize(actor, "report.view", event.id);
  const id = event.id,
    base = `/panel/etkinlikler/${id}`;
  const [
    {
      rows: [n],
    },
    { rows: daily },
    { rows: departments },
    attendanceRows,
  ] = await Promise.all([
    db().execute<
      Record<
        | "applications"
        | "unchecked"
        | "unreviewed"
        | "undecided"
        | "invited"
        | "confirmed"
        | "participants"
        | "pay"
        | "support"
        | "unpublished"
        | "teams"
        | "games"
        | "no_input",
        number
      >
    >(sql`
      select
        (
          select
            count(*)::int
          from
            applications
          where
            event_id = ${id}
        ) as applications,
        (
          select
            count(*)::int
          from
            applications
          where
            event_id = ${id}
            and status = 'submitted'
            and student_check = 'pending'
        ) as unchecked,
        (
          select
            count(*)::int
          from
            applications a
          where
            event_id = ${id}
            and status = 'submitted'
            and not exists (
              select
                1
              from
                reviews r
              where
                r.application_id = a.id
                and r.reviewer_id = ${actor.id}
            )
        ) as unreviewed,
        (
          select
            count(*)::int
          from
            applications
          where
            event_id = ${id}
            and status = 'submitted'
        ) as undecided,
        (
          select
            count(*)::int
          from
            applications
          where
            event_id = ${id}
            and status = 'accepted'
        ) as invited,
        (
          select
            count(*)::int
          from
            applications
          where
            event_id = ${id}
            and status = 'confirmed'
        ) as confirmed,
        (
          select
            count(*)::int
          from
            role_assignments
          where
            event_id = ${id}
            and role = 'participant'
        ) as participants,
        (
          select
            count(*)::int
          from
            pay_entries p
            join trainings t on t.id = p.training_id
          where
            t.event_id = ${id}
            and p.status = 'pending'
        ) as pay,
        (
          select
            count(*)::int
          from
            support_requests s
            join teams t on t.id = s.team_id
          where
            t.event_id = ${id}
            and s.status <> 'resolved'
        ) as support,
        (
          select
            count(*)::int
          from
            games
          where
            event_id = ${id}
            and final_version_id is not null
            and published_at is null
        ) as unpublished,
        (
          select
            count(*)::int
          from
            teams
          where
            event_id = ${id}
        ) as teams,
        (
          select
            count(*)::int
          from
            games
          where
            event_id = ${id}
        ) as games,
        (
          select
            count(*)::int
          from
            role_assignments ra
          where
            ra.event_id = ${id}
            and ra.role = 'participant'
            and not exists (
              select
                1
              from
                creative_inputs c
              where
                c.event_id = ${id}
                and c.user_id = ra.user_id
            )
        ) as no_input
    `),
    db().execute<{
      day: string;
      n: number;
    }>(sql`
      with
        span as (
          select
            greatest(
              coalesce(application_start, now() - interval '20 days'),
              least(coalesce(application_end, now()), now()) - interval '27 days'
            ) as a,
            least(coalesce(application_end, now()), now()) as b
          from
            events
          where
            id = ${id}
        )
      select
        to_char(d, 'YYYY-MM-DD') as day,
        (
          select
            count(*)::int
          from
            applications x
          where
            x.event_id = ${id}
            and (x.created_at at time zone 'Europe/Istanbul')::date = d::date
        ) as n
      from
        span,
        generate_series(
          (a at time zone 'Europe/Istanbul')::date,
          (b at time zone 'Europe/Istanbul')::date,
          interval '1 day'
        ) d
      order by
        d
    `),
    db().execute<{ name: string; n: number }>(
      sql`
        select
          d.name,
          count(*)::int as n
        from
          applications a
          join departments d on d.id = a.department_id
        where
          a.event_id = ${id}
        group by
          d.name
        order by
          n desc,
          d.name
        limit
          6
      `,
    ),
    summarize(db(), id),
  ]);
  const c = n!,
    closed = !!event.applicationEnd && event.applicationEnd <= new Date(),
    low = attendanceRows.rows.filter((r) => r.ratio !== null && r.ratio < attendanceRows.threshold).length;
  const ratios = attendanceRows.rows.flatMap((r) => (r.ratio === null ? [] : [r.ratio]));
  const todo = (
    [
      [c.unchecked, "öğrencilik kontrolü bekliyor", `${base}/basvurular?check=pending`],
      [closed ? c.unreviewed : 0, "adayı siz puanlamadınız", `${base}/basvurular?status=submitted`],
      [c.pay, "eğitim süresi onay bekliyor", `${base}/hakedis`],
      [low, "katılımcı devam koşulunun altında", `${base}/yoklama`],
      [c.participants && !c.teams ? c.no_input : 0, "katılımcının yaratıcı girdisi eksik", `${base}/girdiler`],
      [c.support, "açık destek talebi", `${base}/yarisma`],
      [c.unpublished, "oyun yayın onayı bekliyor", `${base}/oyunlar`],
    ] as [number, string, string][]
  ).filter(([count]) => count > 0);
  return {
    counts: c,
    daily,
    departments,
    todo,
    attendance: ratios.length ? ratios.reduce((a, b) => a + b, 0) / ratios.length : null,
  };
}

export async function participantBoard(actor: Actor, event: EventRow) {
  const id = event.id;
  if (!has(actor, id, "participant")) return null;
  const teamId = await myTeamId(actor, id),
    now = new Date();
  const [next, summary, creative, jam, team] = await Promise.all([
    db()
      .select({
        id: trainings.id,
        title: trainings.title,
        startsAt: trainings.startsAt,
        endsAt: trainings.endsAt,
        location: trainings.location,
        mine: attendance.status,
      })
      .from(trainings)
      .leftJoin(attendance, and(eq(attendance.trainingId, trainings.id), eq(attendance.userId, actor.id)))
      .where(and(eq(trainings.eventId, id), isNull(trainings.cancelledAt), gt(trainings.endsAt, now)))
      .orderBy(asc(trainings.startsAt))
      .limit(4),
    summarize(db(), id, actor.id),
    myCreative(actor, id),
    themeStatus(actor, id),
    teamId
      ? Promise.all([
          db().select({ name: teams.name }).from(teams).where(eq(teams.id, teamId)),
          db()
            .select({ id: users.id, name: users.name, duty: teamMembers.duty, category: teamMembers.category })
            .from(teamMembers)
            .innerJoin(users, eq(users.id, teamMembers.userId))
            .where(and(eq(teamMembers.teamId, teamId), isNull(teamMembers.leftAt)))
            .orderBy(asc(users.name)),
          db()
            .select({
              id: teamTasks.id,
              title: teamTasks.title,
              status: teamTasks.status,
              mine: sql<boolean>`coalesce(${teamTasks.assigneeId} = ${actor.id}, false)`,
            })
            .from(teamTasks)
            .where(and(eq(teamTasks.teamId, teamId), sql`${teamTasks.status} <> 'done'`))
            .orderBy(sql`coalesce(${teamTasks.assigneeId} = ${actor.id}, false) desc`, asc(teamTasks.createdAt))
            .limit(6),
          db()
            .select({
              title: games.title,
              final: games.finalVersionId,
              versions: sql<number>`(select count(*)::int from game_versions v where v.game_id = ${games.id})`,
            })
            .from(games)
            .where(eq(games.teamId, teamId)),
          deadlineFor(db(), id, teamId),
        ])
      : null,
  ]);
  return {
    next,
    ratio: summary.rows[0]?.ratio ?? null,
    threshold: summary.threshold,
    creativeMissing: !creative.values && !creative.lock,
    theme: jam.theme,
    team: team && {
      id: teamId!,
      name: team[0][0]!.name,
      members: team[1],
      tasks: team[2],
      game: team[3][0] ?? null,
      deadline: team[4],
    },
  };
}
export async function teacherBoard(actor: Actor, event: EventRow) {
  if (!has(actor, event.id, "instructor", "assistant")) return null;
  const { rows: next } = await db().execute<{ id: string; title: string; location: string; starts_at: string }>(
    sql`
      select
        t.id,
        t.title,
        t.location,
        to_char(t.starts_at at time zone 'Europe/Istanbul', 'DD.MM.YYYY HH24:MI') as starts_at
      from
        trainings t
        join training_staff s on s.training_id = t.id
        and s.user_id = ${actor.id}
      where
        t.event_id = ${event.id}
        and t.cancelled_at is null
        and t.ends_at > now()
      order by
        t.starts_at
      limit
        4
    `,
  );
  const {
    rows: [n],
  } = await db().execute<{ questions: number; minutes: number; support: number }>(sql`
    select
      (
        select
          count(*)::int
        from
          training_questions q
          join training_staff s on s.training_id = q.training_id
          and s.user_id = ${actor.id}
          join trainings t on t.id = q.training_id
        where
          t.event_id = ${event.id}
          and not exists (
            select
              1
            from
              training_answers a
            where
              a.question_id = q.id
          )
      ) as questions,
      (
        select
          count(*)::int
        from
          training_staff s
          join trainings t on t.id = s.training_id
        where
          s.user_id = ${actor.id}
          and t.event_id = ${event.id}
          and t.cancelled_at is null
          and t.starts_at <= now()
          and not exists (
            select
              1
            from
              pay_entries p
            where
              p.training_id = t.id
              and p.user_id = ${actor.id}
          )
      ) as minutes,
      (
        select
          count(*)::int
        from
          support_requests r
          join teams t on t.id = r.team_id
        where
          t.event_id = ${event.id}
          and (
            r.status = 'open'
            or (
              r.status = 'claimed'
              and r.helper_id = ${actor.id}
            )
          )
      ) as support
  `);
  const base = `/panel/etkinlikler/${event.id}`;
  return {
    next,
    todo: (
      [
        [n!.questions, "soru yanıt bekliyor", `${base}/egitimler`],
        [n!.minutes, "eğitimin süresi girilmedi", `${base}/hakedis`],
        [n!.support, "açık destek talebi", `${base}/yarisma`],
      ] as [number, string, string][]
    ).filter(([c]) => c > 0),
  };
}
export async function juryTodo(actor: Actor, event: EventRow) {
  if (!has(actor, event.id, "jury")) return null;
  const b = await juryBoard(actor, event.id),
    ready = b.games.filter((g) => g.finalVersionId);
  return {
    games: ready.map((g) => ({ ...g, state: b.reviews.find((r) => r.gameId === g.id && r.juryId === actor.id) })),
    done: b.reviews.filter((r) => r.juryId === actor.id && r.submittedAt).length,
  };
}
export const isOrganizer = (actor: Actor, eventId: string) => can(actor, "report.view", eventId);
