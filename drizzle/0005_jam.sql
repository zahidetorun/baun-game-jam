CREATE TYPE "public"."award_kind" AS ENUM('rank', 'criterion', 'votes', 'manual');--> statement-breakpoint
CREATE TYPE "public"."play_status" AS ENUM('none', 'pending', 'ready', 'failed');--> statement-breakpoint
CREATE TYPE "public"."support_status" AS ENUM('open', 'claimed', 'resolved');--> statement-breakpoint
CREATE TYPE "public"."task_status" AS ENUM('todo', 'doing', 'done');--> statement-breakpoint
CREATE TYPE "public"."team_run_kind" AS ENUM('draft', 'applied', 'manual');--> statement-breakpoint
ALTER TYPE "public"."application_status" ADD VALUE 'withdrawn';--> statement-breakpoint
CREATE TABLE "award_winners" (
	"award_id" uuid NOT NULL,
	"game_id" uuid NOT NULL,
	CONSTRAINT "award_winners_award_id_game_id_pk" PRIMARY KEY("award_id","game_id")
);
--> statement-breakpoint
CREATE TABLE "awards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"name" text NOT NULL,
	"prize" text DEFAULT '' NOT NULL,
	"kind" "award_kind" NOT NULL,
	"rank" integer,
	"criterion_id" uuid,
	"game_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "awards_unique" UNIQUE("event_id","name"),
	CONSTRAINT "awards_kind_check" CHECK (("awards"."kind" = 'rank') = ("awards"."rank" is not null) and ("awards"."kind" = 'criterion') = ("awards"."criterion_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "devlogs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"team_id" uuid NOT NULL,
	"author_id" uuid NOT NULL,
	"body" text NOT NULL,
	"image_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "event_results" (
	"event_id" uuid PRIMARY KEY NOT NULL,
	"finalized_by" uuid NOT NULL,
	"finalized_at" timestamp with time zone DEFAULT now() NOT NULL,
	"announced_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "game_results" (
	"game_id" uuid PRIMARY KEY NOT NULL,
	"event_id" uuid NOT NULL,
	"score" double precision NOT NULL,
	"rank" integer NOT NULL,
	"votes" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "game_shots" (
	"game_id" uuid NOT NULL,
	"file_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "game_shots_game_id_file_id_pk" PRIMARY KEY("game_id","file_id")
);
--> statement-breakpoint
CREATE TABLE "game_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"game_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"file_id" uuid,
	"download_url" text,
	"play" "play_status" DEFAULT 'none' NOT NULL,
	"play_info" text,
	"author_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "game_versions_unique" UNIQUE("game_id","number"),
	CONSTRAINT "game_versions_source_check" CHECK ("game_versions"."file_id" is not null or "game_versions"."download_url" is not null)
);
--> statement-breakpoint
CREATE TABLE "games" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"team_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"genre" text NOT NULL,
	"engine" text NOT NULL,
	"technologies" text DEFAULT '' NOT NULL,
	"instructions" text NOT NULL,
	"cover_id" uuid,
	"video_url" text,
	"video_id" uuid,
	"repo_url" text,
	"final_version_id" uuid,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "games_teamId_unique" UNIQUE("team_id"),
	CONSTRAINT "games_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "jam_extensions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"team_id" uuid,
	"minutes" integer NOT NULL,
	"reason" text NOT NULL,
	"actor_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "jam_extensions_check" CHECK ("jam_extensions"."minutes" between 1 and 2880)
);
--> statement-breakpoint
CREATE TABLE "jam_themes" (
	"event_id" uuid PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"reveal_at" timestamp with time zone NOT NULL,
	"announced_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "jury_criteria" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"name" text NOT NULL,
	"min_score" integer NOT NULL,
	"max_score" integer NOT NULL,
	"weight" integer NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "jury_criteria_unique" UNIQUE("event_id","position"),
	CONSTRAINT "jury_criteria_check" CHECK ("jury_criteria"."min_score" >= 0 and "jury_criteria"."min_score" < "jury_criteria"."max_score" and "jury_criteria"."weight" between 1 and 100)
);
--> statement-breakpoint
CREATE TABLE "jury_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"game_id" uuid NOT NULL,
	"jury_id" uuid NOT NULL,
	"feedback" text DEFAULT '' NOT NULL,
	"submitted_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "jury_reviews_unique" UNIQUE("game_id","jury_id")
);
--> statement-breakpoint
CREATE TABLE "jury_scores" (
	"review_id" uuid NOT NULL,
	"criterion_id" uuid NOT NULL,
	"score" integer NOT NULL,
	CONSTRAINT "jury_scores_review_id_criterion_id_pk" PRIMARY KEY("review_id","criterion_id")
);
--> statement-breakpoint
CREATE TABLE "support_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"author_id" uuid NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "support_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"team_id" uuid NOT NULL,
	"author_id" uuid NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"status" "support_status" DEFAULT 'open' NOT NULL,
	"helper_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "team_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"team_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"category" "application_category" NOT NULL,
	"duty" text DEFAULT '' NOT NULL,
	"left_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "team_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"kind" "team_run_kind" NOT NULL,
	"seed" integer,
	"result" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"actor_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "team_tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"team_id" uuid NOT NULL,
	"title" text NOT NULL,
	"assignee_id" uuid,
	"status" "task_status" DEFAULT 'todo' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "teams" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"name" text NOT NULL,
	"bio" text DEFAULT '' NOT NULL,
	"repo_url" text,
	"logo_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "teams_name_unique" UNIQUE("event_id","name"),
	CONSTRAINT "teams_event_unique" UNIQUE("id","event_id")
);
--> statement-breakpoint
CREATE TABLE "vote_links" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"event_id" uuid NOT NULL,
	"game_id" uuid NOT NULL,
	"voter_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "votes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"game_id" uuid NOT NULL,
	"voter_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "votes_unique" UNIQUE("event_id","voter_hash")
);
--> statement-breakpoint
ALTER TABLE "award_winners" ADD CONSTRAINT "award_winners_award_id_awards_id_fk" FOREIGN KEY ("award_id") REFERENCES "public"."awards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "award_winners" ADD CONSTRAINT "award_winners_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "awards" ADD CONSTRAINT "awards_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "awards" ADD CONSTRAINT "awards_criterion_id_jury_criteria_id_fk" FOREIGN KEY ("criterion_id") REFERENCES "public"."jury_criteria"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "awards" ADD CONSTRAINT "awards_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "devlogs" ADD CONSTRAINT "devlogs_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "devlogs" ADD CONSTRAINT "devlogs_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "devlogs" ADD CONSTRAINT "devlogs_image_id_files_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."files"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_results" ADD CONSTRAINT "event_results_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_results" ADD CONSTRAINT "event_results_finalized_by_users_id_fk" FOREIGN KEY ("finalized_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_results" ADD CONSTRAINT "game_results_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_results" ADD CONSTRAINT "game_results_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_shots" ADD CONSTRAINT "game_shots_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_shots" ADD CONSTRAINT "game_shots_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_versions" ADD CONSTRAINT "game_versions_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_versions" ADD CONSTRAINT "game_versions_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."files"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_versions" ADD CONSTRAINT "game_versions_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_cover_id_files_id_fk" FOREIGN KEY ("cover_id") REFERENCES "public"."files"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_video_id_files_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."files"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jam_extensions" ADD CONSTRAINT "jam_extensions_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jam_extensions" ADD CONSTRAINT "jam_extensions_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jam_extensions" ADD CONSTRAINT "jam_extensions_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jam_themes" ADD CONSTRAINT "jam_themes_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jury_criteria" ADD CONSTRAINT "jury_criteria_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jury_reviews" ADD CONSTRAINT "jury_reviews_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jury_reviews" ADD CONSTRAINT "jury_reviews_jury_id_users_id_fk" FOREIGN KEY ("jury_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jury_scores" ADD CONSTRAINT "jury_scores_review_id_jury_reviews_id_fk" FOREIGN KEY ("review_id") REFERENCES "public"."jury_reviews"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jury_scores" ADD CONSTRAINT "jury_scores_criterion_id_jury_criteria_id_fk" FOREIGN KEY ("criterion_id") REFERENCES "public"."jury_criteria"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_messages" ADD CONSTRAINT "support_messages_request_id_support_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."support_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_messages" ADD CONSTRAINT "support_messages_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_requests" ADD CONSTRAINT "support_requests_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_requests" ADD CONSTRAINT "support_requests_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_requests" ADD CONSTRAINT "support_requests_helper_id_users_id_fk" FOREIGN KEY ("helper_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_team_fk" FOREIGN KEY ("team_id","event_id") REFERENCES "public"."teams"("id","event_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_runs" ADD CONSTRAINT "team_runs_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_runs" ADD CONSTRAINT "team_runs_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_tasks" ADD CONSTRAINT "team_tasks_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_tasks" ADD CONSTRAINT "team_tasks_assignee_id_users_id_fk" FOREIGN KEY ("assignee_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teams" ADD CONSTRAINT "teams_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teams" ADD CONSTRAINT "teams_logo_id_files_id_fk" FOREIGN KEY ("logo_id") REFERENCES "public"."files"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vote_links" ADD CONSTRAINT "vote_links_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vote_links" ADD CONSTRAINT "vote_links_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "votes" ADD CONSTRAINT "votes_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "votes" ADD CONSTRAINT "votes_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "devlogs_idx" ON "devlogs" USING btree ("team_id","created_at");--> statement-breakpoint
CREATE INDEX "game_results_idx" ON "game_results" USING btree ("event_id","rank");--> statement-breakpoint
CREATE INDEX "games_event_idx" ON "games" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "jam_extensions_idx" ON "jam_extensions" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "support_messages_idx" ON "support_messages" USING btree ("request_id");--> statement-breakpoint
CREATE INDEX "support_requests_idx" ON "support_requests" USING btree ("team_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "team_members_active_unique" ON "team_members" USING btree ("event_id","user_id") WHERE "team_members"."left_at" is null;--> statement-breakpoint
CREATE INDEX "team_members_team_idx" ON "team_members" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "team_runs_idx" ON "team_runs" USING btree ("event_id","created_at");--> statement-breakpoint
CREATE INDEX "team_tasks_idx" ON "team_tasks" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "votes_game_idx" ON "votes" USING btree ("game_id");--> statement-breakpoint
-- Son tarihten sonra sürüm eklenemez; uygulama kodu atlansa bile geçerlidir.
CREATE FUNCTION game_versions_deadline() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE deadline timestamptz;
BEGIN
  SELECT e.jam_end + make_interval(mins => coalesce((SELECT sum(x.minutes)::int FROM jam_extensions x WHERE x.team_id = g.team_id), 0)) INTO deadline
  FROM games g JOIN events e ON e.id = g.event_id WHERE g.id = NEW.game_id;
  IF deadline IS NULL OR NEW.created_at > deadline OR NEW.created_at > now() + interval '1 minute' THEN RAISE EXCEPTION 'teslim suresi doldu'; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER game_versions_deadline BEFORE INSERT ON game_versions FOR EACH ROW EXECUTE FUNCTION game_versions_deadline();
--> statement-breakpoint
-- Teslim edilmiş sürümün içeriği değişmez; yalnızca oynatma durumu güncellenir.
CREATE FUNCTION game_versions_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.game_id, NEW.number, NEW.notes, NEW.file_id, NEW.download_url, NEW.created_at) IS DISTINCT FROM (OLD.game_id, OLD.number, OLD.notes, OLD.file_id, OLD.download_url, OLD.created_at)
  THEN RAISE EXCEPTION 'teslim edilen surum degistirilemez'; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER game_versions_immutable BEFORE UPDATE ON game_versions FOR EACH ROW EXECUTE FUNCTION game_versions_immutable();
--> statement-breakpoint
-- Onaylanan jüri değerlendirmesi korunur. Organizatörün gerekçeli yeniden açması yalnızca submitted_at alanını boşaltır.
CREATE FUNCTION jury_reviews_protect() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.submitted_at IS NOT NULL AND NOT (NEW.submitted_at IS NULL AND NEW.feedback = OLD.feedback AND current_setting('app.jury_reopen', true) = OLD.id::text)
  THEN RAISE EXCEPTION 'onaylanan degerlendirme degistirilemez'; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER jury_reviews_protect BEFORE UPDATE ON jury_reviews FOR EACH ROW EXECUTE FUNCTION jury_reviews_protect();
--> statement-breakpoint
CREATE FUNCTION jury_scores_protect() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE c jury_criteria%ROWTYPE; locked timestamptz;
BEGIN
  SELECT submitted_at INTO locked FROM jury_reviews WHERE id = coalesce(NEW.review_id, OLD.review_id);
  IF locked IS NOT NULL THEN RAISE EXCEPTION 'onaylanan degerlendirme degistirilemez'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  SELECT * INTO c FROM jury_criteria WHERE id = NEW.criterion_id;
  IF NEW.score NOT BETWEEN c.min_score AND c.max_score THEN RAISE EXCEPTION 'puan aralik disinda'; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER jury_scores_protect BEFORE INSERT OR UPDATE OR DELETE ON jury_scores FOR EACH ROW EXECUTE FUNCTION jury_scores_protect();
--> statement-breakpoint
-- Verilen oy değiştirilemez.
CREATE TRIGGER votes_append_only BEFORE UPDATE ON votes FOR EACH ROW EXECUTE FUNCTION append_only();
