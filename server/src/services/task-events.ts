import { and, desc, eq, lt, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import {
  describeTaskEvent,
  type TaskActivity,
  type TaskActivityList,
  type TaskEvent,
} from "@workhub/shared";
import type { DbOrTx } from "../db";
import { taskEvents, tasks, taskStatuses } from "../db/schema";
import { log, logError, logTimestamp } from "../lib/log";

// A task's history: every change to a task is one row in task_events, written in the same
// transaction as the change itself. The task panel shows a task's rows, Settings lists the latest
// rows of all tasks, and each row is also written to the server log (and so to the log files).

export type TaskEventValues = Omit<typeof taskEvents.$inferInsert, "id">;

let logChanges = false;

/** Whether recorded changes are written to the server log. The server turns it on; tests don't. */
export function setChangeLogging(enabled: boolean): void {
  logChanges = enabled;
}

/** Adds one entry to a task's history. Once the change is saved, it's written to the log too. */
export function recordTaskEvent(tx: DbOrTx, values: TaskEventValues): void {
  const { id } = tx.insert(taskEvents).values(values).returning({ id: taskEvents.id }).get();
  // The change is saved when the transaction ends, after the code that called this has run. A
  // microtask runs right after that; if the transaction was rolled back, the row isn't there and
  // nothing is logged.
  if (logChanges) {
    queueMicrotask(() => {
      try {
        logTaskEvent(tx, id);
      } catch (error) {
        // A line missing from the log isn't worth stopping the server for.
        logError(`Couldn't write task change ${id} to the log`, error);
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

/**
 * GET /task-events: the latest changes to all tasks (or one), newest first. Pages go back with
 * beforeId, the id of the last entry of the page before. Events are added in time order, so
 * their ids are in time order too.
 */
export function listTaskActivity(
  db: DbOrTx,
  query: { limit: number; beforeId?: number; taskId?: number },
): TaskActivityList {
  const where = and(
    query.beforeId ? lt(taskEvents.id, query.beforeId) : undefined,
    query.taskId ? eq(taskEvents.taskId, query.taskId) : undefined,
  );
  const items = selectActivity(db)
    .where(where)
    .orderBy(desc(taskEvents.id))
    .limit(query.limit)
    .all() as TaskActivity[];
  const { total } = db
    .select({ total: sql<number>`count(*)` })
    .from(taskEvents)
    .where(query.taskId ? eq(taskEvents.taskId, query.taskId) : undefined)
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

/** Writes a saved history entry to the log: `Task #24 "Fix the header": Status changed from …`. */
function logTaskEvent(db: DbOrTx, id: number): void {
  const event = selectActivity(db).where(eq(taskEvents.id, id)).get() as TaskActivity | undefined;
  if (!event) return;
  const title = event.taskTitle.length > 60 ? `${event.taskTitle.slice(0, 59)}…` : event.taskTitle;
  log(`Task #${event.taskId} "${title}": ${describeForLog(db, event)}`);
}
