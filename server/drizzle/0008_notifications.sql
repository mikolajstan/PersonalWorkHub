CREATE TABLE `notifications` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`message` text,
	`task_id` integer,
	`remind_at` text,
	`undo_path` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`popped_up_at` text,
	`read_at` text,
	`undone_at` text,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "notifications_kind" CHECK("notifications"."kind" IN ('alert', 'deleted', 'error'))
);
--> statement-breakpoint
CREATE INDEX `notifications_created_at_idx` ON `notifications` (`created_at`);--> statement-breakpoint
CREATE INDEX `notifications_undo_path_idx` ON `notifications` (`undo_path`);--> statement-breakpoint
CREATE UNIQUE INDEX `notifications_alert_idx` ON `notifications` (`task_id`,`remind_at`) WHERE "notifications"."kind" = 'alert';--> statement-breakpoint
-- Alerts that already passed were shown by the app before this version, which remembered that
-- in the browser. They go into the list as already popped up and read, so they don't pop up again.
INSERT INTO `notifications` (`kind`, `title`, `message`, `task_id`, `remind_at`, `created_at`, `popped_up_at`, `read_at`)
SELECT 'alert', t.`title`,
  CASE WHEN c.`name` IS NOT NULL AND p.`name` IS NOT NULL THEN c.`name` || ' · ' || p.`name` ELSE coalesce(c.`name`, p.`name`) END,
  t.`id`, t.`remind_at`, t.`remind_at`, t.`remind_at`, t.`remind_at`
FROM `tasks` t
LEFT JOIN `clients` c ON c.`id` = t.`client_id`
LEFT JOIN `projects` p ON p.`id` = t.`project_id`
WHERE t.`remind_at` IS NOT NULL
  AND t.`remind_at` <= strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  AND t.`status` NOT IN ('done', 'cancelled');
