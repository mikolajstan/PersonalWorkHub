-- My day: the tasks picked for today. A task stays on it from day to day until it is done or
-- cancelled, or taken off. A row covers the days from added_on up to, not including, removed_on.
CREATE TABLE `my_day_entries` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`task_id` integer NOT NULL,
	`added_on` text NOT NULL,
	`removed_on` text,
	`position` real DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "my_day_entries_added_on_format" CHECK("my_day_entries"."added_on" GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
	CONSTRAINT "my_day_entries_removed_after_added" CHECK("my_day_entries"."removed_on" IS NULL OR "my_day_entries"."removed_on" > "my_day_entries"."added_on")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `my_day_entries_active_idx` ON `my_day_entries` (`task_id`) WHERE "my_day_entries"."removed_on" IS NULL;--> statement-breakpoint
CREATE INDEX `my_day_entries_task_id_idx` ON `my_day_entries` (`task_id`,`added_on`);