import { sql } from "drizzle-orm";
import {
  bigserial, boolean, check, index, integer, jsonb, pgEnum, pgTable, text, timestamp, unique, uniqueIndex, uuid,
} from "drizzle-orm/pg-core";
import type { EventTheme } from "@/lib/theme";

const id = () => uuid().primaryKey().defaultRandom();
const at = () => timestamp({ withTimezone: true });
const createdAt = () => at().notNull().defaultNow();

// "Ziyaretçi" bir kayıt değildir: oturumu olmayan herkes ziyaretçidir.
export const roleEnum = pgEnum("role", [
  "admin", "organizer", "instructor", "assistant", "jury", "participant", "applicant",
]);
export const eventStatusEnum = pgEnum("event_status", ["draft", "published", "archived"]);
export const tokenPurposeEnum = pgEnum("token_purpose", ["activation", "password_reset"]);
export const emailStatusEnum = pgEnum("email_status", ["pending", "sending", "sent", "failed"]);

export const users = pgTable("users", {
  id: id(),
  email: text().notNull(),
  name: text().notNull(),
  /** Hesap etkinleştirilene kadar boştur. */
  passwordHash: text(),
  isActive: boolean().notNull().default(true),
  mustChangePassword: boolean().notNull().default(false),
  phone: text(),
  bio: text(),
  githubUrl: text(),
  createdAt: createdAt(),
  updatedAt: createdAt(),
}, (t) => [
  uniqueIndex("users_email_unique").on(sql`lower(${t.email})`),
  index("users_name_idx").on(t.name),
]);

export const sessions = pgTable("sessions", {
  id: id(),
  /** Çerezdeki değerin SHA-256 özeti; veritabanı sızsa da oturum çalınamaz. */
  tokenHash: text().notNull().unique(),
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  userAgent: text(),
  createdAt: createdAt(),
  lastSeenAt: createdAt(),
  expiresAt: at().notNull(),
  revokedAt: at(),
}, (t) => [index("sessions_user_idx").on(t.userId)]);

export const oneTimeTokens = pgTable("one_time_tokens", {
  id: id(),
  tokenHash: text().notNull().unique(),
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  purpose: tokenPurposeEnum().notNull(),
  expiresAt: at().notNull(),
  usedAt: at(),
  createdAt: createdAt(),
}, (t) => [index("one_time_tokens_user_idx").on(t.userId)]);

export const rateLimits = pgTable("rate_limits", {
  key: text().primaryKey(),
  count: integer().notNull(),
  resetAt: at().notNull(),
});

export const events = pgTable("events", {
  id: id(),
  slug: text().notNull().unique(),
  name: text().notNull(),
  year: integer().notNull(),
  summary: text().notNull().default(""),
  description: text().notNull().default(""),
  location: text().notNull().default(""),
  contactEmail: text().notNull().default(""),
  rules: text().notNull().default(""),
  status: eventStatusEnum().notNull().default("draft"),
  applicationStart: at(),
  applicationEnd: at(),
  trainingStart: at(),
  trainingEnd: at(),
  jamStart: at(),
  jamEnd: at(),
  resultsAt: at(),
  programmerQuota: integer().notNull().default(16),
  designerQuota: integer().notNull().default(8),
  /** Temanın kendisi etkinlikte saklanır; yeni etkinlikler eskisini etkileyemez. */
  theme: jsonb().$type<EventTheme>().notNull(),
  copiedFromId: uuid(),
  /** İyimser kilit: iki organizatör aynı anda düzenlerse ikincisi uyarılır. */
  version: integer().notNull().default(1),
  createdAt: createdAt(),
  updatedAt: createdAt(),
}, (t) => [
  index("events_status_year_idx").on(t.status, t.year),
  check("events_quota_check", sql`${t.programmerQuota} >= 0 and ${t.designerQuota} >= 0`),
  check("events_dates_check", sql`
    ${t.applicationStart} < ${t.applicationEnd} and ${t.applicationEnd} <= ${t.trainingStart}
    and ${t.trainingStart} < ${t.trainingEnd} and ${t.trainingEnd} <= ${t.jamStart}
    and ${t.jamStart} < ${t.jamEnd} and ${t.jamEnd} <= ${t.resultsAt}`),
]);

export const roleAssignments = pgTable("role_assignments", {
  id: id(),
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  role: roleEnum().notNull(),
  eventId: uuid().references(() => events.id, { onDelete: "cascade" }),
  createdAt: createdAt(),
}, (t) => [
  unique("role_assignments_unique").on(t.userId, t.role, t.eventId).nullsNotDistinct(),
  index("role_assignments_event_idx").on(t.eventId),
  // Yönetici sistem geneli, diğer bütün roller bir etkinliğe bağlıdır.
  check("role_assignments_scope_check", sql`(${t.role} = 'admin') = (${t.eventId} is null)`),
]);

export const auditLogs = pgTable("audit_logs", {
  id: bigserial({ mode: "number" }).primaryKey(),
  actorId: uuid().references(() => users.id, { onDelete: "restrict" }),
  action: text().notNull(),
  entityType: text().notNull(),
  entityId: text(),
  eventId: uuid(),
  data: jsonb().$type<Record<string, unknown>>().notNull().default({}),
  createdAt: createdAt(),
}, (t) => [
  index("audit_logs_created_idx").on(t.createdAt),
  index("audit_logs_event_idx").on(t.eventId),
]);

export const emailOutbox = pgTable("email_outbox", {
  id: id(),
  recipient: text().notNull(),
  subject: text().notNull(),
  /** Tek kullanımlık bağlantı içerebilir; gönderimden sonra silinir. */
  body: text(),
  status: emailStatusEnum().notNull().default("pending"),
  attempts: integer().notNull().default(0),
  nextAttemptAt: createdAt(),
  lastError: text(),
  sentAt: at(),
  createdAt: createdAt(),
}, (t) => [index("email_outbox_queue_idx").on(t.status, t.nextAttemptAt)]);
