// The database schema: every table, column and relationship the app stores.
//
// This file is the source of truth. After changing it, run `npm run db:generate`:
// drizzle-kit compares it with the previous migrations and writes a new SQL file into
// server/drizzle/. The server applies pending migrations automatically when it starts.
//
// Conventions:
// - Ids are auto-incrementing integers, never reused, so an id an integration saved
//   (an MCP server, the CRM...) can never point at a different row later.
// - Timestamps are ISO 8601 strings in UTC, e.g. "2026-11-28T18:05:00.123Z". They sort
//   correctly as text and are readable when you open the database in a browser tool.
// - Due dates are plain calendar dates ("2026-12-01") with no time zone on purpose.
import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
  type AnySQLiteColumn,
} from "drizzle-orm/sqlite-core";
import {
  DEFAULT_BACKUP_RETENTION_DAYS,
  DEFAULT_LOG_RETENTION_DAYS,
  DEFAULT_STUCK_AFTER_DAYS,
  BACKUP_RETENTION_DAYS_MAX,
  BACKUP_RETENTION_DAYS_MIN,
  LOG_RETENTION_DAYS_MAX,
  LOG_RETENTION_DAYS_MIN,
  NOTIFICATION_KINDS,
  STUCK_AFTER_DAYS_MAX,
  STUCK_AFTER_DAYS_MIN,
  TASK_EVENT_TYPES,
  STATUS_CATEGORIES,
  TASK_PRIORITIES,
  type AgentEffort,
  type TaskChangeField,
  type TaskDateField,
} from "@workhub/shared";

