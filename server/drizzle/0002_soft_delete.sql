ALTER TABLE `client_groups` ADD `deleted_at` text;--> statement-breakpoint
ALTER TABLE `clients` ADD `deleted_at` text;--> statement-breakpoint
ALTER TABLE `projects` ADD `deleted_at` text;--> statement-breakpoint
ALTER TABLE `tags` ADD `deleted_at` text;--> statement-breakpoint
-- Keep anything already marked as archived: it now counts as deleted. (The next migration drops archived_at.)
UPDATE `clients` SET `deleted_at` = `archived_at` WHERE `archived_at` IS NOT NULL;--> statement-breakpoint
UPDATE `projects` SET `deleted_at` = `archived_at` WHERE `archived_at` IS NOT NULL;
