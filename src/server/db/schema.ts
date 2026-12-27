import { sql } from "drizzle-orm";
import {
  bigserial,
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { ApplicationConfig, GithubSummary } from "@/lib/application";
import type { EventSettings } from "@/lib/settings";
import type { EventTheme } from "@/lib/theme";

import { at, categoryEnum, createdAt, id, roleEnum } from "./columns";

export { categoryEnum, roleEnum };
export * from "./schema-camp";
export * from "./schema-jam";
export * from "./schema-community";

export const eventStatusEnum = pgEnum("event_status", ["draft", "published", "archived"]);
export const tokenPurposeEnum = pgEnum("token_purpose", ["activation", "password_reset"]);
export const emailStatusEnum = pgEnum("email_status", ["pending", "sending", "sent", "failed"]);

export const users = pgTable(
  "users",
  {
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
  },
  (t) => [uniqueIndex("users_email_unique").on(sql`lower(${t.email})`), index("users_name_idx").on(t.name)],
);

export const sessions = pgTable(
  "sessions",
  {
    id: id(),
    /** Çerezdeki değerin SHA-256 özeti; veritabanı sızsa da oturum çalınamaz. */
    tokenHash: text().notNull().unique(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    userAgent: text(),
    createdAt: createdAt(),
    lastSeenAt: createdAt(),
    expiresAt: at().notNull(),
    revokedAt: at(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const oneTimeTokens = pgTable(
  "one_time_tokens",
  {
    id: id(),
    tokenHash: text().notNull().unique(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    purpose: tokenPurposeEnum().notNull(),
    expiresAt: at().notNull(),
    usedAt: at(),
    createdAt: createdAt(),
  },
  (t) => [index("one_time_tokens_user_idx").on(t.userId)],
);

/** Doğrulanmamış kayıtlar. Kod doğrulanmadan hesap açılmaz; süresi dolan satırı işçi siler. */
export const signups = pgTable(
  "signups",
  {
    id: id(),
    /** Kaydı başlatan tarayıcının çerezi. Kod tek başına yetmez: başkasının başlattığı kayıt onaylanamaz. */
    tokenHash: text().notNull().unique(),
    email: text().notNull(),
    name: text().notNull(),
    passwordHash: text().notNull(),
    codeHash: text().notNull(),
    attempts: integer().notNull().default(0),
    expiresAt: at().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("signups_expires_idx").on(t.expiresAt)],
);

export const rateLimits = pgTable("rate_limits", {
  key: text().primaryKey(),
  count: integer().notNull(),
  resetAt: at().notNull(),
});

/** İşçi süreci olmayan kurulumda (Vercel) arka plan işlerinin sıradaki çalışma anı. */
export const jobRuns = pgTable("job_runs", {
  name: text().primaryKey(),
  nextRunAt: at().notNull(),
});

export const events = pgTable(
  "events",
  {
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
  },
  (t) => [
    index("events_status_year_idx").on(t.status, t.year),
    check("events_quota_check", sql`${t.programmerQuota} >= 0 and ${t.designerQuota} >= 0`),
    check(
      "events_dates_check",
      sql`
    ${t.applicationStart} < ${t.applicationEnd} and ${t.applicationEnd} <= ${t.trainingStart}
    and ${t.trainingStart} < ${t.trainingEnd} and ${t.trainingEnd} <= ${t.jamStart}
    and ${t.jamStart} < ${t.jamEnd} and ${t.jamEnd} <= ${t.resultsAt}`,
    ),
  ],
);

export const roleAssignments = pgTable(
  "role_assignments",
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: roleEnum().notNull(),
    eventId: uuid().references(() => events.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("role_assignments_unique").on(t.userId, t.role, t.eventId).nullsNotDistinct(),
    index("role_assignments_event_idx").on(t.eventId),
    // Yönetici sistem geneli, diğer bütün roller bir etkinliğe bağlıdır.
    check("role_assignments_scope_check", sql`(${t.role} = 'admin') = (${t.eventId} is null)`),
  ],
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: bigserial({ mode: "number" }).primaryKey(),
    actorId: uuid().references(() => users.id, { onDelete: "restrict" }),
    action: text().notNull(),
    entityType: text().notNull(),
    entityId: text(),
    eventId: uuid(),
    data: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [index("audit_logs_created_idx").on(t.createdAt), index("audit_logs_event_idx").on(t.eventId)],
);

export const emailOutbox = pgTable(
  "email_outbox",
  {
    id: id(),
    recipient: text().notNull(),
    subject: text().notNull(),
    /** Tek kullanımlık bağlantı içerebilir; gönderimden sonra silinir. */
    body: text(),
    status: emailStatusEnum().notNull().default("pending"),
    attempts: integer().notNull().default(0),
    nextAttemptAt: createdAt(),
    lastError: text(),
    /** Aynı hatırlatma iki kez kuyruğa giremez. */
    dedupeKey: text().unique(),
    sentAt: at(),
    createdAt: createdAt(),
  },
  (t) => [index("email_outbox_queue_idx").on(t.status, t.nextAttemptAt)],
);

// ───────────── Başvuru ve seçim ─────────────

export const studentCheckEnum = pgEnum("student_check", ["pending", "verified", "rejected"]);
export const applicationStatusEnum = pgEnum("application_status", [
  "submitted",
  "accepted",
  "confirmed",
  "declined",
  "expired",
  "waitlisted",
  "rejected",
  "withdrawn",
]);

export const faculties = pgTable("faculties", {
  id: id(),
  name: text().notNull().unique(),
  isActive: boolean().notNull().default(true),
});
export const departments = pgTable(
  "departments",
  {
    id: id(),
    facultyId: uuid()
      .notNull()
      .references(() => faculties.id, { onDelete: "restrict" }),
    name: text().notNull(),
    isActive: boolean().notNull().default(true),
  },
  (t) => [unique("departments_unique").on(t.facultyId, t.name)],
);

export const fileKindEnum = pgEnum("file_kind", ["transcript", "image", "video", "document", "game"]);
export const fileScopeEnum = pgEnum("file_scope", ["private", "owner", "team", "event", "public"]);

/** Dosyanın kendisi diskte, web kökünün dışında ve rastgele adla durur. */
export const files = pgTable(
  "files",
  {
    id: id(),
    storageKey: text().notNull().unique(),
    originalName: text().notNull(),
    mime: text().notNull(),
    size: integer().notNull(),
    sha256: text().notNull(),
    kind: fileKindEnum().notNull().default("transcript"),
    /** private: yalnızca özel uç nokta; owner: henüz bir kayda bağlanmadı; team/event/public: bağlandığı yerin görünürlüğü. */
    scope: fileScopeEnum().notNull().default("private"),
    ownerId: uuid().references(() => users.id, { onDelete: "set null" }),
    eventId: uuid().references(() => events.id, { onDelete: "cascade" }),
    teamId: uuid(),
    /** Görsellerin küçük sürümü. */
    thumbKey: text(),
    createdAt: createdAt(),
  },
  (t) => [index("files_owner_idx").on(t.ownerId), index("files_scope_idx").on(t.scope, t.createdAt)],
);

export const applicationSettings = pgTable("application_settings", {
  eventId: uuid()
    .primaryKey()
    .references(() => events.id, { onDelete: "cascade" }),
  config: jsonb().$type<ApplicationConfig>().notNull(),
  updatedAt: createdAt(),
});

export const evaluationCriteria = pgTable(
  "evaluation_criteria",
  {
    id: id(),
    eventId: uuid()
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    name: text().notNull(),
    maxScore: integer().notNull(),
    weight: integer().notNull(),
    position: integer().notNull(),
  },
  (t) => [
    unique("evaluation_criteria_position_unique").on(t.eventId, t.position),
    check("evaluation_criteria_check", sql`${t.maxScore} between 1 and 100 and ${t.weight} between 1 and 100`),
  ],
);

/** E-posta sahipliğini kanıtlayan bağlantı; açılınca kısa ömürlü bir başvuru oturumuna dönüşür. */
export const applicationAccess = pgTable(
  "application_access",
  {
    id: id(),
    eventId: uuid()
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    email: text().notNull(),
    linkHash: text().notNull().unique(),
    linkExpiresAt: at().notNull(),
    usedAt: at(),
    sessionHash: text().unique(),
    sessionExpiresAt: at(),
    createdAt: createdAt(),
  },
  (t) => [index("application_access_email_idx").on(t.eventId, t.email)],
);

export const applications = pgTable(
  "applications",
  {
    id: id(),
    eventId: uuid()
      .notNull()
      .references(() => events.id, { onDelete: "restrict" }),
    email: text().notNull(),
    studentNo: text().notNull(),
    name: text().notNull(),
    phone: text().notNull(),
    departmentId: uuid()
      .notNull()
      .references(() => departments.id, { onDelete: "restrict" }),
    classYear: integer().notNull(),
    gpa: numeric({ precision: 3, scale: 2 }).notNull(),
    category: categoryEnum().notNull(),
    transcriptId: uuid().references(() => files.id, { onDelete: "set null" }),
    githubUrl: text(),
    portfolioUrl: text(),
    experience: text(),
    tools: text(),
    motivation: text(),
    /** Etkinliğe özel soruların yanıtları: soru kimliği → yanıt. */
    answers: jsonb().$type<Record<string, string>>().notNull().default({}),
    consentAt: at().notNull(),
    studentCheck: studentCheckEnum().notNull().default("pending"),
    status: applicationStatusEnum().notNull().default("submitted"),
    waitlistRank: integer(),
    decisionReason: text(),
    decidedAt: at(),
    confirmBy: at(),
    respondedAt: at(),
    /** Dolu ise saklama süresi bitmiş, kişisel alanlar silinmiştir. */
    anonymizedAt: at(),
    userId: uuid().references(() => users.id, { onDelete: "restrict" }),
    createdAt: createdAt(),
    updatedAt: createdAt(),
  },
  (t) => [
    unique("applications_student_unique").on(t.eventId, t.studentNo),
    uniqueIndex("applications_email_unique").on(t.eventId, sql`lower(${t.email})`),
    uniqueIndex("applications_waitlist_unique")
      .on(t.eventId, t.category, t.waitlistRank)
      .where(sql`${t.status} = 'waitlisted'`),
    index("applications_list_idx").on(t.eventId, t.category, t.status),
    index("applications_student_idx").on(t.studentNo),
    index("applications_confirm_idx")
      .on(t.confirmBy)
      .where(sql`${t.status} = 'accepted'`),
    check("applications_gpa_check", sql`${t.gpa} between 0 and 4`),
    check("applications_class_check", sql`${t.classYear} between 1 and 6`),
    check(
      "applications_invite_check",
      sql`${t.status} not in ('accepted', 'confirmed') or (${t.userId} is not null and ${t.confirmBy} is not null)`,
    ),
    check("applications_waitlist_check", sql`(${t.status} = 'waitlisted') = (${t.waitlistRank} is not null)`),
  ],
);

export const reviews = pgTable(
  "reviews",
  {
    id: id(),
    applicationId: uuid()
      .notNull()
      .references(() => applications.id, { onDelete: "cascade" }),
    reviewerId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    /** Yalnızca yazan görür. */
    privateNote: text().notNull().default(""),
    createdAt: createdAt(),
    updatedAt: createdAt(),
  },
  (t) => [unique("reviews_unique").on(t.applicationId, t.reviewerId)],
);

export const reviewScores = pgTable(
  "review_scores",
  {
    reviewId: uuid()
      .notNull()
      .references(() => reviews.id, { onDelete: "cascade" }),
    criterionId: uuid()
      .notNull()
      .references(() => evaluationCriteria.id, { onDelete: "restrict" }),
    score: integer().notNull(),
  },
  (t) => [primaryKey({ columns: [t.reviewId, t.criterionId] }), check("review_scores_check", sql`${t.score} >= 0`)],
);

/** GitHub kapalıyken son bilinen özet gösterilir. */
export const githubCache = pgTable("github_cache", {
  login: text().primaryKey(),
  data: jsonb().$type<GithubSummary>().notNull(),
  fetchedAt: createdAt(),
});

/** Yoklama, takım, jüri gibi bütün kurallar. Eksik bölümler varsayılanla tamamlanır. */
export const eventSettings = pgTable("event_settings", {
  eventId: uuid()
    .primaryKey()
    .references(() => events.id, { onDelete: "cascade" }),
  config: jsonb().$type<Partial<EventSettings>>().notNull().default({}),
  updatedAt: createdAt(),
});

export const emailTemplates = pgTable(
  "email_templates",
  {
    id: id(),
    key: text().notNull(),
    /** Boşsa sistem geneli. */
    eventId: uuid().references(() => events.id, { onDelete: "cascade" }),
    subject: text().notNull(),
    body: text().notNull(),
    updatedAt: createdAt(),
  },
  (t) => [unique("email_templates_unique").on(t.key, t.eventId).nullsNotDistinct()],
);

export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    eventId: uuid().references(() => events.id, { onDelete: "cascade" }),
    title: text().notNull(),
    body: text().notNull().default(""),
    href: text().notNull().default("/panel"),
    dedupeKey: text(),
    readAt: at(),
    createdAt: createdAt(),
  },
  (t) => [
    unique("notifications_dedupe_unique").on(t.userId, t.dedupeKey),
    index("notifications_user_idx").on(t.userId, t.createdAt),
  ],
);
