-- Time tracking (#84): the time spent on a task, one row per stretch of work with its own note.
-- A running timer is a row without an end; a task has at most one.
CREATE TABLE `time_entries` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`task_id` integer NOT NULL,
	`started_at` text NOT NULL,
	`ended_at` text,
	`note` text,
	`agent` text,
	`deleted_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "time_entries_ends_after_start" CHECK("time_entries"."ended_at" IS NULL OR "time_entries"."ended_at" >= "time_entries"."started_at")
);
--> statement-breakpoint
CREATE INDEX `time_entries_task_id_idx` ON `time_entries` (`task_id`,`started_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `time_entries_running_idx` ON `time_entries` (`task_id`) WHERE "time_entries"."ended_at" IS NULL AND "time_entries"."deleted_at" IS NULL;