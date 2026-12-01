CREATE TABLE "jev_failures" (
	"package_name" text PRIMARY KEY NOT NULL,
	"version" text,
	"attempts" integer DEFAULT 1 NOT NULL,
	"last_error" text,
	"failed_at" timestamp with time zone DEFAULT now() NOT NULL
);
