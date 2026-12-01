-- Older rows left 'running' by a crashed server would block the index.
UPDATE "refresh_runs" SET "status" = 'interrupted', "finished_at" = now() WHERE "status" = 'running' AND "id" <> (SELECT "id" FROM "refresh_runs" WHERE "status" = 'running' ORDER BY "started_at" DESC LIMIT 1);--> statement-breakpoint
CREATE UNIQUE INDEX "refresh_runs_one_running_idx" ON "refresh_runs" USING btree ("status") WHERE "refresh_runs"."status" = 'running';
