import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { can, type Actor } from "@/server/auth/permissions";
import { db, type Executor } from "@/server/db";
import { teamMembers, teams } from "@/server/db/schema";
import { AppError } from "@/server/errors";

export const isTeamMember = async (actor: Actor, teamId: string, tx: Executor = db()) =>
  (await tx.$count(
    teamMembers,
    and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, actor.id), isNull(teamMembers.leftAt)),
  )) > 0;

export async function myTeamId(actor: Actor, eventId: string) {
  const [row] = await db()
    .select({ id: teamMembers.teamId })
    .from(teamMembers)
    .where(and(eq(teamMembers.eventId, eventId), eq(teamMembers.userId, actor.id), isNull(teamMembers.leftAt)));
  return row?.id ?? null;
}
/** Takımı bulur ve kişinin ilişkisini söyler. İlişkisi yoksa takım yok sayılır. */
export async function teamAccess(actor: Actor | null, teamId: string) {
  const [team] = z.uuid().safeParse(teamId).success ? await db().select().from(teams).where(eq(teams.id, teamId)) : [];
  const member = !!actor && !!team && !actor.mustChangePassword && (await isTeamMember(actor, team.id));
  if (!actor || !team || (!member && !can(actor, "jam.monitor", team.eventId)))
    throw new AppError("NOT_FOUND", "Takım bulunamadı.");
  return { team, member, actor };
}
export async function requireMember(actor: Actor | null, teamId: string) {
  const access = await teamAccess(actor, teamId);
  if (!access.member) throw new AppError("FORBIDDEN", "Yalnızca takım üyeleri yapabilir.");
  return access;
}
