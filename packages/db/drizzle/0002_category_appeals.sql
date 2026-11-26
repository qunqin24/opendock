CREATE TYPE "public"."appeal_status" AS ENUM('accepted', 'rejected', 'review', 'error');--> statement-breakpoint
CREATE TABLE "category_appeals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"package_name" text NOT NULL,
	"current_category" text NOT NULL,
	"requested_category" text NOT NULL,
	"reason" text NOT NULL,
	"status" "appeal_status" NOT NULL,
	"requested_p" real,
	"current_p" real,
	"jev_category" text,
	"jev_category_p" real,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	"decided_by" uuid
);
--> statement-breakpoint
ALTER TABLE "category_appeals" ADD CONSTRAINT "category_appeals_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "category_appeals_status_idx" ON "category_appeals" USING btree ("status");--> statement-breakpoint
CREATE INDEX "category_appeals_package_idx" ON "category_appeals" USING btree ("package_name");