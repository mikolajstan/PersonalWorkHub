// The app's vocabulary as plain values, with no Zod: the web app imports these, and keeping Zod
// out of this file keeps it out of the web app's download (the web app only needs the types of
// the API schemas, and types disappear when the code is built).

/**
 * What a status means to the app. Every task status belongs to one category, and the app's rules
 * check the category, never the status itself, so statuses can be added and renamed in Settings.
 * - "todo": open, not started.
 * - "in_progress": open; the first move into it sets the task's `startedAt`.
 * - "waiting": open, blocked on someone else (a client's reply, a review...).
 * - "done": closed (sets `endedAt`), and counted as done in the statistics.
 * - "cancelled": closed (sets `endedAt`), without counting as done.
 */
export const STATUS_CATEGORIES = ["todo", "in_progress", "waiting", "done", "cancelled"] as const;
export type StatusCategory = (typeof STATUS_CATEGORIES)[number];

export const STATUS_CATEGORY_LABELS: Record<StatusCategory, string> = {
  todo: "To do",
  in_progress: "In progress",
  waiting: "Waiting",
  done: "Done",
  cancelled: "Cancelled",
};

/** Categories of tasks still to be finished. */
export const OPEN_STATUS_CATEGORIES: readonly StatusCategory[] = ["todo", "in_progress", "waiting"];

/** Categories that end a task. Moving into one of them sets the task's `endedAt`. */
export const CLOSED_STATUS_CATEGORIES: readonly StatusCategory[] = ["done", "cancelled"];

export const isClosedCategory = (category: StatusCategory): boolean =>
  CLOSED_STATUS_CATEGORIES.includes(category);

/**
 * A task's status: the key of one of the statuses listed in Settings (GET /api/task-statuses),
 * e.g. "in_progress" or a key of your own like "in_review".
 */
export type TaskStatus = string;

/** A status key: lowercase letters, digits and underscores, starting with a letter. */
export const STATUS_KEY_PATTERN = /^[a-z][a-z0-9_]{0,39}$/;

/**
 * The five statuses every database starts with (migration 0009), one per category, with the
 * same key as their category. They can be renamed, recoloured or retired like any other.
 */
export const BUILT_IN_STATUSES = [
  { key: "todo", label: "To do", color: "gray", category: "todo", countsForStuck: false },
  {
    key: "in_progress",
    label: "In progress",
    color: "blue",
    category: "in_progress",
    countsForStuck: true,
  },
  { key: "waiting", label: "Waiting", color: "yellow", category: "waiting", countsForStuck: true },
  { key: "done", label: "Done", color: "green", category: "done", countsForStuck: false },
  {
    key: "cancelled",
    label: "Cancelled",
    color: "#495057",
    category: "cancelled",
    countsForStuck: false,
  },
] as const satisfies readonly {
  key: string;
  label: string;
  color: string;
  category: StatusCategory;
  countsForStuck: boolean;
}[];

/**
 * How many days without a status change make an in-progress or waiting task "stuck", unless
 * changed in Settings, and the range Settings accepts.
 */
export const DEFAULT_STUCK_AFTER_DAYS = 14;
export const STUCK_AFTER_DAYS_MIN = 1;
export const STUCK_AFTER_DAYS_MAX = 365;

/** How many days of daily log files the server keeps, unless changed in Settings. */
export const DEFAULT_LOG_RETENTION_DAYS = 14;
export const LOG_RETENTION_DAYS_MIN = 1;
export const LOG_RETENTION_DAYS_MAX = 365;

/** How many days of database copies (backups) the server keeps, unless changed in Settings. */
export const DEFAULT_BACKUP_RETENTION_DAYS = 14;
export const BACKUP_RETENTION_DAYS_MIN = 1;
export const BACKUP_RETENTION_DAYS_MAX = 365;

/** Same levels as the macOS Reminders app, so nothing gets lost when switching. */
export const TASK_PRIORITIES = ["none", "low", "medium", "high"] as const;

export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
  none: "None",
  low: "Low",
  medium: "Medium",
  high: "High",
};

/**
 * Kinds of entries in a task's history (the `task_events` table). Every change to a task is
 * one, and each is also written to the server log. Reordering (positions) isn't recorded.
 */
export const TASK_EVENT_TYPES = [
  "created",
  "status_changed",
  // A corrected created, started or ended date.
  "date_changed",
  // One of TASK_CHANGE_FIELDS, e.g. the title or the due date.
  "field_changed",
  "tag_added",
  "tag_removed",
  // On the parent, when a subtask is added to it, or deleted permanently.
  "subtask_added",
  "subtask_deleted",
  "note_added",
  "note_renamed",
  "note_deleted",
  "note_restored",
  // A deleted note or entry, deleted permanently.
  "note_purged",
  "entry_added",
  "entry_edited",
  "entry_deleted",
  "entry_restored",
  "entry_purged",
  "checklist_added",
  "checklist_edited",
  "checklist_checked",
  "checklist_unchecked",
  "checklist_removed",
  // Time tracking (#84). The values are lengths of time in seconds.
  "timer_started",
  "timer_stopped",
  "time_added",
  "time_edited",
  "time_deleted",
  "time_restored",
] as const;
export type TaskEventType = (typeof TASK_EVENT_TYPES)[number];

