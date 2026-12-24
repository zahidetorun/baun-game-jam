import { randomInt } from "node:crypto";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { buildTeams, TeamRuleError } from "@/lib/team-builder";
import { authorize, can, type Actor } from "@/server/auth/permissions";
import { db, type Executor, type Tx } from "@/server/db";
import {
  applications,
  creativeInputs,
  devlogs,
  games,
  roleAssignments,
  supportMessages,
  supportRequests,
  teamMembers,
  teamRuns,
  teams,
  teamTasks,
  users,
  type TeamDraft,
} from "@/server/db/schema";
import { AppError } from "@/server/errors";
import { loadSettings } from "./application-settings";
import { audit } from "./audit";
import { attachFile } from "./files";
import { fillFromWaitlist, lockActiveEvent } from "./invitations";
import { requireMember, teamAccess } from "./membership";
import { membersWith, notify } from "./notifications";
import { loadEventSettings } from "./settings";
import { writableEvent } from "./trainings";

const reasonField = z.string().trim().min(10, "Gerekçeyi en az 10 karakterle açıklayın.").max(500);
const githubUrl = z
  .literal("")
  .transform(() => null)
  .or(
    z
      .string()
      .trim()
      .regex(
        /^https:\/\/(github|gitlab)\.com\/[\w.-]+\/[\w.-]+\/?$/,
        "Adres https://github.com/kullanici/depo biçiminde olmalı.",
      ),
  );

async function participants(tx: Executor, eventId: string) {
  const { rows } = await tx.execute<{
    id: string;
    name: string;
    category: "programmer" | "designer" | null;
    class_year: number | null;
    score: number | null;
  }>(sql`
    select
      u.id,
      u.name,
      a.category,
      a.class_year,
      (
        select
          avg(x.p)
        from
          (
            select
              sum(s.score::float8 / c.max_score * c.weight) as p
            from
              reviews r
              join review_scores s on s.review_id = r.id
              join evaluation_criteria c on c.id = s.criterion_id
            where
              r.application_id = a.id
            group by
              r.id
          ) x
      ) as score
    from
      role_assignments ra
      join users u on u.id = ra.user_id
      left join applications a on a.user_id = u.id
      and a.event_id = ra.event_id
    where
      ra.event_id = ${eventId}
      and ra.role = 'participant'
    order by
      u.name,
      u.id
  `);
  return rows;
}

export async function generateTeams(actor: Actor | null, eventId: string, seed = randomInt(1, 2 ** 31 - 1)) {
  authorize(actor, "team.manage", eventId);
  return db().transaction(async (tx) => {
    await writableEvent(tx, eventId);
    const [{ teams: rules }, people] = await Promise.all([loadEventSettings(tx, eventId), participants(tx, eventId)]);
    const uncategorised = people.find((p) => !p.category);
    if (uncategorised) throw new AppError("INVALID", `${uncategorised.name} için programcı/tasarımcı bilgisi yok.`);
    let built: string[][];
    try {
      built = buildTeams(
        people.map((p) => ({
          id: p.id,
          category: p.category!,
          level: rules.balance === "score" ? (p.score ?? 0) : (p.class_year ?? 0),
        })),
        rules,
        seed,
      );
    } catch (error) {
      if (error instanceof TeamRuleError) throw new AppError("INVALID", error.message);
      throw error;
    }
    const byId = new Map(people.map((p) => [p.id, p]));
    const result: TeamDraft[] = built.map((members, i) => ({
      name: `Takım ${i + 1}`,
      members: members.map((m) => ({ userId: m, name: byId.get(m)!.name, category: byId.get(m)!.category! })),
    }));
    const [run] = await tx
      .insert(teamRuns)
      .values({ eventId, kind: "draft", seed, result, actorId: actor.id })
      .returning();
    await audit(tx, {
      actorId: actor.id,
      action: "team.generated",
      entityType: "team_run",
      entityId: run!.id,
      eventId,
      data: { seed },
    });
    return run!.id;
  });
}

