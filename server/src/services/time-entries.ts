import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import {
  AGENT_USER_AGENT,
  secondsBetween,
  type TimeEntry,
  type TimeEntryCreate,
  type TimeEntryUpdate,
  type TimerStart,
  type TimerStop,
} from "@workhub/shared";
import type { Db, DbOrTx } from "../db";
import { timeEntries } from "../db/schema";
import { requestSender } from "../lib/log";
import { blankToNull } from "../lib/text";
import { nowIso, toUtc } from "../lib/time";
import { badRequest, conflict, notFound } from "./errors";
import { recordTaskEvent } from "./task-events";
import { requireTaskRow, touchTask } from "./tasks";

// Time tracking (#84): the time spent on a task, one entry per stretch of work, each with a short
// note. A running timer is an entry without an end; a task has at most one (a unique index). Each
// task's own time is the sum of its finished entries (trackedTime). Entries are marked as deleted
// rather than removed, so a deleted one can be brought back from the bell.

/** How far in the future a time may be, to allow for clocks that are a little apart. */
const GRACE_MS = 60_000;

type EntryRow = typeof timeEntries.$inferSelect;

function requireEntry(db: DbOrTx, id: number): EntryRow {
  const row = db.select().from(timeEntries).where(eq(timeEntries.id, id)).get();
  if (!row) notFound("time_entry", id);
  return row;
}

/** Reads one entry, deleted or not (404 when it doesn't exist). */
export function getTimeEntry(db: DbOrTx, id: number): TimeEntry {
  return requireEntry(db, id);
}

/** The agent sending this request, by the name in its User-Agent, or null for anyone else. */
function agentName(): string | null {
  const sender = requestSender();
  return sender?.startsWith(AGENT_USER_AGENT) ? sender : null;
}

function runningEntry(db: DbOrTx, taskId: number): EntryRow | undefined {
  return db
    .select()
    .from(timeEntries)
    .where(
      and(
        eq(timeEntries.taskId, taskId),
        isNull(timeEntries.endedAt),
        isNull(timeEntries.deletedAt),
      ),
    )
    .get();
}

/** Refuses a time in the future, beyond a minute's grace. */
function notInFuture(iso: string, what: string): void {
  if (Date.parse(iso) > Date.now() + GRACE_MS) {
    badRequest("time_in_future", `The ${what} time can't be in the future.`);
  }
}

function inOrder(startedAt: string, endedAt: string): void {
  if (Date.parse(endedAt) < Date.parse(startedAt)) {
    badRequest("time_out_of_order", "The end time must come after the start time.");
  }
}

/** A finished entry's length in seconds, for the history. */
const lengthOf = (entry: { startedAt: string; endedAt: string | null }) =>
  String(entry.endedAt ? secondsBetween(entry.startedAt, entry.endedAt) : 0);

/** Starts the task's timer: an entry from now, without an end. */
export function startTimer(db: Db, taskId: number, input: TimerStart): TimeEntry {
  return db.transaction((tx) => {
    requireTaskRow(tx, taskId);
    const running = runningEntry(tx, taskId);
    if (running) {
      conflict(
        "timer_running",
        `The timer of task ${taskId} is already running, since ${running.startedAt}${running.agent ? ` (started by ${running.agent})` : ""}. Stop it first.`,
      );
    }
    const now = nowIso();
    const row = tx
      .insert(timeEntries)
      .values({
        taskId,
        startedAt: now,
        note: blankToNull(input.note ?? null),
        agent: agentName(),
        createdAt: now,
        updatedAt: now,
      })
      .returning()
      .get();
    touchTask(tx, taskId);
    recordTaskEvent(tx, { taskId, type: "timer_started", createdAt: now });
    return row;
  });
}

/** Stops the task's running timer now, with a note of what was done. */
export function stopTimer(db: Db, taskId: number, input: TimerStop): TimeEntry {
  return db.transaction((tx) => {
    requireTaskRow(tx, taskId);
    const running = runningEntry(tx, taskId);
    if (!running) badRequest("timer_not_running", `The timer of task ${taskId} isn't running.`);
    return finish(tx, running, nowIso(), input.note);
  });
}

/** Ends a running entry at `endedAt`, records it, and returns it. */
function finish(
  tx: DbOrTx,
  entry: EntryRow,
  endedAt: string,
  note: string | null | undefined,
): EntryRow {
  const now = nowIso();
  // A stop a moment before the start (clocks a little apart) ends it where it started.
  const end = Date.parse(endedAt) < Date.parse(entry.startedAt) ? entry.startedAt : endedAt;
  const row = tx
    .update(timeEntries)
    .set({
      endedAt: end,
      ...(note !== undefined ? { note: blankToNull(note) } : {}),
      updatedAt: now,
    })
    .where(eq(timeEntries.id, entry.id))
    .returning()
    .get()!;
  touchTask(tx, entry.taskId);
  recordTaskEvent(tx, {
    taskId: entry.taskId,
    type: "timer_stopped",
    toValue: lengthOf(row),
    createdAt: now,
  });
  return row;
}

/**
 * Stops a task's running timer, if it has one, when the task is closed (done or cancelled): the
 * work on it is over. Called in the same transaction as the status change.
 */
export function stopTimerOfClosedTask(tx: DbOrTx, taskId: number, now: string): void {
  const running = runningEntry(tx, taskId);
  if (running) finish(tx, running, now, undefined);
}