/** SQL expression for "now" in the same format as JavaScript's Date.toISOString(). */
const now = sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`;

const id = () => integer("id").primaryKey({ autoIncrement: true });

const timestamps = () => ({
  createdAt: text("created_at").notNull().default(now),
  updatedAt: text("updated_at")
    .notNull()
    .default(now)
    .$onUpdate(() => new Date().toISOString()),
});

/**
 * Nothing is ever really deleted (see docs/spec.md, "Deleting"). Instead, deletedAt is set,
 * the record disappears from lists, and clearing it again restores the record.
 */
const deletedAt = () => text("deleted_at");

/** SQL list like ('todo', 'done') for CHECK constraints, built from the shared constants. */
const sqlList = (values: readonly string[]) =>
  sql.raw(`(${values.map((value) => `'${value}'`).join(", ")})`);

// ---------------------------------------------------------------------------
// Clients and projects
// ---------------------------------------------------------------------------

/** Where work comes from: Netivo, my own clients, internal work... Editable in the app. */
export const clientGroups = sqliteTable("client_groups", {
  id: id(),
  name: text("name").notNull().unique(),
  color: text("color").notNull().default("gray"),
  position: integer("position").notNull().default(0),
  deletedAt: deletedAt(),
  ...timestamps(),
});

/** A client. Its passport is the domain, the guidelines and any custom passport fields. */
export const clients = sqliteTable(
  "clients",
  {
    id: id(),
    name: text("name").notNull(),
    groupId: integer("group_id").references(() => clientGroups.id, { onDelete: "set null" }),
    /**
     * The group's own client ("Netivo (internal)"), for work for the group itself. The server
     * makes one with each group and keeps its name in step with the group's name.
     */
    builtIn: integer("built_in", { mode: "boolean" }).notNull().default(false),
    domain: text("domain"),
    /** Where an agent starts when a task of this client is sent to it (Send to agent). */
    workFolder: text("work_folder"),
    guidelines: text("guidelines"),
    deletedAt: deletedAt(),
    ...timestamps(),
  },
  (table) => [
    index("clients_group_id_idx").on(table.groupId),
    // At most one built-in client per group. A partial index: it only covers built-in clients.
    uniqueIndex("clients_built_in_group_idx")
      .on(table.groupId)
      .where(sql`${table.builtIn} = 1`),
  ],
);

/** A project always belongs to one client: a website, a retainer, an internal effort... */
export const projects = sqliteTable(
  "projects",
  {
    id: id(),
    clientId: integer("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    domain: text("domain"),
    /** Where an agent starts when a task of this project is sent to it. Wins over the client's. */
    workFolder: text("work_folder"),
    guidelines: text("guidelines"),
    deletedAt: deletedAt(),
    ...timestamps(),
  },
  (table) => [index("projects_client_id_idx").on(table.clientId)],
);

/**
 * Extra passport entries ("Hosting: OVH", "CMS: WordPress", "Contact: Anna"...).
 * Each row belongs to exactly one client or one project, never both.
 */
export const passportFields = sqliteTable(
  "passport_fields",
  {
    id: id(),
    clientId: integer("client_id").references(() => clients.id, { onDelete: "cascade" }),
    projectId: integer("project_id").references(() => projects.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    value: text("value").notNull().default(""),
    position: integer("position").notNull().default(0),
    ...timestamps(),
  },
  (table) => [
    index("passport_fields_client_id_idx").on(table.clientId),
    index("passport_fields_project_id_idx").on(table.projectId),
    check(
      "passport_fields_one_owner",
      sql`(${table.clientId} IS NULL) <> (${table.projectId} IS NULL)`,
    ),
  ],
);

// ---------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------

/**
 * The statuses a task can have, managed in Settings. Each belongs to a fixed category (todo,
 * in_progress, waiting, done, cancelled), which is what the app's rules look at. Tasks store the
 * status's key, which never changes. Retired statuses keep their row (deletedAt), so history
 * can still show their label.
 */
export const taskStatuses = sqliteTable(
  "task_statuses",
  {
    id: id(),
    key: text("key").notNull(),
    label: text("label").notNull(),
    color: text("color").notNull(),
    category: text("category", { enum: STATUS_CATEGORIES }).notNull(),
    position: integer("position").notNull().default(0),
    /** The status the app's own buttons use for this category. Exactly one per category. */
    isDefault: integer("is_default", { mode: "boolean" }).notNull().default(false),
    countsForStuck: integer("counts_for_stuck", { mode: "boolean" }).notNull().default(false),
    ...timestamps(),
    deletedAt: text("deleted_at"),
  },
  (table) => [
    uniqueIndex("task_statuses_key_idx").on(table.key),
    check("task_statuses_category_valid", sql`${table.category} IN ${sqlList(STATUS_CATEGORIES)}`),
  ],
);

export const tasks = sqliteTable(
  "tasks",
  {
    id: id(),
    title: text("title").notNull(),
    /** The key of a row in task_statuses. */
    status: text("status")
      .notNull()
      .default("todo")
      .references(() => taskStatuses.key),
    priority: text("priority", { enum: TASK_PRIORITIES }).notNull().default("none"),

    clientId: integer("client_id").references(() => clients.id, { onDelete: "set null" }),
    projectId: integer("project_id").references(() => projects.id, { onDelete: "set null" }),
    /** Set for subtasks. Subtasks are one level deep; deleting a task deletes its subtasks. */
    parentId: integer("parent_id").references((): AnySQLiteColumn => tasks.id, {
      onDelete: "cascade",
    }),

    /** Calendar date, "YYYY-MM-DD". */
    dueDate: text("due_date"),
    /** Moment to show an alert, ISO 8601 UTC. */
    remindAt: text("remind_at"),

    /** Id and link of the same task in another system, e.g. Netivo's CRM. */
    externalId: text("external_id"),
    externalUrl: text("external_url"),

    /** Manual sort order inside a list. A number between two neighbours, so moving one task never renumbers the rest. */
    position: real("position").notNull().default(0),

    /** Marked as work an AI agent may do (through the API). */
    agentAllowed: integer("agent_allowed", { mode: "boolean" }).notNull().default(false),

    ...timestamps(),
    /** When the status last changed. Used to spot tasks that are stuck. */
    statusChangedAt: text("status_changed_at").notNull().default(now),
    /** First time the task moved to a status in the in_progress category. */
    startedAt: text("started_at"),
    /** When the task moved to a closed status (done or cancelled categories). Cleared if it's reopened. */
    endedAt: text("ended_at"),
  },
  (table) => [
    index("tasks_status_idx").on(table.status),
    index("tasks_client_id_idx").on(table.clientId),
    index("tasks_project_id_idx").on(table.projectId),
    index("tasks_parent_id_idx").on(table.parentId),
    index("tasks_due_date_idx").on(table.dueDate),
    check("tasks_priority_valid", sql`${table.priority} IN ${sqlList(TASK_PRIORITIES)}`),
    check(
      "tasks_due_date_format",
      sql`${table.dueDate} IS NULL OR ${table.dueDate} GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'`,
    ),
  ],
);

/**
 * A task's history: when it was created, every status change, and every correction of its
 * dates, with the time it happened.
 */
