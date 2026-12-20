import {
  and,
  count,
  desc,
  eq,
  getTableColumns,
  inArray,
  isNotNull,
  isNull,
  lte,
  sql,
  type SQL,
} from "drizzle-orm";
import {
  OPEN_STATUS_CATEGORIES,
  type Notification,
  type NotificationList,
  type NotificationListQuery,
} from "@workhub/shared";
import type { Db, DbOrTx } from "../db";
import { clients, notifications, projects, tasks } from "../db/schema";
import { nowIso } from "../lib/time";
import { conflict, notFound } from "./errors";
import { statusIn } from "./task-statuses";

// The notifications the bell lists. They're added three ways:
// - alerts, when a task's alert time comes (recordDueAlerts, run each time the list is read);
// - "deleted", when something is marked as deleted through the API (recordDeleted);
// - errors, when the API refuses a change (recordError).
// The app shows the last two as they happen, so they're read from the start. An alert stays
// unread until you act on it, close its pop-up or look at the list.

type NotificationRow = typeof notifications.$inferSelect;

/**
 * For an alert: is the task still open, and is this still its alert time? Written with explicit
 * table names, because inside a subquery a bare "remind_at" would mean the inner table's column.
 */
const canSnooze = sql<number>`exists (
  select 1 from tasks t
  where t.id = notifications.task_id
    and t.remind_at = notifications.remind_at
    and t.status not in ('done', 'cancelled')
)`;

/** What can be deleted permanently from the bell: a deleted note or note entry (#76). */
const PURGEABLE = /^\/api\/(task-notes|task-note-entries)\/\d+\/restore$/;

const toApi = (row: NotificationRow & { canSnooze: number }): Notification => ({
  ...row,
  canSnooze: row.kind === "alert" && Boolean(row.canSnooze),
  purgePath:
    row.undoPath && PURGEABLE.test(row.undoPath) && !row.undoneAt && !row.purgedAt
      ? row.undoPath.replace(/\/restore$/, "/permanently")
      : null,
});

const selection = { ...getTableColumns(notifications), canSnooze };

/**
 * Adds an alert for each open task whose alert time has come and that has no alert for that time
 * yet. Reading the list runs it first, so the list is up to date without a timer on the server:
 * the app asks for the list every few seconds anyway. An alert is dated with its alert time, so
 * one that came while the app was closed is listed when it happened.
 */
export function recordDueAlerts(db: DbOrTx, now = nowIso()): number {
  const due = db
    .select({
      taskId: tasks.id,
      title: tasks.title,
      remindAt: tasks.remindAt,
      clientName: clients.name,
      projectName: projects.name,
    })
    .from(tasks)
    .leftJoin(clients, eq(clients.id, tasks.clientId))
    .leftJoin(projects, eq(projects.id, tasks.projectId))
    .where(
      and(
        isNotNull(tasks.remindAt),
        lte(tasks.remindAt, now),
        statusIn(OPEN_STATUS_CATEGORIES),
        sql`not exists (
          select 1 from notifications n
          where n.kind = 'alert' and n.task_id = tasks.id and n.remind_at = tasks.remind_at
        )`,
      ),
    )
    .all();
  if (due.length === 0) return 0;

  db.insert(notifications)
    .values(
      due.map((task) => ({
        kind: "alert" as const,
        title: task.title,
        message: [task.clientName, task.projectName].filter(Boolean).join(" · ") || null,
        taskId: task.taskId,
        remindAt: task.remindAt,
        createdAt: task.remindAt!,
      })),
    )
    // Two requests at the same moment could both find the same alert missing.
    .onConflictDoNothing()
    .run();
  return due.length;
}

