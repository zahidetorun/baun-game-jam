CREATE TYPE "public"."application_status" AS ENUM('submitted', 'accepted', 'confirmed', 'declined', 'expired', 'waitlisted', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."application_category" AS ENUM('programmer', 'designer');--> statement-breakpoint
CREATE TYPE "public"."student_check" AS ENUM('pending', 'verified', 'rejected');--> statement-breakpoint
CREATE TABLE "application_access" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"email" text NOT NULL,
	"link_hash" text NOT NULL,
	"link_expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"session_hash" text,
	"session_expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "application_access_linkHash_unique" UNIQUE("link_hash"),
	CONSTRAINT "application_access_sessionHash_unique" UNIQUE("session_hash")
);
--> statement-breakpoint
CREATE TABLE "application_settings" (
	"event_id" uuid PRIMARY KEY NOT NULL,
	"config" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "applications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"email" text NOT NULL,
	"student_no" text NOT NULL,
	"name" text NOT NULL,
	"phone" text NOT NULL,
	"department_id" uuid NOT NULL,
	"class_year" integer NOT NULL,
	"gpa" numeric(3, 2) NOT NULL,
	"category" "application_category" NOT NULL,
	"transcript_id" uuid,
	"github_url" text,
	"portfolio_url" text,
	"experience" text,
	"tools" text,
	"motivation" text,
	"answers" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"consent_at" timestamp with time zone NOT NULL,
	"student_check" "student_check" DEFAULT 'pending' NOT NULL,
	"status" "application_status" DEFAULT 'submitted' NOT NULL,
	"waitlist_rank" integer,
	"decision_reason" text,
	"decided_at" timestamp with time zone,
	"confirm_by" timestamp with time zone,
	"responded_at" timestamp with time zone,
	"user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "applications_student_unique" UNIQUE("event_id","student_no"),
	CONSTRAINT "applications_gpa_check" CHECK ("applications"."gpa" between 0 and 4),
	CONSTRAINT "applications_class_check" CHECK ("applications"."class_year" between 1 and 6),
	CONSTRAINT "applications_invite_check" CHECK ("applications"."status" not in ('accepted', 'confirmed') or ("applications"."user_id" is not null and "applications"."confirm_by" is not null)),
	CONSTRAINT "applications_waitlist_check" CHECK (("applications"."status" = 'waitlisted') = ("applications"."waitlist_rank" is not null))
);
--> statement-breakpoint
CREATE TABLE "departments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"faculty_id" uuid NOT NULL,
	"name" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "departments_unique" UNIQUE("faculty_id","name")
);
--> statement-breakpoint
CREATE TABLE "evaluation_criteria" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"name" text NOT NULL,
	"max_score" integer NOT NULL,
	"weight" integer NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "evaluation_criteria_position_unique" UNIQUE("event_id","position"),
	CONSTRAINT "evaluation_criteria_check" CHECK ("evaluation_criteria"."max_score" between 1 and 100 and "evaluation_criteria"."weight" between 1 and 100)
);
--> statement-breakpoint
CREATE TABLE "faculties" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "faculties_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"storage_key" text NOT NULL,
	"original_name" text NOT NULL,
	"mime" text NOT NULL,
	"size" integer NOT NULL,
	"sha256" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "files_storageKey_unique" UNIQUE("storage_key")
);
--> statement-breakpoint
CREATE TABLE "github_cache" (
	"login" text PRIMARY KEY NOT NULL,
	"data" jsonb NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "review_scores" (
	"review_id" uuid NOT NULL,
	"criterion_id" uuid NOT NULL,
	"score" integer NOT NULL,
	CONSTRAINT "review_scores_review_id_criterion_id_pk" PRIMARY KEY("review_id","criterion_id"),
	CONSTRAINT "review_scores_check" CHECK ("review_scores"."score" >= 0)
);
--> statement-breakpoint
CREATE TABLE "reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"application_id" uuid NOT NULL,
	"reviewer_id" uuid NOT NULL,
	"private_note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reviews_unique" UNIQUE("application_id","reviewer_id")
);
--> statement-breakpoint
ALTER TABLE "application_access" ADD CONSTRAINT "application_access_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application_settings" ADD CONSTRAINT "application_settings_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_transcript_id_files_id_fk" FOREIGN KEY ("transcript_id") REFERENCES "public"."files"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "departments" ADD CONSTRAINT "departments_faculty_id_faculties_id_fk" FOREIGN KEY ("faculty_id") REFERENCES "public"."faculties"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluation_criteria" ADD CONSTRAINT "evaluation_criteria_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_scores" ADD CONSTRAINT "review_scores_review_id_reviews_id_fk" FOREIGN KEY ("review_id") REFERENCES "public"."reviews"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_scores" ADD CONSTRAINT "review_scores_criterion_id_evaluation_criteria_id_fk" FOREIGN KEY ("criterion_id") REFERENCES "public"."evaluation_criteria"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_reviewer_id_users_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "application_access_email_idx" ON "application_access" USING btree ("event_id","email");--> statement-breakpoint
CREATE UNIQUE INDEX "applications_email_unique" ON "applications" USING btree ("event_id",lower("email"));--> statement-breakpoint
CREATE UNIQUE INDEX "applications_waitlist_unique" ON "applications" USING btree ("event_id","category","waitlist_rank") WHERE "applications"."status" = 'waitlisted';--> statement-breakpoint
CREATE INDEX "applications_list_idx" ON "applications" USING btree ("event_id","category","status");--> statement-breakpoint
CREATE INDEX "applications_student_idx" ON "applications" USING btree ("student_no");--> statement-breakpoint
CREATE INDEX "applications_confirm_idx" ON "applications" USING btree ("confirm_by") WHERE "applications"."status" = 'accepted';--> statement-breakpoint
-- Önceki sürümde açılan etkinliklere varsayılan başvuru ayarları.
INSERT INTO "application_settings" ("event_id", "config")
SELECT "id", '{"emailDomains":["ogr.balikesir.edu.tr"],"studentNoFromEmail":true,"fields":{"githubUrl":"optional","portfolioUrl":"optional","experience":"optional","tools":"optional","motivation":"optional"},"questions":[],"priorityYears":[2,3],"priorityBonus":10,"reapplicantBonus":5,"minReviews":1,"confirmHours":72,"autoInvite":true,"transcriptRetentionDays":180}'::jsonb FROM "events";
--> statement-breakpoint
INSERT INTO "evaluation_criteria" ("event_id", "name", "max_score", "weight", "position")
SELECT e."id", c.name, 10, c.weight, c.position FROM "events" e CROSS JOIN (VALUES ('Teknik yeterlilik', 40, 0), ('Portfolyo ve projeler', 35, 1), ('Motivasyon', 25, 2)) AS c(name, weight, position);
