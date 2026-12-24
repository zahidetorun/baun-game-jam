import { sql } from "drizzle-orm";
import { boolean, check, index, integer, jsonb, pgEnum, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";
import { at, createdAt, id, roleEnum } from "./columns";
import { events, files, users } from "./schema";

// ───────────── Eğitim ─────────────

export const trainings = pgTable(
  "trainings",
  {
    id: id(),
    eventId: uuid()
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    title: text().notNull(),
    description: text().notNull().default(""),
    location: text().notNull(),
    startsAt: at().notNull(),
    endsAt: at().notNull(),
    countsAttendance: boolean().notNull().default(true),
    cancelledAt: at(),
    cancelReason: text(),
    createdAt: createdAt(),
    updatedAt: createdAt(),
  },
  (t) => [
    index("trainings_event_idx").on(t.eventId, t.startsAt),
    check("trainings_time_check", sql`${t.startsAt} < ${t.endsAt}`),
  ],
);

export const trainingStaff = pgTable(
  "training_staff",
  {
    id: id(),
    trainingId: uuid()
      .notNull()
      .references(() => trainings.id, { onDelete: "cascade" }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    role: roleEnum().notNull(),
  },
  (t) => [
    unique("training_staff_unique").on(t.trainingId, t.userId),
    index("training_staff_user_idx").on(t.userId),
    check("training_staff_role_check", sql`${t.role} in ('instructor', 'assistant')`),
  ],
);

export const materialKindEnum = pgEnum("material_kind", ["note", "link", "file"]);
export const trainingMaterials = pgTable(
  "training_materials",
  {
    id: id(),
    trainingId: uuid()
      .notNull()
      .references(() => trainings.id, { onDelete: "cascade" }),
    authorId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    kind: materialKindEnum().notNull(),
    title: text().notNull(),
    body: text().notNull().default(""),
    url: text(),
    fileId: uuid().references(() => files.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("training_materials_idx").on(t.trainingId)],
);

export const trainingQuestions = pgTable(
  "training_questions",
  {
    id: id(),
    trainingId: uuid()
      .notNull()
      .references(() => trainings.id, { onDelete: "cascade" }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    body: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("training_questions_idx").on(t.trainingId)],
);
export const trainingAnswers = pgTable(
  "training_answers",
  {
    id: id(),
    questionId: uuid()
      .notNull()
      .references(() => trainingQuestions.id, { onDelete: "cascade" }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    body: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("training_answers_idx").on(t.questionId)],
);
export const trainingFeedback = pgTable(
  "training_feedback",
  {
    id: id(),
    trainingId: uuid()
      .notNull()
      .references(() => trainings.id, { onDelete: "cascade" }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    rating: integer().notNull(),
    comment: text().notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [
    unique("training_feedback_unique").on(t.trainingId, t.userId),
    check("training_feedback_check", sql`${t.rating} between 1 and 5`),
  ],
);

// ───────────── Hakediş (tutarlar kuruş) ─────────────

/** En özel tarife geçerlidir: kişi+eğitim, kişi, eğitim, görev. */
export const payRates = pgTable(
  "pay_rates",
  {
    id: id(),
    eventId: uuid()
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    role: roleEnum().notNull(),
    userId: uuid().references(() => users.id, { onDelete: "cascade" }),
    trainingId: uuid().references(() => trainings.id, { onDelete: "cascade" }),
    hourly: integer().notNull(),
    updatedAt: createdAt(),
  },
  (t) => [
    unique("pay_rates_unique").on(t.eventId, t.role, t.userId, t.trainingId).nullsNotDistinct(),
    check("pay_rates_check", sql`${t.hourly} >= 0 and ${t.role} in ('instructor', 'assistant')`),
  ],
);

export const payStatusEnum = pgEnum("pay_status", ["pending", "approved", "paid"]);
export const payEntries = pgTable(
  "pay_entries",
  {
    id: id(),
    trainingId: uuid()
      .notNull()
      .references(() => trainings.id, { onDelete: "restrict" }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    role: roleEnum().notNull(),
    plannedMinutes: integer().notNull(),
    actualMinutes: integer().notNull(),
    status: payStatusEnum().notNull().default("pending"),
    /** Onay anındaki tarife buraya kopyalanır; sonraki tarife değişiklikleri bu satırı etkilemez. */
    hourly: integer(),
    amount: integer(),
    approvedBy: uuid().references(() => users.id, { onDelete: "restrict" }),
    approvedAt: at(),
    paidAt: at(),
    payNote: text(),
    createdAt: createdAt(),
  },
  (t) => [
    unique("pay_entries_unique").on(t.trainingId, t.userId),
    index("pay_entries_user_idx").on(t.userId),
    check("pay_entries_minutes_check", sql`${t.actualMinutes} between 0 and 1440 and ${t.plannedMinutes} > 0`),
    check(
      "pay_entries_status_check",
      sql`
        ${t.status} = 'pending'
        or (
          ${t.hourly} is not null
          and ${t.amount} is not null
          and ${t.approvedAt} is not null
        )
      `,
    ),
    check("pay_entries_paid_check", sql`(${t.status} = 'paid') = (${t.paidAt} is not null)`),
  ],
);
export const payCorrections = pgTable(
  "pay_corrections",
  {
    id: id(),
    entryId: uuid()
      .notNull()
      .references(() => payEntries.id, { onDelete: "restrict" }),
    actorId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    oldMinutes: integer().notNull(),
    newMinutes: integer().notNull(),
    oldAmount: integer().notNull(),
    newAmount: integer().notNull(),
    reason: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("pay_corrections_idx").on(t.entryId)],
);

// ───────────── Yoklama ─────────────

export const attendanceStatusEnum = pgEnum("attendance_status", ["present", "late", "excused", "absent"]);
export const attendanceCodes = pgTable(
  "attendance_codes",
  {
    id: id(),
    trainingId: uuid()
      .notNull()
      .references(() => trainings.id, { onDelete: "cascade" }),
    secret: text().notNull(),
    expiresAt: at().notNull(),
    createdBy: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: createdAt(),
  },
  (t) => [index("attendance_codes_idx").on(t.trainingId)],
);
export const attendance = pgTable(
  "attendance",
  {
    id: id(),
    trainingId: uuid()
      .notNull()
      .references(() => trainings.id, { onDelete: "cascade" }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    status: attendanceStatusEnum().notNull(),
    viaQr: boolean().notNull().default(false),
    note: text().notNull().default(""),
    updatedAt: createdAt(),
  },
  (t) => [unique("attendance_unique").on(t.trainingId, t.userId), index("attendance_user_idx").on(t.userId)],
);
export const attendanceHistory = pgTable(
  "attendance_history",
  {
    id: id(),
    trainingId: uuid()
      .notNull()
      .references(() => trainings.id, { onDelete: "cascade" }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    actorId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    fromStatus: attendanceStatusEnum(),
    toStatus: attendanceStatusEnum().notNull(),
    reason: text().notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [index("attendance_history_idx").on(t.trainingId, t.createdAt)],
);

// ───────────── Yaratıcı girdi ─────────────

export const creativeInputs = pgTable(
  "creative_inputs",
  {
    id: id(),
    eventId: uuid()
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    values: jsonb().$type<Record<string, string>>().notNull(),
    updatedAt: createdAt(),
  },
  (t) => [unique("creative_inputs_unique").on(t.eventId, t.userId)],
);