/** Yeniden kurulum geliştirilmiş işi silmesin: herhangi bir sürüm teslim edildiyse izin verilmez. */
export async function applyTeams(actor: Actor | null, eventId: string, runId: string) {
  authorize(actor, "team.manage", eventId);
  await db().transaction(async (tx) => {
    const event = await lockActiveEvent(tx, eventId);
    const [run] = await tx
      .select()
      .from(teamRuns)
      .where(and(eq(teamRuns.id, runId), eq(teamRuns.eventId, eventId), eq(teamRuns.kind, "draft")))
      .for("update");
    if (!run) throw new AppError("CONFLICT", "Bu taslak artık geçerli değil.");
    const current = new Set((await participants(tx, eventId)).map((p) => p.id)),
      planned = run.result.flatMap((t) => t.members);
    if (planned.length !== current.size || planned.some((m) => !current.has(m.userId)))
      throw new AppError("CONFLICT", "Taslaktan sonra katılımcılar değişti. Yeniden oluşturun.");
    if (await tx.$count(games, eq(games.eventId, eventId)))
      throw new AppError("CONFLICT", "Oyun kaydı açıldığı için takımlar yeniden kurulamaz. Tek tek değişiklik yapın.");
    await tx.delete(teams).where(eq(teams.eventId, eventId));
    for (const draft of run.result) {
      const [team] = await tx.insert(teams).values({ eventId, name: draft.name }).returning();
      await tx
        .insert(teamMembers)
        .values(draft.members.map((m) => ({ teamId: team!.id, eventId, userId: m.userId, category: m.category })));
      await notify(
        tx,
        draft.members.map((m) => m.userId),
        {
          eventId,
          href: `/panel/etkinlikler/${eventId}/takimlar/${team!.id}`,
          email: true,
          title: `${event.name}: takımınız belli oldu`,
          body: `${draft.name}: ${draft.members.map((m) => m.name).join(", ")}`,
        },
      );
    }
    await tx.update(teamRuns).set({ kind: "applied" }).where(eq(teamRuns.id, runId));
    await audit(tx, { actorId: actor.id, action: "team.applied", entityType: "team_run", entityId: runId, eventId });
  });
}

const activeMember = (eventId: string, userId: string) =>
  and(eq(teamMembers.eventId, eventId), eq(teamMembers.userId, userId), isNull(teamMembers.leftAt));

