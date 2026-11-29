CREATE TABLE `settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`stuck_after_days` integer DEFAULT 14 NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	CONSTRAINT "settings_single_row" CHECK("settings"."id" = 1),
	CONSTRAINT "settings_stuck_after_days_range" CHECK("settings"."stuck_after_days" BETWEEN 1 AND 365)
);
--> statement-breakpoint
-- The one row of settings, with the defaults above. The app only ever updates it.
INSERT INTO `settings` (`id`) VALUES (1);
