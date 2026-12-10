CREATE TABLE `task_statuses` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`key` text NOT NULL,
	`label` text NOT NULL,
	`color` text NOT NULL,
	`category` text NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`is_default` integer DEFAULT false NOT NULL,
	`counts_for_stuck` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`deleted_at` text,
	CONSTRAINT "task_statuses_category_valid" CHECK("task_statuses"."category" IN ('todo', 'in_progress', 'waiting', 'done', 'cancelled'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `task_statuses_key_idx` ON `task_statuses` (`key`);--> statement-breakpoint
-- The five statuses that used to be fixed, with the same keys, so existing tasks keep theirs.
-- Each is its category's default. In progress and Waiting count for stuck, as before.
INSERT INTO `task_statuses` (`key`, `label`, `color`, `category`, `position`, `is_default`, `counts_for_stuck`) VALUES
	('todo', 'To do', 'gray', 'todo', 1, 1, 0),
	('in_progress', 'In progress', 'blue', 'in_progress', 2, 1, 1),
	('waiting', 'Waiting', 'yellow', 'waiting', 3, 1, 1),
	('done', 'Done', 'green', 'done', 4, 1, 0),
	('cancelled', 'Cancelled', '#495057', 'cancelled', 5, 1, 0);
--> statement-breakpoint
-- SQLite can't drop a CHECK constraint or add a foreign key to a table, so the tasks table is
-- rebuilt: a new one is created, the rows are copied over with the same ids, and it takes the
-- old one's place. openDatabase (server/src/db/index.ts) turns foreign keys off while migrating,
-- so dropping the old table doesn't delete the rows that point at it (history, notes...), and
-- checks them all once the migrations are done.
CREATE TABLE `__new_tasks` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`status` text DEFAULT 'todo' NOT NULL,
	`priority` text DEFAULT 'none' NOT NULL,
	`client_id` integer,
	`project_id` integer,
	`parent_id` integer,
	`due_date` text,
	`remind_at` text,
	`external_id` text,
	`external_url` text,
	`position` real DEFAULT 0 NOT NULL,
	`agent_allowed` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`status_changed_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`started_at` text,
	`ended_at` text,
	FOREIGN KEY (`status`) REFERENCES `task_statuses`(`key`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`parent_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "tasks_priority_valid" CHECK("__new_tasks"."priority" IN ('none', 'low', 'medium', 'high')),
	CONSTRAINT "tasks_due_date_format" CHECK("__new_tasks"."due_date" IS NULL OR "__new_tasks"."due_date" GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]')
);
--> statement-breakpoint
INSERT INTO `__new_tasks`("id", "title", "status", "priority", "client_id", "project_id", "parent_id", "due_date", "remind_at", "external_id", "external_url", "position", "agent_allowed", "created_at", "updated_at", "status_changed_at", "started_at", "ended_at") SELECT "id", "title", "status", "priority", "client_id", "project_id", "parent_id", "due_date", "remind_at", "external_id", "external_url", "position", 0, "created_at", "updated_at", "status_changed_at", "started_at", "ended_at" FROM `tasks`;--> statement-breakpoint
DROP TABLE `tasks`;--> statement-breakpoint
ALTER TABLE `__new_tasks` RENAME TO `tasks`;--> statement-breakpoint
CREATE INDEX `tasks_status_idx` ON `tasks` (`status`);--> statement-breakpoint
CREATE INDEX `tasks_client_id_idx` ON `tasks` (`client_id`);--> statement-breakpoint
CREATE INDEX `tasks_project_id_idx` ON `tasks` (`project_id`);--> statement-breakpoint
CREATE INDEX `tasks_parent_id_idx` ON `tasks` (`parent_id`);--> statement-breakpoint
CREATE INDEX `tasks_due_date_idx` ON `tasks` (`due_date`);