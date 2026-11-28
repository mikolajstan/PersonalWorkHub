import { z } from "zod";

/**
 * Task statuses, in the order a task usually moves through them.
 * - "waiting" is for tasks blocked on someone else (a client's reply, a review...).
 * - "cancelled" closes a task without counting it as done in the statistics.
 */
export const TASK_STATUSES = ["todo", "in_progress", "waiting", "done", "cancelled"] as const;

export const TaskStatusSchema = z.enum(TASK_STATUSES).meta({
  id: "TaskStatus",
  description: "Where the task is in its lifecycle.",
});
export type TaskStatus = z.infer<typeof TaskStatusSchema>;

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  todo: "To do",
  in_progress: "In progress",
  waiting: "Waiting",
  done: "Done",
  cancelled: "Cancelled",
};

/** Statuses that end a task. Moving into one of them sets the task's `endedAt`. */
export const CLOSED_TASK_STATUSES: readonly TaskStatus[] = ["done", "cancelled"];

/** Same levels as the macOS Reminders app, so nothing gets lost when switching. */
export const TASK_PRIORITIES = ["none", "low", "medium", "high"] as const;

export const TaskPrioritySchema = z.enum(TASK_PRIORITIES).meta({
  id: "TaskPriority",
  description: "How urgent the task is.",
});
export type TaskPriority = z.infer<typeof TaskPrioritySchema>;

export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
  none: "None",
  low: "Low",
  medium: "Medium",
  high: "High",
};

/** Kinds of entries in a task's history (the `task_events` table). More will be added later. */
export const TASK_EVENT_TYPES = ["created", "status_changed"] as const;
export type TaskEventType = (typeof TASK_EVENT_TYPES)[number];