/** Elle taşıma; hedefte kişi seçilirse ikisi yer değiştirir. Gerekçe oluşturma geçmişine yazılır. */
export async function moveMember(actor: Actor | null, eventId: string, input: unknown) {
  authorize(actor, "team.manage", eventId);
  const { userId, target, reason } = z
    .object({
      userId: z.uuid("Kişi seçin."),
      target: z.string().regex(/^(team|user):[0-9a-f-]{36}$/, "Hedef seçin."),
      reason: reasonField,
    })
    .parse(input);
  await db().transaction(async (tx) => {
    await lockActiveEvent(tx, eventId);
    const [member] = await tx.select().from(teamMembers).where(activeMember(eventId, userId));
    const [kind, targetId] = target.split(":") as ["team" | "user", string];
    const [other] = kind === "user" ? await tx.select().from(teamMembers).where(activeMember(eventId, targetId)) : [];
    if (kind === "user" && !other) throw new AppError("NOT_FOUND", "Yer değiştirilecek kişi takımda değil.");
    const teamId = other?.teamId ?? targetId;
    const [team] = await tx
      .select()
      .from(teams)
      .where(and(eq(teams.id, teamId), eq(teams.eventId, eventId)));
    if (!team) throw new AppError("NOT_FOUND", "Takım bulunamadı.");
    if (member?.teamId === teamId) throw new AppError("INVALID", "Kişi zaten bu takımda.");
    if (other && !member) throw new AppError("INVALID", "Takımı olmayan kişi yer değiştiremez; takım seçin.");
    let category = member?.category;
    if (!category) {
      const [app] = await tx
        .select({ category: applications.category })
        .from(applications)
        .innerJoin(
          roleAssignments,
          and(
            eq(roleAssignments.userId, applications.userId),
            eq(roleAssignments.eventId, applications.eventId),
            eq(roleAssignments.role, "participant"),
          ),
        )
        .where(and(eq(applications.eventId, eventId), eq(applications.userId, userId)));
      if (!app) throw new AppError("INVALID", "Kişi bu etkinliğin katılımcısı değil.");
      category = app.category;
    }
    const place = async (id: string, to: string, cat: typeof category) => {
      await tx.update(teamMembers).set({ leftAt: new Date() }).where(activeMember(eventId, id));
      await tx.insert(teamMembers).values({ teamId: to, eventId, userId: id, category: cat! });
      await notify(tx, [id], {
        eventId,
        href: `/panel/etkinlikler/${eventId}/takimlar/${to}`,
        email: true,
        title: "Takımınız değişti",
        body: reason,
      });
    };
    await place(userId, teamId, category);
    if (other) await place(other.userId, member!.teamId, other.category);
    const names = await tx
      .select({ id: users.id, name: users.name })
      .from(users)
      .where(inArray(users.id, [userId, ...(other ? [other.userId] : [])]));
    const name = (id: string) => names.find((n) => n.id === id)!.name;
    const note = `${name(userId)} ${other ? `ile ${name(other.userId)} yer değiştirdi` : `${team.name} takımına geçti`}. ${reason}`;
    await tx.insert(teamRuns).values({ eventId, kind: "manual", note, actorId: actor.id });
    await audit(tx, {
      actorId: actor.id,
      action: "team.member_moved",
      entityType: "user",
      entityId: userId,
      eventId,
      data: { teamId, swappedWith: other?.userId, reason },
    });
  });
}

/** Katılımcı ayrılır: takım üyeliği, katılımcı rolü ve bunlara bağlı bütün erişim aynı anda düşer. */
export async function leaveEvent(actor: Actor | null, eventId: string, userId: string, input: unknown) {
  if (!actor) throw new AppError("UNAUTHENTICATED", "Giriş yapın.");
  if (userId !== actor.id) authorize(actor, "team.manage", eventId);
  const { reason } = z.object({ reason: reasonField }).parse(input);
  await db().transaction(async (tx) => {
    const event = await lockActiveEvent(tx, eventId);
    const removed = await tx
      .delete(roleAssignments)
      .where(
        and(
          eq(roleAssignments.userId, userId),
          eq(roleAssignments.eventId, eventId),
          eq(roleAssignments.role, "participant"),
        ),
      )
      .returning();
    if (!removed.length) throw new AppError("NOT_FOUND", "Kişi bu etkinliğin katılımcısı değil.");
    const [left] = await tx
      .update(teamMembers)
      .set({ leftAt: new Date() })
      .where(activeMember(eventId, userId))
      .returning();
    if (left)
      await tx
        .update(teamTasks)
        .set({ assigneeId: null })
        .where(and(eq(teamTasks.teamId, left.teamId), eq(teamTasks.assigneeId, userId)));
    const [app] = await tx
      .update(applications)
      .set({ status: "withdrawn", decisionReason: reason })
      .where(
        and(eq(applications.eventId, eventId), eq(applications.userId, userId), eq(applications.status, "confirmed")),
      )
      .returning();
    const [person] = await tx.select({ name: users.name }).from(users).where(eq(users.id, userId));
    await tx
      .insert(teamRuns)
      .values({ eventId, kind: "manual", note: `${person!.name} etkinlikten ayrıldı. ${reason}`, actorId: actor.id });
    const mates = left
      ? (
          await tx
            .select({ id: teamMembers.userId })
            .from(teamMembers)
            .where(and(eq(teamMembers.teamId, left.teamId), isNull(teamMembers.leftAt)))
        ).map((m) => m.id)
      : [];
    await notify(
      tx,
      [...mates, ...(await membersWith(tx, eventId, ["organizer"]))].filter((x) => x !== actor.id),
      {
        eventId,
        href: `/panel/etkinlikler/${eventId}/takimlar`,
        title: `${person!.name} etkinlikten ayrıldı`,
        body: reason,
      },
    );
    if (
      app &&
      event.trainingStart &&
      event.trainingStart > new Date() &&
      (await loadSettings(tx, eventId)).config.autoInvite
    )
      await fillFromWaitlist(tx, event, app.category, null);
    await audit(tx, {
      actorId: actor.id,
      action: "participant.left",
      entityType: "user",
      entityId: userId,
      eventId,
      data: { reason },
    });
  });
}

