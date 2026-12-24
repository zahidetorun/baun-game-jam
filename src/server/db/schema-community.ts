import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { at, createdAt, id, roleEnum } from "./columns";
import { events, files, users } from "./schema";
import { awards, taskStatusEnum, teams } from "./schema-jam";

const eventId = () =>
  uuid()
    .notNull()
    .references(() => events.id, { onDelete: "cascade" });
const author = () =>
  uuid()
    .notNull()
    .references(() => users.id, { onDelete: "restrict" });

// ───────────── Etkinlik sayfası içeriği ─────────────

export const assetKindEnum = pgEnum("asset_kind", ["logo", "cover", "background"]);
export const eventAssets = pgTable(
  "event_assets",
  {
    eventId: eventId(),
    kind: assetKindEnum().notNull(),
    fileId: uuid()
      .notNull()
      .references(() => files.id, { onDelete: "restrict" }),
  },
  (t) => [primaryKey({ columns: [t.eventId, t.kind] })],
);
export const eventFaqs = pgTable(
  "event_faqs",
  {
    id: id(),
    eventId: eventId(),
    question: text().notNull(),
    answer: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("event_faqs_idx").on(t.eventId)],
);
export const sponsors = pgTable(
  "sponsors",
  {
    id: id(),
    eventId: eventId(),
    name: text().notNull(),
    tier: text().notNull(),
    url: text(),
    logoId: uuid().references(() => files.id, { onDelete: "set null" }),
    /** Kuruş. Destek tutarları herkese açık sayfada gösterilmez. */
    cash: integer().notNull().default(0),
    inKind: text().notNull().default(""),
    inKindValue: integer().notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    unique("sponsors_unique").on(t.eventId, t.name),
    check("sponsors_check", sql`${t.cash} >= 0 and ${t.inKindValue} >= 0`),
  ],
);

// ───────────── Duyuru ─────────────

export const announcements = pgTable(
  "announcements",
  {
    id: id(),
    eventId: eventId(),
    title: text().notNull(),
    body: text().notNull(),
    roles: roleEnum().array().notNull(),
    publishAt: at().notNull(),
    sendEmail: boolean().notNull().default(false),
    /** Dolu ise dağıtılmıştır. */
    publishedAt: at(),
    authorId: author(),
    createdAt: createdAt(),
  },
  (t) => [index("announcements_idx").on(t.eventId, t.publishAt)],
);

// ───────────── Medya ─────────────

export const albums = pgTable(
  "albums",
  { id: id(), eventId: eventId(), title: text().notNull(), createdAt: createdAt() },
  (t) => [unique("albums_unique").on(t.eventId, t.title)],
);
export const mediaVisibilityEnum = pgEnum("media_visibility", ["public", "event"]);
export const mediaStatusEnum = pgEnum("media_status", ["pending", "visible", "hidden"]);
export const mediaPosts = pgTable(
  "media_posts",
  {
    id: id(),
    eventId: eventId(),
    authorId: author(),
    albumId: uuid().references(() => albums.id, { onDelete: "set null" }),
    fileId: uuid()
      .notNull()
      .unique()
      .references(() => files.id, { onDelete: "cascade" }),
    caption: text().notNull().default(""),
    visibility: mediaVisibilityEnum().notNull(),
    status: mediaStatusEnum().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("media_posts_idx").on(t.eventId, t.status, t.createdAt)],
);
export const mediaLikes = pgTable(
  "media_likes",
  {
    postId: uuid()
      .notNull()
      .references(() => mediaPosts.id, { onDelete: "cascade" }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.postId, t.userId] })],
);
export const mediaComments = pgTable(
  "media_comments",
  {
    id: id(),
    postId: uuid()
      .notNull()
      .references(() => mediaPosts.id, { onDelete: "cascade" }),
    userId: author(),
    body: text().notNull(),
    hidden: boolean().notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("media_comments_idx").on(t.postId)],
);
export const mediaTags = pgTable(
  "media_tags",
  {
    id: id(),
    postId: uuid()
      .notNull()
      .references(() => mediaPosts.id, { onDelete: "cascade" }),
    userId: uuid().references(() => users.id, { onDelete: "cascade" }),
    teamId: uuid().references(() => teams.id, { onDelete: "cascade" }),
  },
  (t) => [
    unique("media_tags_unique").on(t.postId, t.userId, t.teamId).nullsNotDistinct(),
    check("media_tags_check", sql`(${t.userId} is null) <> (${t.teamId} is null)`),
  ],
);
export const mediaReports = pgTable(
  "media_reports",
  {
    id: id(),
    postId: uuid()
      .notNull()
      .references(() => mediaPosts.id, { onDelete: "cascade" }),
    commentId: uuid().references(() => mediaComments.id, { onDelete: "cascade" }),
    userId: author(),
    reason: text().notNull(),
    resolvedAt: at(),
    createdAt: createdAt(),
  },
  (t) => [unique("media_reports_unique").on(t.postId, t.commentId, t.userId).nullsNotDistinct()],
);