export function listNotifications(db: Db, query: NotificationListQuery): NotificationList {
  recordDueAlerts(db);
  const conditions: SQL[] = [];
  if (query.kind) conditions.push(eq(notifications.kind, query.kind));
  if (query.unread === "true") conditions.push(isNull(notifications.readAt));
  if (query.unread === "false") conditions.push(isNotNull(notifications.readAt));
  const where = and(...conditions);

  const items = db
    .select(selection)
    .from(notifications)
    .where(where)
    .orderBy(desc(notifications.createdAt), desc(notifications.id))
    .limit(query.limit ?? 50)
    .offset(query.offset ?? 0)
    .all()
    .map(toApi);
  const total = db.select({ n: count() }).from(notifications).where(where).get()!.n;
  const unread = db
    .select({ n: count() })
    .from(notifications)
    .where(isNull(notifications.readAt))
    .get()!.n;
  return { items, total, unread };
}

export function getNotification(db: DbOrTx, id: number): Notification {
  const row = db.select(selection).from(notifications).where(eq(notifications.id, id)).get();
  if (!row) notFound("notification", id);
  return toApi(row);
}

/**
 * Marks that a pop-up showed the notification. Only the first call succeeds, so when the app is
 * open in two tabs or browsers, only one of them shows it.
 */
export function markPoppedUp(db: Db, id: number): Notification {
  const changed = db
    .update(notifications)
    .set({ poppedUpAt: nowIso() })
    .where(and(eq(notifications.id, id), isNull(notifications.poppedUpAt)))
    .run().changes;
  const notification = getNotification(db, id);
  if (changed === 0) {
    conflict("already_popped_up", `Notification ${id} has already popped up.`);
  }
  return notification;
}

export function setRead(db: Db, id: number, read: boolean): Notification {
  const notification = getNotification(db, id);
  if (Boolean(notification.readAt) !== read) {
    db.update(notifications)
      .set({ readAt: read ? nowIso() : null })
      .where(eq(notifications.id, id))
      .run();
  }
  return getNotification(db, id);
}

/** Marks every unread notification up to an id as read. */
export function readAll(db: Db, upToId: number): number {
  return db
    .update(notifications)
    .set({ readAt: nowIso() })
    .where(and(isNull(notifications.readAt), lte(notifications.id, upToId)))
    .run().changes;
}

/** Notes that something was deleted, with the path that brings it back. */
export function recordDeleted(
  db: DbOrTx,
  input: { title: string; undoPath: string; taskId?: number | null },
): void {
  const now = nowIso();
  db.insert(notifications)
    .values({
      kind: "deleted",
      title: input.title,
      undoPath: input.undoPath,
      taskId: input.taskId ?? null,
      createdAt: now,
      poppedUpAt: now,
      readAt: now,
    })
    .run();
}

/** Something was restored through its restore path: its "deleted" notifications say so. */
export function markUndone(db: DbOrTx, undoPath: string): void {
  db.update(notifications)
    .set({ undoneAt: nowIso() })
    .where(and(eq(notifications.undoPath, undoPath), isNull(notifications.undoneAt)))
    .run();
}

/**
 * Something deleted was deleted permanently: its "deleted" notifications stop offering Undo and
 * Delete permanently.
 */
export function markPurged(db: DbOrTx, undoPaths: string[]): void {
  if (undoPaths.length === 0) return;
  db.update(notifications)
    .set({ purgedAt: nowIso() })
    .where(and(inArray(notifications.undoPath, undoPaths), isNull(notifications.purgedAt)))
    .run();
}

/** Notes a change the API refused, such as an invalid value. */
export function recordError(
  db: DbOrTx,
  input: { message: string; request: string; taskId?: number | null },
): void {
  const now = nowIso();
  db.insert(notifications)
    .values({
      kind: "error",
      title: "That didn't work",
      message: `${input.message} (${input.request})`,
      taskId: input.taskId != null && taskExists(db, input.taskId) ? input.taskId : null,
      createdAt: now,
      poppedUpAt: now,
      readAt: now,
    })
    .run();
}

/**
 * Whether a task with this id is in the database, deleted or not. A refused change to a task that
 * doesn't exist (PATCH /tasks/99) is still recorded, only without a link to the task: the link
 * must point to a real task.
 */
function taskExists(db: DbOrTx, id: number): boolean {
  return db.select({ id: tasks.id }).from(tasks).where(eq(tasks.id, id)).get() !== undefined;
}