export async function listTeams(actor: Actor | null, eventId: string) {
  authorize(actor, "event.member", eventId);
  return teamsWithMembers(db(), eventId);
}
export async function teamsWithMembers(tx: Executor, eventId: string) {
  const rows = await tx
    .select()
    .from(teams)
    .where(eq(teams.eventId, eventId))
    .orderBy(asc(teams.createdAt), asc(teams.name));
  const members = rows.length
    ? await tx
        .select({
          teamId: teamMembers.teamId,
          userId: users.id,
          name: users.name,
          category: teamMembers.category,
          duty: teamMembers.duty,
        })
        .from(teamMembers)
        .innerJoin(users, eq(users.id, teamMembers.userId))
        .where(and(eq(teamMembers.eventId, eventId), isNull(teamMembers.leftAt)))
        .orderBy(desc(teamMembers.category), asc(users.name))
    : [];
  return rows.map((t) => ({ ...t, members: members.filter((m) => m.teamId === t.id) }));
}
export async function teamAdmin(actor: Actor | null, eventId: string) {
  authorize(actor, "team.manage", eventId);
  const [{ teams: rules }, people, list, runs] = await Promise.all([
    loadEventSettings(db(), eventId),
    participants(db(), eventId),
    teamsWithMembers(db(), eventId),
    db()
      .select({
        id: teamRuns.id,
        kind: teamRuns.kind,
        seed: teamRuns.seed,
        result: teamRuns.result,
        note: teamRuns.note,
        createdAt: teamRuns.createdAt,
        actor: users.name,
      })
      .from(teamRuns)
      .innerJoin(users, eq(users.id, teamRuns.actorId))
      .where(eq(teamRuns.eventId, eventId))
      .orderBy(desc(teamRuns.createdAt))
      .limit(50),
  ]);
  const placed = new Set(list.flatMap((t) => t.members.map((m) => m.userId)));
  return {
    rules,
    people,
    teams: list,
    runs,
    unplaced: list.length ? people.filter((p) => !placed.has(p.id)) : [],
    draft: runs[0]?.kind === "draft" ? runs[0] : null,
  };
}

// ───────────── Takım çalışma alanı ─────────────

export async function getTeam(actor: Actor | null, teamId: string) {
  const { team, member } = await teamAccess(actor, teamId);
  const [members, tasks, logs, support] = await Promise.all([
    db()
      .select({ userId: users.id, name: users.name, category: teamMembers.category, duty: teamMembers.duty })
      .from(teamMembers)
      .innerJoin(users, eq(users.id, teamMembers.userId))
      .where(and(eq(teamMembers.teamId, teamId), isNull(teamMembers.leftAt)))
      .orderBy(desc(teamMembers.category), asc(users.name)),
    db()
      .select({
        id: teamTasks.id,
        title: teamTasks.title,
        status: teamTasks.status,
        assigneeId: teamTasks.assigneeId,
        assignee: users.name,
      })
      .from(teamTasks)
      .leftJoin(users, eq(users.id, teamTasks.assigneeId))
      .where(eq(teamTasks.teamId, teamId))
      .orderBy(asc(teamTasks.createdAt)),
    db()
      .select({
        id: devlogs.id,
        body: devlogs.body,
        imageId: devlogs.imageId,
        createdAt: devlogs.createdAt,
        author: users.name,
      })
      .from(devlogs)
      .innerJoin(users, eq(users.id, devlogs.authorId))
      .where(eq(devlogs.teamId, teamId))
      .orderBy(desc(devlogs.createdAt))
      .limit(100),
    supportList(and(eq(supportRequests.teamId, teamId))!),
  ]);
  // Yaratıcı girdileri yalnızca takımın kendisi görür.
  const inputs =
    member && members.length
      ? await db()
          .select({ userId: creativeInputs.userId, values: creativeInputs.values })
          .from(creativeInputs)
          .where(
            and(
              eq(creativeInputs.eventId, team.eventId),
              inArray(
                creativeInputs.userId,
                members.map((m) => m.userId),
              ),
            ),
          )
      : [];
  const { creative } = await loadEventSettings(db(), team.eventId);
  return {
    team,
    member,
    members,
    tasks,
    logs,
    support,
    inputs,
    creativeItems: creative.items,
    canAnswer: can(actor, "support.answer", team.eventId),
  };
}

