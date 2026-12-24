import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  doublePrecision,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { at, categoryEnum, createdAt, id } from "./columns";
import { events, files, users } from "./schema";

// ───────────── Takım ─────────────

export const teams = pgTable(
  "teams",
  {
    id: id(),
    eventId: uuid()
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    name: text().notNull(),
    bio: text().notNull().default(""),
    repoUrl: text(),
    logoId: uuid().references(() => files.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [unique("teams_name_unique").on(t.eventId, t.name), unique("teams_event_unique").on(t.id, t.eventId)],
);

export const teamMembers = pgTable(
  "team_members",
  {
    id: id(),
    teamId: uuid().notNull(),
    eventId: uuid().notNull(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    category: categoryEnum().notNull(),
    /** Oyundaki görevi, örneğin "Oynanış programlama". */
    duty: text().notNull().default(""),
    leftAt: at(),
    createdAt: createdAt(),
  },
  (t) => [
    // Üye, takımın etkinliğinden farklı bir etkinliğe yazılamaz.
    foreignKey({
      columns: [t.teamId, t.eventId],
      foreignColumns: [teams.id, teams.eventId],
      name: "team_members_team_fk",
    }).onDelete("cascade"),
    uniqueIndex("team_members_active_unique")
      .on(t.eventId, t.userId)
      .where(sql`${t.leftAt} is null`),
    index("team_members_team_idx").on(t.teamId),
  ],
);

export type TeamDraft = {
  name: string;
  members: { userId: string; name: string; category: "programmer" | "designer" }[];
};
export const teamRunKindEnum = pgEnum("team_run_kind", ["draft", "applied", "manual"]);
/** Oluşturma geçmişi: her deneme, uygulama ve elle değişiklik. */
export const teamRuns = pgTable(
  "team_runs",
  {
    id: id(),
    eventId: uuid()
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    kind: teamRunKindEnum().notNull(),
    seed: integer(),
    result: jsonb().$type<TeamDraft[]>().notNull().default([]),
    note: text().notNull().default(""),
    actorId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: createdAt(),
  },
  (t) => [index("team_runs_idx").on(t.eventId, t.createdAt)],
);

export const taskStatusEnum = pgEnum("task_status", ["todo", "doing", "done"]);
export const teamTasks = pgTable(
  "team_tasks",
  {
    id: id(),
    teamId: uuid()
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    title: text().notNull(),
    assigneeId: uuid().references(() => users.id, { onDelete: "set null" }),
    status: taskStatusEnum().notNull().default("todo"),
    createdAt: createdAt(),
  },
  (t) => [index("team_tasks_idx").on(t.teamId)],
);
export const devlogs = pgTable(
  "devlogs",
  {
    id: id(),
    teamId: uuid()
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    authorId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    body: text().notNull(),
    imageId: uuid().references(() => files.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("devlogs_idx").on(t.teamId, t.createdAt)],
);

export const supportStatusEnum = pgEnum("support_status", ["open", "claimed", "resolved"]);
export const supportRequests = pgTable(
  "support_requests",
  {
    id: id(),
    teamId: uuid()
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    authorId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    title: text().notNull(),
    body: text().notNull(),
    status: supportStatusEnum().notNull().default("open"),
    helperId: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    resolvedAt: at(),
  },
  (t) => [index("support_requests_idx").on(t.teamId, t.status)],
);
export const supportMessages = pgTable(
  "support_messages",
  {
    id: id(),
    requestId: uuid()
      .notNull()
      .references(() => supportRequests.id, { onDelete: "cascade" }),
    authorId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    body: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("support_messages_idx").on(t.requestId)],
);

// ───────────── Yarışma ─────────────

/** Ayrı tabloda durur; etkinliği okuyan hiçbir sorgu temayı yanlışlıkla getiremez. */
export const jamThemes = pgTable("jam_themes", {
  eventId: uuid()
    .primaryKey()
    .references(() => events.id, { onDelete: "cascade" }),
  title: text().notNull(),
  description: text().notNull().default(""),
  revealAt: at().notNull(),
  announcedAt: at(),
});
export const jamExtensions = pgTable(
  "jam_extensions",
  {
    id: id(),
    eventId: uuid()
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    /** Boşsa bütün takımlar. */
    teamId: uuid().references(() => teams.id, { onDelete: "cascade" }),
    minutes: integer().notNull(),
    reason: text().notNull(),
    actorId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: createdAt(),
  },
  (t) => [
    index("jam_extensions_idx").on(t.eventId),
    check("jam_extensions_check", sql`${t.minutes} between 1 and 2880`),
  ],
);

export const games = pgTable(
  "games",
  {
    id: id(),
    teamId: uuid()
      .notNull()
      .unique()
      .references(() => teams.id, { onDelete: "restrict" }),
    eventId: uuid()
      .notNull()
      .references(() => events.id, { onDelete: "restrict" }),
    slug: text().notNull().unique(),
    title: text().notNull(),
    description: text().notNull(),
    genre: text().notNull(),
    engine: text().notNull(),
    technologies: text().notNull().default(""),
    instructions: text().notNull(),
    coverId: uuid().references(() => files.id, { onDelete: "set null" }),
    videoUrl: text(),
    videoId: uuid().references(() => files.id, { onDelete: "set null" }),
    repoUrl: text(),
    finalVersionId: uuid(),
    publishedAt: at(),
    createdAt: createdAt(),
    updatedAt: createdAt(),
  },
  (t) => [index("games_event_idx").on(t.eventId)],
);
export const gameShots = pgTable(
  "game_shots",
  {
    gameId: uuid()
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    fileId: uuid()
      .notNull()
      .references(() => files.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.gameId, t.fileId] })],
);
export const playStatusEnum = pgEnum("play_status", ["none", "pending", "ready", "failed"]);
export const gameVersions = pgTable(
  "game_versions",
  {
    id: id(),
    gameId: uuid()
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    number: integer().notNull(),
    notes: text().notNull().default(""),
    fileId: uuid().references(() => files.id, { onDelete: "restrict" }),
    downloadUrl: text(),
    play: playStatusEnum().notNull().default("none"),
    /** Hazırsa index.html yolu, hatalıysa nedeni. */
    playInfo: text(),
    authorId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("game_versions_unique").on(t.gameId, t.number),
    check("game_versions_source_check", sql`${t.fileId} is not null or ${t.downloadUrl} is not null`),
  ],
);

// ───────────── Jüri ─────────────

export const juryCriteria = pgTable(
  "jury_criteria",
  {
    id: id(),
    eventId: uuid()
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    name: text().notNull(),
    minScore: integer().notNull(),
    maxScore: integer().notNull(),
    weight: integer().notNull(),
    position: integer().notNull(),
  },
  (t) => [
    unique("jury_criteria_unique").on(t.eventId, t.position),
    check(
      "jury_criteria_check",
      sql`${t.minScore} >= 0 and ${t.minScore} < ${t.maxScore} and ${t.weight} between 1 and 100`,
    ),
  ],
);
export const juryReviews = pgTable(
  "jury_reviews",
  {
    id: id(),
    gameId: uuid()
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    juryId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    feedback: text().notNull().default(""),
    /** Dolu ise onaylanmıştır ve değişmez. */
    submittedAt: at(),
    updatedAt: createdAt(),
  },
  (t) => [unique("jury_reviews_unique").on(t.gameId, t.juryId)],
);
export const juryScores = pgTable(
  "jury_scores",
  {
    reviewId: uuid()
      .notNull()
      .references(() => juryReviews.id, { onDelete: "cascade" }),
    criterionId: uuid()
      .notNull()
      .references(() => juryCriteria.id, { onDelete: "restrict" }),
    score: integer().notNull(),
  },
  (t) => [primaryKey({ columns: [t.reviewId, t.criterionId] })],
);

export const awardKindEnum = pgEnum("award_kind", ["rank", "criterion", "votes", "manual"]);
export const awards = pgTable(
  "awards",
  {
    id: id(),
    eventId: uuid()
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    name: text().notNull(),
    prize: text().notNull().default(""),
    kind: awardKindEnum().notNull(),
    rank: integer(),
    criterionId: uuid().references(() => juryCriteria.id, { onDelete: "cascade" }),
    gameId: uuid().references(() => games.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("awards_unique").on(t.eventId, t.name),
    check(
      "awards_kind_check",
      sql`
        (${t.kind} = 'rank') = (${t.rank} is not null)
        and (${t.kind} = 'criterion') = (${t.criterionId} is not null)
      `,
    ),
  ],
);
export const awardWinners = pgTable(
  "award_winners",
  {
    awardId: uuid()
      .notNull()
      .references(() => awards.id, { onDelete: "cascade" }),
    gameId: uuid()
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.awardId, t.gameId] })],
);
/** Kesinleştirme anındaki puanların kopyası. */
export const gameResults = pgTable(
  "game_results",
  {
    gameId: uuid()
      .primaryKey()
      .references(() => games.id, { onDelete: "cascade" }),
    eventId: uuid()
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    score: doublePrecision().notNull(),
    rank: integer().notNull(),
    votes: integer().notNull(),
  },
  (t) => [index("game_results_idx").on(t.eventId, t.rank)],
);
export const eventResults = pgTable("event_results", {
  eventId: uuid()
    .primaryKey()
    .references(() => events.id, { onDelete: "cascade" }),
  finalizedBy: uuid()
    .notNull()
    .references(() => users.id, { onDelete: "restrict" }),
  finalizedAt: createdAt(),
  announcedAt: at(),
});

/** Oy veren kişi e-postasının gizli anahtarlı özetiyle tutulur; kimin kime oy verdiği okunamaz. */
export const votes = pgTable(
  "votes",
  {
    id: id(),
    eventId: uuid()
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    gameId: uuid()
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    voterHash: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [unique("votes_unique").on(t.eventId, t.voterHash), index("votes_game_idx").on(t.gameId)],
);
export const voteLinks = pgTable("vote_links", {
  tokenHash: text().primaryKey(),
  eventId: uuid()
    .notNull()
    .references(() => events.id, { onDelete: "cascade" }),
  gameId: uuid()
    .notNull()
    .references(() => games.id, { onDelete: "cascade" }),
  voterHash: text().notNull(),
  expiresAt: at().notNull(),
  used: boolean().notNull().default(false),
});
