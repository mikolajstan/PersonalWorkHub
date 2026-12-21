-- How many days of database backups to keep becomes a setting, 14 at first.
-- SQLite can't add a CHECK to an existing column, so the one-row settings table is rebuilt.
-- Foreign key checks are off while migrating (see migrateDatabase in src/db/index.ts).
CREATE TABLE `__new_settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`stuck_after_days` integer DEFAULT 14 NOT NULL,
	`log_retention_days` integer DEFAULT 14 NOT NULL,
	`backup_retention_days` integer DEFAULT 14 NOT NULL,
	`terminal_enabled` integer DEFAULT true NOT NULL,
	`agent_guidelines` text,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	CONSTRAINT "settings_single_row" CHECK("__new_settings"."id" = 1),
	CONSTRAINT "settings_stuck_after_days_range" CHECK("__new_settings"."stuck_after_days" BETWEEN 1 AND 365),
	CONSTRAINT "settings_log_retention_days_range" CHECK("__new_settings"."log_retention_days" BETWEEN 1 AND 365),
	CONSTRAINT "settings_backup_retention_days_range" CHECK("__new_settings"."backup_retention_days" BETWEEN 1 AND 365)
);
--> statement-breakpoint
INSERT INTO `__new_settings`("id", "stuck_after_days", "log_retention_days", "backup_retention_days", "terminal_enabled", "agent_guidelines", "updated_at") SELECT "id", "stuck_after_days", "log_retention_days", 14, "terminal_enabled", "agent_guidelines", "updated_at" FROM `settings`;--> statement-breakpoint
DROP TABLE `settings`;--> statement-breakpoint
ALTER TABLE `__new_settings` RENAME TO `settings`;