// ───────────── Belge ─────────────

export const certificateKindEnum = pgEnum("certificate_kind", [
  "participant",
  "instructor",
  "assistant",
  "jury",
  "award",
]);
export const certificateTemplates = pgTable(
  "certificate_templates",
  {
    eventId: eventId(),
    kind: certificateKindEnum().notNull(),
    title: text().notNull(),
    body: text().notNull(),
    signer: text().notNull().default(""),
    signerTitle: text().notNull().default(""),
  },
  (t) => [primaryKey({ columns: [t.eventId, t.kind] })],
);
/** Basılan metin belgeyle saklanır; ad veya şablon sonradan değişse de belge aynı kalır. */
export type CertificateSnapshot = {
  name: string;
  title: string;
  text: string;
  signer: string;
  signerTitle: string;
  event: string;
};
export const certificates = pgTable(
  "certificates",
  {
    id: id(),
    number: text().notNull().unique(),
    eventId: uuid()
      .notNull()
      .references(() => events.id, { onDelete: "restrict" }),
    userId: author(),
    kind: certificateKindEnum().notNull(),
    awardId: uuid().references(() => awards.id, { onDelete: "restrict" }),
    snapshot: jsonb().$type<CertificateSnapshot>().notNull(),
    issuedAt: createdAt(),
    revokedAt: at(),
    revokeReason: text(),
  },
  (t) => [
    unique("certificates_unique").on(t.eventId, t.userId, t.kind, t.awardId).nullsNotDistinct(),
    index("certificates_user_idx").on(t.userId),
  ],
);

// ───────────── Organizasyon ─────────────

export const budgetKindEnum = pgEnum("budget_kind", ["income", "expense"]);
export const budgetItems = pgTable(
  "budget_items",
  {
    id: id(),
    eventId: eventId(),
    kind: budgetKindEnum().notNull(),
    category: text().notNull(),
    title: text().notNull(),
    amount: integer().notNull(),
    happenedOn: at().notNull(),
    note: text().notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [index("budget_items_idx").on(t.eventId), check("budget_items_check", sql`${t.amount} > 0`)],
);
export const equipmentStatusEnum = pgEnum("equipment_status", ["available", "assigned", "broken"]);
export const equipment = pgTable(
  "equipment",
  {
    id: id(),
    eventId: eventId(),
    name: text().notNull(),
    serial: text().notNull(),
    status: equipmentStatusEnum().notNull().default("available"),
    teamId: uuid().references(() => teams.id, { onDelete: "set null" }),
    note: text().notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [unique("equipment_serial_unique").on(t.eventId, t.serial)],
);
export const workspaces = pgTable(
  "workspaces",
  {
    id: id(),
    eventId: eventId(),
    name: text().notNull(),
    capacity: integer().notNull(),
    teamId: uuid().references(() => teams.id, { onDelete: "set null" }),
    note: text().notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [
    unique("workspaces_unique").on(t.eventId, t.name),
    unique("workspaces_team_unique").on(t.teamId),
    check("workspaces_check", sql`${t.capacity} > 0`),
  ],
);
export const meals = pgTable(
  "meals",
  {
    id: id(),
    eventId: eventId(),
    title: text().notNull(),
    servedAt: at().notNull(),
    headcount: integer().notNull(),
    cost: integer().notNull().default(0),
    note: text().notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [
    index("meals_idx").on(t.eventId, t.servedAt),
    check("meals_check", sql`${t.headcount} > 0 and ${t.cost} >= 0`),
  ],
);
export const orgTasks = pgTable(
  "org_tasks",
  {
    id: id(),
    eventId: eventId(),
    title: text().notNull(),
    assigneeId: uuid().references(() => users.id, { onDelete: "set null" }),
    dueAt: at(),
    status: taskStatusEnum().notNull().default("todo"),
    note: text().notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [index("org_tasks_idx").on(t.eventId, t.status)],
);
