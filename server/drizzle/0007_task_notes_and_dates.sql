CREATE TABLE `task_note_entries` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`note_id` integer NOT NULL,
	`body` text NOT NULL,
	`deleted_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`note_id`) REFERENCES `task_notes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `task_note_entries_note_id_idx` ON `task_note_entries` (`note_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `task_notes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`task_id` integer NOT NULL,
	`label` text NOT NULL,
	`position` real DEFAULT 0 NOT NULL,
	`deleted_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `task_notes_task_id_idx` ON `task_notes` (`task_id`);--> statement-breakpoint
ALTER TABLE `task_events` ADD `field` text;--> statement-breakpoint
ALTER TABLE `task_events` ADD `from_value` text;--> statement-breakpoint
ALTER TABLE `task_events` ADD `to_value` text;--> statement-breakpoint
-- Each task's old notes text moves into a note labelled "Notes", as its first entry, before
-- the column goes. Nobody knows when the text was written, so the entry gets the time the task
-- was last changed. Empty notes are left out.
INSERT INTO `task_notes` (`task_id`, `label`, `position`, `created_at`, `updated_at`)
SELECT `id`, 'Notes', 1, `updated_at`, `updated_at`
FROM `tasks`
WHERE trim(coalesce(`notes`, '')) <> ''
ORDER BY `id`;
--> statement-breakpoint
INSERT INTO `task_note_entries` (`note_id`, `body`, `created_at`, `updated_at`)
SELECT n.`id`, t.`notes`, t.`updated_at`, t.`updated_at`
FROM `task_notes` n
JOIN `tasks` t ON t.`id` = n.`task_id`
ORDER BY n.`id`;
--> statement-breakpoint
ALTER TABLE `tasks` DROP COLUMN `notes`;