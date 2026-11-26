CREATE TYPE "public"."jev_log_kind" AS ENUM('classify', 'category_request', 'submission');--> statement-breakpoint
CREATE TYPE "public"."submission_status" AS ENUM('accepted', 'rejected', 'review', 'error');--> statement-breakpoint
CREATE TABLE "jev_log" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "jev_log_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"kind" "jev_log_kind" NOT NULL,
	"package_name" text NOT NULL,
	"version" text,
	"run_id" uuid,
	"ref_id" uuid,
	"model" text NOT NULL,
	"prompt_version" integer NOT NULL,
	"request" jsonb NOT NULL,
	"answers" jsonb,
	"outcome" jsonb,
	"input_tokens" integer,
	"output_tokens" integer,
	"cost" real,
	"allowance" real,
	"duration_ms" integer,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "plugin_submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"package_name" text NOT NULL,
	"version" text,
	"status" "submission_status" NOT NULL,
	"plugin_p" real,
	"category" text,
	"category_p" real,
	"manifest_signal" boolean DEFAULT false NOT NULL,
	"record" jsonb NOT NULL,
	"readme" text,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	"decided_by" uuid
);
--> statement-breakpoint
ALTER TABLE "plugin_submissions" ADD CONSTRAINT "plugin_submissions_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "jev_log_created_idx" ON "jev_log" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "jev_log_package_idx" ON "jev_log" USING btree ("package_name");--> statement-breakpoint
CREATE INDEX "jev_log_run_idx" ON "jev_log" USING btree ("run_id");--> statement-breakpoint
CREATE INDEX "plugin_submissions_status_idx" ON "plugin_submissions" USING btree ("status");--> statement-breakpoint
CREATE INDEX "plugin_submissions_package_idx" ON "plugin_submissions" USING btree ("package_name");