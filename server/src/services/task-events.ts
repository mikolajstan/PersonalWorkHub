import { and, desc, eq, gte, inArray, isNull, like, lt, ne, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import type { z } from "zod";
import {
  AGENT_USER_AGENT,
  APP_SENDER,
  describeTaskEvent,
  MCP_AGENT_NAME,
  TASK_EVENT_KINDS,
  type TaskActivityQuerySchema,
  type TaskActivity,
  type TaskActivityList,
  type TaskEvent,
  type TaskEventMadeBy,
} from "@workhub/shared";
import type { DbOrTx } from "../db";
import { taskEvents, tasks, taskStatuses } from "../db/schema";
import { isChangeLogging, logChange, logError, logTimestamp, requestSender } from "../lib/log";

// A task's history: every change to a task is one row in task_events, written in the same
// transaction as the change itself. The task panel shows a task's rows, Settings lists the latest
// rows of all tasks, and each row is also written to the server log (and so to the log files).

export type TaskEventValues = Omit<typeof taskEvents.$inferInsert, "id" | "sender">;

/**
 * Adds one entry to a task's history, with who made the change when a request did. Once the
 * change is saved, it's written to the log too.
 */
export function recordTaskEvent(tx: DbOrTx, values: TaskEventValues): void {
  const { id } = tx
    .insert(taskEvents)
    .values({ ...values, sender: requestSender() ?? null })
    .returning({ id: taskEvents.id })
    .get();
  // The change is saved when the transaction ends, after the code that called this has run. A
  // microtask runs right after that; if the transaction was rolled back, the row isn't there and
  // nothing is logged.
  if (isChangeLogging()) {
    queueMicrotask(() => {
      try {
        logTaskEvent(tx, id);
      } catch (error) {
        // A line missing from the log isn't worth stopping the server for.
        logError("task", `Couldn't write task change ${id} to the log`, error);
      }
    });
  }
}

const parents = alias(tasks, "parents");

const activityColumns = {
  id: taskEvents.id,
  taskId: taskEvents.taskId,
  type: taskEvents.type,
  fromStatus: taskEvents.fromStatus,
  toStatus: taskEvents.toStatus,
  field: taskEvents.field,
  fromValue: taskEvents.fromValue,
  toValue: taskEvents.toValue,
  sender: taskEvents.sender,
  createdAt: taskEvents.createdAt,
  taskTitle: tasks.title,
  parentTitle: parents.title,
};

function selectActivity(db: DbOrTx) {
  return db
    .select(activityColumns)
    .from(taskEvents)
    .innerJoin(tasks, eq(tasks.id, taskEvents.taskId))
    .leftJoin(parents, eq(parents.id, tasks.parentId));
}

/** The condition for TASK_EVENT_MADE_BY: who made a change, from its sender. */
function madeByIs(madeBy: TaskEventMadeBy): SQL | undefined {
  const isApp = eq(taskEvents.sender, APP_SENDER);
  // The two ways an agent is named (shared isAgentSender), as SQL.
  const isAgent = or(
    like(taskEvents.sender, `${AGENT_USER_AGENT}%`),
    like(taskEvents.sender, `${MCP_AGENT_NAME}%`),
  )!;
  switch (madeBy) {
    case "app":
      return isApp;
    case "agent":
      return isAgent;
    case "other":
      return or(
        isNull(taskEvents.sender),
        and(ne(taskEvents.sender, APP_SENDER), sql`not (${isAgent})`),
      );
  }
}

/**
 * GET /task-events: the latest changes to all tasks (or one), newest first, filtered by time,
 * kind and who made them. Pages go back with offset (numbered pages) or beforeId, the id of the
 * last entry of the page before. Events are added in time order, so their ids are in time order
 * too. The total counts every entry that matches the filters.
 */
export function listTaskActivity(
  db: DbOrTx,
  query: z.output<typeof TaskActivityQuerySchema>,
): TaskActivityList {
  const filters = and(
    query.taskId ? eq(taskEvents.taskId, query.taskId) : undefined,
    query.since ? gte(taskEvents.createdAt, new Date(query.since).toISOString()) : undefined,
    query.until ? lt(taskEvents.createdAt, new Date(query.until).toISOString()) : undefined,
    query.kind ? inArray(taskEvents.type, [...TASK_EVENT_KINDS[query.kind].types]) : undefined,
    query.madeBy ? madeByIs(query.madeBy) : undefined,
  );
  const items = selectActivity(db)
    .where(and(filters, query.beforeId ? lt(taskEvents.id, query.beforeId) : undefined))
    .orderBy(desc(taskEvents.id))
    .limit(query.limit)
    .offset(query.offset ?? 0)
    .all() as TaskActivity[];
  const { total } = db
    .select({ total: sql<number>`count(*)` })
    .from(taskEvents)
    .where(filters)
    .get()!;
  return { items, total };
}

/** One history entry in words, for the log: dates and times in this computer's time zone. */
export function describeForLog(db: DbOrTx, event: TaskEvent): string {
  const labels = new Map(
    db
      .select({ key: taskStatuses.key, label: taskStatuses.label })
      .from(taskStatuses)
      .all()
      .map((row) => [row.key, row.label]),
  );
  return describeTaskEvent(event, {
    statusLabel: (key) => labels.get(key) ?? key,
    // "2026-12-10 21:30", like the log's own timestamps.
    dateTime: (iso) => logTimestamp(new Date(iso)).slice(0, 16),
    date: (day) => day,
  });
}

/** Writes a saved history entry to the log: `Task     #24 "Fix the header": Status changed from …`. */
function logTaskEvent(db: DbOrTx, id: number): void {
  const event = selectActivity(db).where(eq(taskEvents.id, id)).get() as TaskActivity | undefined;
  if (!event) return;
  const title = event.taskTitle.length > 60 ? `${event.taskTitle.slice(0, 59)}…` : event.taskTitle;
  logChange("task", `#${event.taskId} "${title}": ${describeForLog(db, event)}`);
}