/** Adds time spent, entered by hand. */
export function addTimeEntry(db: Db, taskId: number, input: TimeEntryCreate): TimeEntry {
  return db.transaction((tx) => {
    requireTaskRow(tx, taskId);
    const startedAt = toUtc(input.startedAt);
    const endedAt = toUtc(input.endedAt);
    notInFuture(endedAt, "end");
    inOrder(startedAt, endedAt);
    const now = nowIso();
    const row = tx
      .insert(timeEntries)
      .values({
        taskId,
        startedAt,
        endedAt,
        note: blankToNull(input.note ?? null),
        agent: agentName(),
        createdAt: now,
        updatedAt: now,
      })
      .returning()
      .get();
    touchTask(tx, taskId);
    recordTaskEvent(tx, { taskId, type: "time_added", toValue: lengthOf(row), createdAt: now });
    return row;
  });
}

/**
 * Corrects an entry's times or note. An end sent for a running entry stops its timer then. Only a
 * change of its length goes into the history.
 */
export function updateTimeEntry(db: Db, id: number, input: TimeEntryUpdate): TimeEntry {
  return db.transaction((tx) => {
    const existing = requireEntry(tx, id);
    if (existing.deletedAt) {
      badRequest("time_entry_deleted", `Time entry ${id} is deleted. Restore it first.`);
    }
    const startedAt = toUtc(input.startedAt) ?? existing.startedAt;
    const endedAt = toUtc(input.endedAt) ?? existing.endedAt;
    if (input.startedAt) notInFuture(startedAt, "start");
    if (input.endedAt) notInFuture(endedAt!, "end");
    if (endedAt) inOrder(startedAt, endedAt);

    const now = nowIso();
    const row = tx
      .update(timeEntries)
      .set({
        startedAt,
        endedAt,
        ...(input.note !== undefined ? { note: blankToNull(input.note) } : {}),
        updatedAt: now,
      })
      .where(eq(timeEntries.id, id))
      .returning()
      .get()!;
    touchTask(tx, existing.taskId);

    const before = lengthOf(existing);
    const after = lengthOf(row);
    if (!existing.endedAt && row.endedAt) {
      recordTaskEvent(tx, {
        taskId: row.taskId,
        type: "timer_stopped",
        toValue: after,
        createdAt: now,
      });
    } else if (existing.endedAt && before !== after) {
      recordTaskEvent(tx, {
        taskId: row.taskId,
        type: "time_edited",
        fromValue: before,
        toValue: after,
        createdAt: now,
      });
    }
    return row;
  });
}

/**
 * Marks an entry as deleted, or brings it back. A running timer that's restored while another one
 * runs can't run too, so that one is refused.
 */
export function setTimeEntryDeleted(db: Db, id: number, deleted: boolean): TimeEntry {
  return db.transaction((tx) => {
    const entry = requireEntry(tx, id);
    if (Boolean(entry.deletedAt) === deleted) return entry;
    if (!deleted && !entry.endedAt && runningEntry(tx, entry.taskId)) {
      conflict(
        "timer_running",
        `The timer of task ${entry.taskId} is running, so a deleted running timer can't come back. Stop it first.`,
      );
    }
    const now = nowIso();
    const row = tx
      .update(timeEntries)
      // Deleting isn't editing: updatedAt stays.
      .set({ deletedAt: deleted ? now : null, updatedAt: entry.updatedAt })
      .where(eq(timeEntries.id, id))
      .returning()
      .get()!;
    touchTask(tx, entry.taskId);
    recordTaskEvent(tx, {
      taskId: entry.taskId,
      type: deleted ? "time_deleted" : "time_restored",
      ...(deleted ? { fromValue: lengthOf(entry) } : { toValue: lengthOf(entry) }),
      createdAt: now,
    });
    return row;
  });
}

/** A task's entries that aren't deleted, newest first, a running timer included. */
export function listTimeEntries(db: DbOrTx, taskId: number): TimeEntry[] {
  return db
    .select()
    .from(timeEntries)
    .where(and(eq(timeEntries.taskId, taskId), isNull(timeEntries.deletedAt)))
    .orderBy(desc(timeEntries.startedAt), desc(timeEntries.id))
    .all();
}

/**
 * For each of these tasks, the seconds of its finished entries added up, and when its running
 * timer started: one query for all of them.
 */
export function trackedTime(
  db: DbOrTx,
  taskIds: number[],
): Map<number, { trackedSeconds: number; timerStartedAt: string | null }> {
  const byTask = new Map<number, { trackedSeconds: number; timerStartedAt: string | null }>();
  if (taskIds.length === 0) return byTask;
  const rows = db
    .select({
      taskId: timeEntries.taskId,
      // Whole seconds per entry, like secondsBetween, so the total is the sum the panel shows.
      seconds: sql<number>`coalesce(sum(cast((julianday(${timeEntries.endedAt}) - julianday(${timeEntries.startedAt})) * 86400 + 0.0005 as integer)), 0)`,
      running: sql<
        string | null
      >`max(case when ${timeEntries.endedAt} is null then ${timeEntries.startedAt} end)`,
    })
    .from(timeEntries)
    .where(and(inArray(timeEntries.taskId, taskIds), isNull(timeEntries.deletedAt)))
    .groupBy(timeEntries.taskId)
    .all();
  for (const row of rows) {
    byTask.set(row.taskId, { trackedSeconds: row.seconds, timerStartedAt: row.running });
  }
  return byTask;
}
