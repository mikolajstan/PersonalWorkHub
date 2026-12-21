-- Send to agent: the claude chat a task was sent to (at most one per task, so sending it again
-- resumes it), and a work folder for clients and projects, where the agent starts.
-- Numbered 0020, after the review of past days (0019, the review summary's request).
CREATE TABLE `agent_chats` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`task_id` integer NOT NULL,
	`chat_id` text NOT NULL,
	`folder` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `agent_chats_task_id_unique` ON `agent_chats` (`task_id`);--> statement-breakpoint
ALTER TABLE `clients` ADD `work_folder` text;--> statement-breakpoint
ALTER TABLE `projects` ADD `work_folder` text;