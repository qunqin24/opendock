CREATE TYPE "public"."refresh_run_status" AS ENUM('running', 'done', 'failed', 'cancelled', 'interrupted');--> statement-breakpoint
CREATE TABLE "refresh_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"status" "refresh_run_status" DEFAULT 'running' NOT NULL,
	"trigger" text NOT NULL,
	"step" text,
	"log" text DEFAULT '' NOT NULL,
	"summary" jsonb,
	"error" text,
	"started_by" uuid,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"heartbeat_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "refresh_runs" ADD CONSTRAINT "refresh_runs_started_by_users_id_fk" FOREIGN KEY ("started_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "refresh_runs_started_idx" ON "refresh_runs" USING btree ("started_at");