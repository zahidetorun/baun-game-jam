import { sql } from "drizzle-orm";
import { expect } from "vitest";
import type { Role } from "@/lib/roles";
import { DEFAULT_THEME } from "@/lib/theme";
import { hashPassword } from "@/server/auth/crypto";
import { db } from "@/server/db";
import { events, roleAssignments, users } from "@/server/db/schema";
import { login, resolveSession } from "@/server/modules/auth";

export const PASSWORD = "uzun-bir-parola-7";
const passwordHash = hashPassword(PASSWORD);
let n = 0;

export const resetDb = () => db().execute(sql`truncate audit_logs, email_outbox, rate_limits, role_assignments, one_time_tokens, sessions, events, users cascade`);

export async function makeUser(...roles: [Role, string | null][]) {
  const email = `kisi${++n}@jam.test`;
  const [user] = await db().insert(users).values({ email, name: `Kişi ${n}`, passwordHash: await passwordHash }).returning();
  if (roles.length) await db().insert(roleAssignments).values(roles.map(([role, eventId]) => ({ userId: user!.id, role, eventId })));
  return user!;
}
export async function signIn(email: string, password = PASSWORD) {
  const { token } = await login({ email, password }, { ip: null, userAgent: "test" });
  return { token, actor: (await resolveSession(token))! };
}
export const actorWith = async (...roles: [Role, string | null][]) => (await signIn((await makeUser(...roles)).email)).actor;

export async function makeEvent(set: Partial<typeof events.$inferInsert> = {}) {
  const [event] = await db().insert(events).values({ slug: `etkinlik-${++n}`, name: "Deneme Jam", year: 2030, theme: DEFAULT_THEME, ...set }).returning();
  return event!;
}
export const form = (set: Record<string, unknown> = {}) => ({
  name: "Deneme Jam", slug: `form-${++n}`, year: "2030", summary: "Kısa", description: "Uzun", location: "Kampüs", contactEmail: "a@jam.test", rules: "",
  applicationStart: "2030-01-01T09:00", applicationEnd: "2030-01-20T18:00", trainingStart: "2030-02-01T09:00", trainingEnd: "2030-02-10T18:00",
  jamStart: "2030-02-12T09:00", jamEnd: "2030-02-14T09:00", resultsAt: "2030-02-15T18:00", programmerQuota: "16", designerQuota: "8", ...set,
});
export const expectCode = (p: Promise<unknown>, code: string) => expect(p).rejects.toMatchObject({ code });