async function inTeam<T>(
  actor: Actor | null,
  teamId: string,
  work: (tx: Tx, me: Actor, eventId: string) => Promise<T>,
) {
  const access = await requireMember(actor, teamId);
  return db().transaction(async (tx) => {
    await writableEvent(tx, access.team.eventId);
    return work(tx, access.actor, access.team.eventId);
  });
}
export const updateTeam = (actor: Actor | null, teamId: string, input: unknown) => {
  const data = z
    .object({
      name: z.string().trim().min(2, "Takım adını yazın.").max(60),
      bio: z.string().trim().max(1000).default(""),
      repoUrl: githubUrl,
      logoId: z.literal("").or(z.uuid()).optional(),
    })
    .parse(input);
  return inTeam(actor, teamId, async (tx, me, eventId) => {
    const { logoId, ...set } = data;
    if (
      await tx.$count(
        teams,
        and(eq(teams.eventId, eventId), sql`lower(${teams.name}) = lower(${set.name})`, sql`${teams.id} <> ${teamId}`),
      )
    )
      throw new AppError("CONFLICT", "Bu ad başka bir takımda.", { name: "Bu ad başka bir takımda." });
    if (logoId) await attachFile(tx, me, logoId, "image", { scope: "public", eventId, teamId });
    await tx
      .update(teams)
      .set({ ...set, ...(logoId && { logoId }) })
      .where(eq(teams.id, teamId));
  });
};
export const setDuty = (actor: Actor | null, teamId: string, input: unknown) => {
  const { duty } = z.object({ duty: z.string().trim().max(80, "En fazla 80 karakter.") }).parse(input);
  return inTeam(actor, teamId, (tx, me) =>
    tx
      .update(teamMembers)
      .set({ duty })
      .where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, me.id), isNull(teamMembers.leftAt))),
  );
};
const taskFields = z.object({
  title: z.string().trim().min(2, "Görevi yazın.").max(200),
  assigneeId: z
    .literal("")
    .transform(() => null)
    .or(z.uuid()),
  status: z.enum(["todo", "doing", "done"]).default("todo"),
});
async function assertAssignee(tx: Tx, teamId: string, userId: string | null) {
  if (
    userId &&
    !(await tx.$count(
      teamMembers,
      and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId), isNull(teamMembers.leftAt)),
    ))
  )
    throw new AppError("INVALID", "Görev yalnızca takım üyesine verilebilir.");
}
export const saveTask = (actor: Actor | null, teamId: string, taskId: string | null, input: unknown) => {
  const data = taskFields.parse(input);
  return inTeam(actor, teamId, async (tx) => {
    await assertAssignee(tx, teamId, data.assigneeId);
    if (!taskId) return void (await tx.insert(teamTasks).values({ teamId, ...data }));
    const done = await tx
      .update(teamTasks)
      .set(data)
      .where(and(eq(teamTasks.id, taskId), eq(teamTasks.teamId, teamId)))
      .returning();
    if (!done.length) throw new AppError("NOT_FOUND", "Görev bulunamadı.");
  });
};
export const deleteTask = (actor: Actor | null, teamId: string, taskId: string) =>
  inTeam(actor, teamId, async (tx) => {
    if (
      !(
        await tx
          .delete(teamTasks)
          .where(and(eq(teamTasks.id, taskId), eq(teamTasks.teamId, teamId)))
          .returning()
      ).length
    )
      throw new AppError("NOT_FOUND", "Görev bulunamadı.");
  });