/**
 * A task's fields whose changes go into its history as "field_changed". Client, project and
 * parent are recorded by name (title), as they were at the time.
 */
export const TASK_CHANGE_FIELDS = [
  "title",
  "priority",
  "dueDate",
  "remindAt",
  "client",
  "project",
  "parent",
  "externalUrl",
  "agentAllowed",
] as const;
export type TaskChangeField = (typeof TASK_CHANGE_FIELDS)[number];

export const TASK_CHANGE_FIELD_LABELS: Record<TaskChangeField, string> = {
  title: "Title",
  priority: "Priority",
  dueDate: "Due date",
  remindAt: "Alert",
  client: "Client",
  project: "Project",
  parent: "Parent task",
  externalUrl: "CRM link",
  agentAllowed: "Agent flag",
};

/**
 * A task's dates that the server records by itself and that you can correct afterwards, e.g.
 * for a task you add after you've already started or finished it. Each correction goes into the
 * task's history.
 */
export const TASK_DATE_FIELDS = ["createdAt", "startedAt", "endedAt"] as const;
export type TaskDateField = (typeof TASK_DATE_FIELDS)[number];

export const TASK_DATE_LABELS: Record<TaskDateField, string> = {
  createdAt: "Created",
  startedAt: "Started",
  endedAt: "Ended",
};

/**
 * What the bell in the top bar lists:
 * - alert: a task's alert time came;
 * - deleted: something was marked as deleted, and can be brought back from the list;
 * - error: the API refused a change.
 */
export const NOTIFICATION_KINDS = ["alert", "deleted", "error"] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

/**
 * An alert that passed longer ago than this, e.g. overnight while the computer was off, doesn't
 * pop up when you open the app. It waits in the bell's list instead.
 */
export const ALERT_POP_UP_WITHIN_MS = 12 * 60 * 60 * 1000;

/**
 * How a note entry is named in messages: its first words as plain text (without Markdown's
 * marks), e.g. 'Entry "Called the client…"'.
 */
export function entryLabel(body: string): string {
  const oneLine = body
    .replace(/^\s*(?:[-+]|\d+\.)\s+/gm, "")
    .replace(/[*`~#>]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (oneLine.length <= 40) return `Entry "${oneLine}"`;
  let start = oneLine.slice(0, 40);
  // End on a whole word, unless that leaves too little.
  const lastSpace = start.lastIndexOf(" ");
  if (oneLine[40] !== " " && lastSpace > 20) start = start.slice(0, lastSpace);
  return `Entry "${start.replace(/[\s,.;:]+$/, "")}…"`;
}

/**
 * The app's ready-made colours, named after Mantine's palette. The app knows a light and a dark
 * shade of each, so they look right in both colour schemes.
 */
export const COLORS = [
  "gray",
  "red",
  "pink",
  "grape",
  "violet",
  "indigo",
  "blue",
  "cyan",
  "teal",
  "green",
  "lime",
  "yellow",
  "orange",
] as const;
export type PaletteColor = (typeof COLORS)[number];

/** Any other colour, written as hex: "#" and six hex digits, lowercase, e.g. "#3a7bd5". */
export type HexColor = `#${string}`;

/** The colour of a group or tag: a palette name, or a hex colour picked by hand. */
export type Color = PaletteColor | HexColor;

export const isPaletteColor = (color: string): color is PaletteColor =>
  (COLORS as readonly string[]).includes(color);

/** "#3a7bd5", "#3A7BD5": a full hex colour in either case. */
export const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

/**
 * The colours new groups get when none is chosen: the first one no other group has. In this
 * order, groups next to each other in the dashboard's charts stay easy to tell apart, also for
 * colour-blind eyes (checked with a colour-vision simulation). Gray isn't in it: the dashboard
 * uses gray for tasks without a group.
 */
export const GROUP_COLOR_ORDER = [
  "blue",
  "teal",
  "orange",
  "grape",
  "yellow",
  "cyan",
  "pink",
  "lime",
] as const satisfies readonly PaletteColor[];

/**
 * The colour for a new group: the first of GROUP_COLOR_ORDER that none of `usedColors` is. Once
 * all are taken it starts again from the top (any colour can still be picked by hand).
 */
export function nextGroupColor(usedColors: Iterable<string>): PaletteColor {
  const used = new Set(usedColors);
  return GROUP_COLOR_ORDER.find((color) => !used.has(color)) ?? GROUP_COLOR_ORDER[0];
}

/**
 * The name of a group's built-in client, the client for work for the group itself: "Netivo"
 * gets "Netivo (internal)". A group whose name already says internal, like the starting
 * "Internal" group, gives its name as it is, rather than "Internal (internal)".
 */
export function builtInClientName(groupName: string): string {
  return groupName.toLowerCase().includes("internal") ? groupName : `${groupName} (internal)`;
}