export const taskEvents = sqliteTable(
  "task_events",
  {
    id: id(),
    taskId: integer("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    type: text("type", { enum: TASK_EVENT_TYPES }).notNull(),
    // For "created" and "status_changed".
    // Status keys. A status retired later keeps its row, so the history can still name it.
    fromStatus: text("from_status"),
    toStatus: text("to_status"),
    // For "date_changed" and "field_changed": which date or field changed.
    field: text("field").$type<TaskDateField | TaskChangeField>(),
    // The value before and after (dates in ISO 8601 UTC), or for the other types what was
    // removed (from) or added or changed (to): a tag, a note's label, a checklist step...
    fromValue: text("from_value"),
    toValue: text("to_value"),
    // Who made the change (http/sender.ts): "the app", an agent such as
    // "claude-agent (task #24)", or another program such as "curl/8.7.1". Empty for changes the
    // server made by itself, and for those made before it was recorded (#67).
    sender: text("sender"),
    createdAt: text("created_at").notNull().default(now),
  },
  (table) => [index("task_events_task_id_idx").on(table.taskId, table.createdAt)],
);

/**
 * A task's notes. Each has a label ("Findings", "What the client said") and its own entries,
 * each with the time it was written, so a note grows like a log.
 */
export const taskNotes = sqliteTable(
  "task_notes",
  {
    id: id(),
    taskId: integer("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    /** Order of the notes in the task, lowest first. */
    position: real("position").notNull().default(0),
    deletedAt: deletedAt(),
    ...timestamps(),
  },
  (table) => [index("task_notes_task_id_idx").on(table.taskId)],
);

/** One dated entry of a note, in Markdown. Its createdAt is the date it shows. */
export const taskNoteEntries = sqliteTable(
  "task_note_entries",
  {
    id: id(),
    noteId: integer("note_id")
      .notNull()
      .references(() => taskNotes.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    deletedAt: deletedAt(),
    ...timestamps(),
  },
  (table) => [index("task_note_entries_note_id_idx").on(table.noteId, table.createdAt)],
);

/**
 * The claude chat a task was sent to (Send to agent), at most one per task: sending the task again
 * resumes it. A chat is resumed from the folder it started in, so the folder is kept too.
 */
export const agentChats = sqliteTable("agent_chats", {
  id: id(),
  taskId: integer("task_id")
    .notNull()
    .unique()
    .references(() => tasks.id, { onDelete: "cascade" }),
  chatId: text("chat_id").notNull(),
  folder: text("folder").notNull(),
  /** The effort it was started with (claude --effort), given again when it's resumed. */
  effort: text("effort").$type<AgentEffort>(),
  ...timestamps(),
});

/** Quick steps inside a task. Unlike subtasks, they have no status, notes or timestamps of their own. */
export const checklistItems = sqliteTable(
  "checklist_items",
  {
    id: id(),
    taskId: integer("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    done: integer("done", { mode: "boolean" }).notNull().default(false),
    doneAt: text("done_at"),
    position: real("position").notNull().default(0),
    ...timestamps(),
  },
  (table) => [index("checklist_items_task_id_idx").on(table.taskId)],
);

/**
 * Time spent on a task (#84): one row per stretch of work, with its own short note. A running
 * timer is a row without an end; a task has at most one. A table of its own rather than columns
 * on tasks, because a task has any number of entries, each with its own start, end and note.
 */
export const timeEntries = sqliteTable(
  "time_entries",
  {
    id: id(),
    taskId: integer("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    startedAt: text("started_at").notNull(),
    /** null while the timer runs. */
    endedAt: text("ended_at"),
    note: text("note"),
    /** The agent that tracked it, as it named itself in the User-Agent; null for the user. */
    agent: text("agent"),
    deletedAt: deletedAt(),
    ...timestamps(),
  },
  (table) => [
    index("time_entries_task_id_idx").on(table.taskId, table.startedAt),
    // One running timer per task, even if two requests start one at the same moment.
    uniqueIndex("time_entries_running_idx")
      .on(table.taskId)
      .where(sql`${table.endedAt} IS NULL AND ${table.deletedAt} IS NULL`),
    check(
      "time_entries_ends_after_start",
      sql`${table.endedAt} IS NULL OR ${table.endedAt} >= ${table.startedAt}`,
    ),
  ],
);

/**
 * My day: the tasks picked for today. A task stays on it from one day to the next until it's done
 * or cancelled, or taken off, so one row covers every day it was planned.
 *
 * The days a task was planned are `addedOn` up to, but not including, `removedOn` (still going
 * while that is null), so the review of past days can ask what was planned on any day. A task put
 * back on My day after being taken off gets a new row. The order is its own (`position`),
 * separate from the Tasks page's.
 */
export const myDayEntries = sqliteTable(
  "my_day_entries",
  {
    id: id(),
    taskId: integer("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    /** The first day it was planned, "YYYY-MM-DD" on the computer the app runs on. */
    addedOn: text("added_on").notNull(),
    /** The day it was no longer planned (the day after the last one), or null while it is. */
    removedOn: text("removed_on"),
    /** The order on My day, lowest first. New entries go to the bottom. */
    position: real("position").notNull().default(0),
    ...timestamps(),
  },
  (table) => [
    // On My day at most once, even if two requests add it at the same moment.
    uniqueIndex("my_day_entries_active_idx")
      .on(table.taskId)
      .where(sql`${table.removedOn} IS NULL`),
    index("my_day_entries_task_id_idx").on(table.taskId, table.addedOn),
    check(
      "my_day_entries_added_on_format",
      sql`${table.addedOn} GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'`,
    ),
    check(
      "my_day_entries_removed_after_added",
      sql`${table.removedOn} IS NULL OR ${table.removedOn} > ${table.addedOn}`,
    ),
  ],
);

export const tags = sqliteTable("tags", {
  id: id(),
  name: text("name").notNull().unique(),
  color: text("color").notNull().default("gray"),
  /** The order set by dragging in Settings, lowest first (0016: by name to start with). */
  position: real("position").notNull().default(0),
  deletedAt: deletedAt(),
  ...timestamps(),
});

/** Which tags each task has (a many-to-many link table). */
export const taskTags = sqliteTable(
  "task_tags",
  {
    taskId: integer("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    tagId: integer("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.taskId, table.tagId] }),
    index("task_tags_tag_id_idx").on(table.tagId),
  ],
);

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

/**
 * Settings for the whole app, kept in a single row (id 1). Each setting is a real column
 * rather than a key/value pair, so the database checks every value. Once the app has
 * profiles, each profile can get its own row.
 */
export const settings = sqliteTable(
  "settings",
  {
    id: integer("id").primaryKey(),
    stuckAfterDays: integer("stuck_after_days").notNull().default(DEFAULT_STUCK_AFTER_DAYS),
    logRetentionDays: integer("log_retention_days").notNull().default(DEFAULT_LOG_RETENTION_DAYS),
    backupRetentionDays: integer("backup_retention_days")
      .notNull()
      .default(DEFAULT_BACKUP_RETENTION_DAYS),
    terminalEnabled: integer("terminal_enabled", { mode: "boolean" }).notNull().default(true),
    /** Whether the MCP server answers at /mcp. */
    mcpEnabled: integer("mcp_enabled", { mode: "boolean" }).notNull().default(true),
    /** How agents work on a task (Markdown). null: the built-in text, agent-guidelines.md. */
    agentGuidelines: text("agent_guidelines"),
    /** What the review's "Summarize with agent" asks (plain text). null: the built-in request. */
    reviewSummaryPrompt: text("review_summary_prompt"),
    /** What Initialize project tells its agent (Markdown). null: project-setup-prompt.md. */
    projectSetupPrompt: text("project_setup_prompt"),
    updatedAt: text("updated_at")
      .notNull()
      .default(now)
      .$onUpdate(() => new Date().toISOString()),
  },
  (table) => [
    check("settings_single_row", sql`${table.id} = 1`),
    check(
      "settings_stuck_after_days_range",
      sql`${table.stuckAfterDays} BETWEEN ${sql.raw(String(STUCK_AFTER_DAYS_MIN))} AND ${sql.raw(String(STUCK_AFTER_DAYS_MAX))}`,
    ),
    check(
      "settings_log_retention_days_range",
      sql`${table.logRetentionDays} BETWEEN ${sql.raw(String(LOG_RETENTION_DAYS_MIN))} AND ${sql.raw(String(LOG_RETENTION_DAYS_MAX))}`,
    ),
    check(
      "settings_backup_retention_days_range",
      sql`${table.backupRetentionDays} BETWEEN ${sql.raw(String(BACKUP_RETENTION_DAYS_MIN))} AND ${sql.raw(String(BACKUP_RETENTION_DAYS_MAX))}`,
    ),
  ],
);

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

/**
 * What the bell in the top bar lists: alerts that came, things that were deleted, and changes
 * the API refused. A log of what happened, so its rows are only added and marked (popped up,
 * read, undone), and they don't follow the soft-delete rule of the other tables.
 */
export const notifications = sqliteTable(
  "notifications",
  {
    id: id(),
    kind: text("kind", { enum: NOTIFICATION_KINDS }).notNull(),
    title: text("title").notNull(),
    message: text("message"),
    taskId: integer("task_id").references(() => tasks.id, { onDelete: "cascade" }),
    /** For an alert: the alert time it was for. A snoozed alert gets a new time, so a new row. */
    remindAt: text("remind_at"),
    /** For something deleted: the API path that restores it. */
    undoPath: text("undo_path"),
    createdAt: text("created_at").notNull().default(now),
    poppedUpAt: text("popped_up_at"),
    readAt: text("read_at"),
    undoneAt: text("undone_at"),
    /** For something deleted: when it was deleted permanently, so it can't be restored any more. */
    purgedAt: text("purged_at"),
  },
  (table) => [
    check("notifications_kind", sql`${table.kind} IN ${sqlList(NOTIFICATION_KINDS)}`),
    index("notifications_created_at_idx").on(table.createdAt),
    index("notifications_undo_path_idx").on(table.undoPath),
    // One alert per task and alert time, even if two requests record it at the same moment.
    uniqueIndex("notifications_alert_idx")
      .on(table.taskId, table.remindAt)
      .where(sql`${table.kind} = 'alert'`),
  ],
);