export const addDevlog = (actor: Actor | null, teamId: string, input: unknown) => {
  const data = z
    .object({
      body: z.string().trim().min(5, "Ne yaptığınızı yazın.").max(5000),
      imageId: z.literal("").or(z.uuid()).optional(),
    })
    .parse(input);
  return inTeam(actor, teamId, async (tx, me, eventId) => {
    if (data.imageId) await attachFile(tx, me, data.imageId, "image", { scope: "team", eventId, teamId });
    await tx.insert(devlogs).values({ teamId, authorId: me.id, body: data.body, imageId: data.imageId || null });
  });
};

// ───────────── Destek ─────────────

async function supportList(where: NonNullable<ReturnType<typeof and>>) {
  const helper = sql<string | null>`(select name from users where id = ${supportRequests.helperId})`;
  const rows = await db()
    .select({
      id: supportRequests.id,
      teamId: teams.id,
      team: teams.name,
      title: supportRequests.title,
      body: supportRequests.body,
      status: supportRequests.status,
      createdAt: supportRequests.createdAt,
      author: users.name,
      helper,
      helperId: supportRequests.helperId,
    })
    .from(supportRequests)
    .innerJoin(teams, eq(teams.id, supportRequests.teamId))
    .innerJoin(users, eq(users.id, supportRequests.authorId))
    .where(where)
    .orderBy(asc(supportRequests.status), desc(supportRequests.createdAt))
    .limit(200);
  const messages = rows.length
    ? await db()
        .select({
          requestId: supportMessages.requestId,
          body: supportMessages.body,
          author: users.name,
          createdAt: supportMessages.createdAt,
        })
        .from(supportMessages)
        .innerJoin(users, eq(users.id, supportMessages.authorId))
        .where(
          inArray(
            supportMessages.requestId,
            rows.map((r) => r.id),
          ),
        )
        .orderBy(asc(supportMessages.createdAt))
    : [];
  return rows.map((r) => ({ ...r, messages: messages.filter((m) => m.requestId === r.id) }));
}
export async function eventSupport(actor: Actor | null, eventId: string) {
  authorize(actor, "support.answer", eventId);
  return supportList(eq(teams.eventId, eventId) as never);
}
export const openSupport = (actor: Actor | null, teamId: string, input: unknown) => {
  const data = z
    .object({
      title: z.string().trim().min(3, "Konuyu yazın.").max(120),
      body: z.string().trim().min(5, "Sorunu anlatın.").max(2000),
    })
    .parse(input);
  return inTeam(actor, teamId, async (tx, me, eventId) => {
    await tx.insert(supportRequests).values({ teamId, authorId: me.id, ...data });
    await notify(tx, await membersWith(tx, eventId, ["instructor", "assistant"]), {
      eventId,
      href: `/panel/etkinlikler/${eventId}/yarisma`,
      title: `Destek talebi: ${data.title}`,
      body: data.body.slice(0, 140),
    });
  });
};
export async function replySupport(actor: Actor | null, requestId: string, input: unknown) {
  const [row] = z.uuid().safeParse(requestId).success
    ? await db().select().from(supportRequests).where(eq(supportRequests.id, requestId))
    : [];
  if (!row) throw new AppError("NOT_FOUND", "Talep bulunamadı.");
  const { team, member, actor: me } = await teamAccess(actor, row.teamId),
    helper = can(me, "support.answer", team.eventId);
  if (!member && !helper) throw new AppError("FORBIDDEN", "Bu talebe yanıt veremezsiniz.");
  const { body, next } = z
    .object({ body: z.string().trim().max(2000).default(""), next: z.enum(["reply", "claim", "resolve"]) })
    .parse(input);
  if (next === "reply" && !body) throw new AppError("INVALID", "Yanıtı yazın.", { body: "Yanıtı yazın." });
  if (next === "claim" && !helper) throw new AppError("FORBIDDEN", "Talebi yalnızca eğitmenler üstlenebilir.");
  await db().transaction(async (tx) => {
    await writableEvent(tx, team.eventId);
    const [current] = await tx.select().from(supportRequests).where(eq(supportRequests.id, requestId)).for("update");
    if (current!.status === "resolved") throw new AppError("CONFLICT", "Bu talep kapatılmış.");
    if (next === "claim" && current!.helperId && current!.helperId !== me.id)
      throw new AppError("CONFLICT", "Talebi başka bir eğitmen üstlendi.");
    if (body) await tx.insert(supportMessages).values({ requestId, authorId: me.id, body });
    if (next !== "reply")
      await tx
        .update(supportRequests)
        .set(next === "claim" ? { status: "claimed", helperId: me.id } : { status: "resolved", resolvedAt: new Date() })
        .where(eq(supportRequests.id, requestId));
    const mates = (
      await tx
        .select({ id: teamMembers.userId })
        .from(teamMembers)
        .where(and(eq(teamMembers.teamId, team.id), isNull(teamMembers.leftAt)))
    ).map((m) => m.id);
    await notify(
      tx,
      (member ? (current!.helperId ? [current!.helperId] : []) : mates).filter((x) => x !== me.id),
      {
        eventId: team.eventId,
        href: member
          ? `/panel/etkinlikler/${team.eventId}/yarisma`
          : `/panel/etkinlikler/${team.eventId}/takimlar/${team.id}`,
        title:
          next === "claim"
            ? `Talebiniz üstlenildi: ${row.title}`
            : next === "resolve"
              ? `Talep kapatıldı: ${row.title}`
              : `Yeni yanıt: ${row.title}`,
        body: body.slice(0, 140),
      },
    );
  });
}
/** Organizatör ve eğitmenler için takım takım ilerleme. */
export async function progress(actor: Actor | null, eventId: string) {
  authorize(actor, "jam.monitor", eventId);
  const { rows } = await db().execute<{
    id: string;
    name: string;
    members: number;
    tasks: number;
    done: number;
    logs: number;
    last_log: string | null;
    repo: string | null;
    game: string | null;
    versions: number;
    finalized: boolean;
    open_support: number;
  }>(sql`
    select
      t.id,
      t.name,
      (
        select
          count(*)::int
        from
          team_members m
        where
          m.team_id = t.id
          and m.left_at is null
      ) as members,
      (
        select
          count(*)::int
        from
          team_tasks k
        where
          k.team_id = t.id
      ) as tasks,
      (
        select
          count(*)::int
        from
          team_tasks k
        where
          k.team_id = t.id
          and k.status = 'done'
      ) as done,
      (
        select
          count(*)::int
        from
          devlogs d
        where
          d.team_id = t.id
      ) as logs,
      (
        select
          to_char(max(d.created_at) at time zone 'Europe/Istanbul', 'DD.MM HH24:MI')
        from
          devlogs d
        where
          d.team_id = t.id
      ) as last_log,
      t.repo_url as repo,
      g.title as game,
      (
        select
          count(*)::int
        from
          game_versions v
        where
          v.game_id = g.id
      ) as versions,
      g.final_version_id is not null as finalized,
      (
        select
          count(*)::int
        from
          support_requests s
        where
          s.team_id = t.id
          and s.status <> 'resolved'
      ) as open_support
    from
      teams t
      left join games g on g.team_id = t.id
    where
      t.event_id = ${eventId}
    order by
      t.created_at,
      t.name
  `);
  return rows;
}
