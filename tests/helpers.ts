import { eq, sql } from "drizzle-orm";
import { expect } from "vitest";
import { DEFAULT_CONFIG, type ApplicationConfig } from "@/lib/application";
import type { Role } from "@/lib/roles";
import { DEFAULT_THEME } from "@/lib/theme";
import { hashPassword } from "@/server/auth/crypto";
import { db } from "@/server/db";
import { applications, applicationSettings, departments, events, faculties, roleAssignments, users } from "@/server/db/schema";
import { initSettings } from "@/server/modules/application-settings";
import { login, resolveSession } from "@/server/modules/auth";

export const PASSWORD = "uzun-bir-parola-7";
const passwordHash = hashPassword(PASSWORD);
let n = 0;

export const resetDb = () => db().execute(sql`truncate pay_corrections, pay_entries, attendance_history, trainings, notifications, email_templates, creative_inputs, event_settings, github_cache, reviews, applications, application_access, application_settings, evaluation_criteria, departments, faculties, files, audit_logs, email_outbox, rate_limits, role_assignments, one_time_tokens, sessions, events, users cascade`);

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
  await initSettings(db(), event!.id);
  return event!;
}
const H = 3600_000;
/** Başvurusu açık ya da kapanmış, yayında bir etkinlik. */
export function makePublished(open: boolean, set: Partial<typeof events.$inferInsert> = {}, config: Partial<ApplicationConfig> = {}) {
  const t = (h: number) => new Date(Date.now() + h * H), end = open ? 24 : -1;
  return makeEvent({ status: "published", applicationStart: t(-48), applicationEnd: t(end), trainingStart: t(end + 240), trainingEnd: t(end + 300), jamStart: t(end + 310), jamEnd: t(end + 350), resultsAt: t(end + 360), ...set })
    .then(async (event) => { await db().update(applicationSettings).set({ config: { ...DEFAULT_CONFIG, ...config } }).where(eq(applicationSettings.eventId, event.id)); return event; });
}
export async function makeDepartment() {
  const [f] = await db().insert(faculties).values({ name: `Fakülte ${++n}` }).returning();
  return (await db().insert(departments).values({ facultyId: f!.id, name: "Bölüm" }).returning())[0]!;
}
export async function makeApplication(eventId: string, set: Partial<typeof applications.$inferInsert> = {}) {
  const studentNo = String(202300000000 + ++n);
  const [row] = await db().insert(applications).values({
    eventId, studentNo, email: `${studentNo}@ogr.balikesir.edu.tr`, name: `Aday ${n}`, phone: "+905550000000", departmentId: set.departmentId ?? (await makeDepartment()).id,
    classYear: 4, gpa: "3.00", category: "programmer", consentAt: new Date(), studentCheck: "verified", ...set,
  }).returning();
  return row!;
}
export const form = (set: Record<string, unknown> = {}) => ({
  name: "Deneme Jam", slug: `form-${++n}`, year: "2030", summary: "Kısa", description: "Uzun", location: "Kampüs", contactEmail: "a@jam.test", rules: "",
  applicationStart: "2030-01-01T09:00", applicationEnd: "2030-01-20T18:00", trainingStart: "2030-02-01T09:00", trainingEnd: "2030-02-10T18:00",
  jamStart: "2030-02-12T09:00", jamEnd: "2030-02-14T09:00", resultsAt: "2030-02-15T18:00", programmerQuota: "16", designerQuota: "8", ...set,
});
export const expectCode = (p: Promise<unknown>, code: string) => expect(p).rejects.toMatchObject({ code });

const iso = (d: Date) => new Date(d.getTime() + 3 * H).toISOString().slice(0, 16);
/** offset: saat cinsinden, şimdiye göre başlangıç. */
export const trainingForm = (offset: number, staff: string[] = [], set: Record<string, unknown> = {}) => ({
  title: "Unity'ye giriş", description: "", location: "Lab 2", startsAt: iso(new Date(Date.now() + offset * H)), endsAt: iso(new Date(Date.now() + (offset + 2) * H)), countsAttendance: true, staff, ...set,
});
