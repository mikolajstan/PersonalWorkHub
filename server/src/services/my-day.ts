import { and, asc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { isClosedCategory, type MyDayOrder } from "@workhub/shared";
import type { Db, DbOrTx } from "../db";
import { myDayEntries, tasks, taskStatuses } from "../db/schema";
import { addDays, localDate } from "../lib/time";
import { badRequest } from "./errors";

// My day: the tasks picked for today, in an order of their own (docs/spec.md, "My day").
//
// A task is put on My day by hand and stays there from one day to the next until it's done or
// cancelled, or taken off. Nothing here looks at due dates. A row in my_day_entries covers every
// day the task was planned (from added_on up to, not including, removed_on), so the review of
// past days can ask what was planned on a day. "Today" is the calendar day on the computer the app
// runs on, like the morning summary and the backups.

type EntryRow = typeof myDayEntries.$inferSelect;

/** The day a moment falls on, on this computer. */
const dayOf = (moment: string): string => localDate(new Date(moment));

/**
 * Whether a task is still on My day today: while it's open, and for the rest of the day it was
 * finished on, so a task done in the morning stays on the page, greyed, until the day is over.
 */
const stillOnToday = (endedAt: string | null, today: string): boolean =>
  endedAt === null || dayOf(endedAt) >= today;

/** The entry that has the task on My day now, if it has one. */
function activeEntry(db: DbOrTx, taskId: number): EntryRow | undefined {
  return db
    .select()
    .from(myDayEntries)
    .where(and(eq(myDayEntries.taskId, taskId), isNull(myDayEntries.removedOn)))
    .get();
}

/**
 * For each of these tasks that is on My day today, the day it was put there. The other tasks are
 * left out of the map. One query for all of them, for the lists.
 */
export function myDayDates(
  db: DbOrTx,
  taskIds: number[],
  today = localDate(),
): Map<number, string> {
  if (taskIds.length === 0) return new Map();
  const rows = db
    .select({ taskId: myDayEntries.taskId, addedOn: myDayEntries.addedOn, endedAt: tasks.endedAt })
    .from(myDayEntries)
    .innerJoin(tasks, eq(myDayEntries.taskId, tasks.id))
    .where(and(inArray(myDayEntries.taskId, taskIds), isNull(myDayEntries.removedOn)))
    .all();
  return new Map(
    rows.filter((row) => stillOnToday(row.endedAt, today)).map((row) => [row.taskId, row.addedOn]),
  );
}

/** The tasks on My day today, in the order set by dragging (new ones last). */
export function myDayTaskIds(db: DbOrTx, today = localDate()): number[] {
  return db
    .select({ taskId: myDayEntries.taskId, endedAt: tasks.endedAt })
    .from(myDayEntries)
    .innerJoin(tasks, eq(myDayEntries.taskId, tasks.id))
    .where(isNull(myDayEntries.removedOn))
    .orderBy(asc(myDayEntries.position), asc(myDayEntries.id))
    .all()
    .filter((row) => stillOnToday(row.endedAt, today))
    .map((row) => row.taskId);
}

/**
 * Ends an entry whose task was finished on `endedAt`: the task was planned up to and including
 * that day. An entry that never covered a whole day is deleted instead.
 */
function retire(tx: DbOrTx, entry: EntryRow, endedAt: string): void {
  const removedOn = addDays(dayOf(endedAt), 1);
  if (removedOn <= entry.addedOn) {
    tx.delete(myDayEntries).where(eq(myDayEntries.id, entry.id)).run();
  } else {
    tx.update(myDayEntries).set({ removedOn }).where(eq(myDayEntries.id, entry.id)).run();
  }
}

/**
 * Takes the tasks that were finished on an earlier day off My day for good, so a task done last
 * week and opened again today doesn't come back on its own. Run when My day is read, which the app
 * does every time the page opens, and so at least once a day.
 */
export function retireFinished(tx: DbOrTx, today = localDate()): void {
  const finished = tx
    .select({ entry: myDayEntries, endedAt: tasks.endedAt })
    .from(myDayEntries)
    .innerJoin(tasks, eq(myDayEntries.taskId, tasks.id))
    .where(and(isNull(myDayEntries.removedOn), isNotNull(tasks.endedAt)))
    .all();
  for (const { entry, endedAt } of finished) {
    if (endedAt && dayOf(endedAt) < today) retire(tx, entry, endedAt);
  }
}

/**
 * A finished task was opened again. If it was finished on an earlier day, its entry was over then,
 * so it leaves My day; opened again the same day, it simply stays.
 */
export function reopenedTask(
  tx: DbOrTx,
  taskId: number,
  endedBefore: string | null,
  today = localDate(),
): void {
  if (endedBefore === null || dayOf(endedBefore) >= today) return;
  const entry = activeEntry(tx, taskId);
  if (entry) retire(tx, entry, endedBefore);
}

/** Puts a task on My day, at the bottom. A task that's already there stays where it is. */
export function putOnMyDay(tx: DbOrTx, taskId: number, today = localDate()): void {
  const task = tx
    .select({ category: taskStatuses.category })
    .from(tasks)
    .innerJoin(taskStatuses, eq(tasks.status, taskStatuses.key))
    .where(eq(tasks.id, taskId))
    .get();
  if (task && isClosedCategory(task.category)) {
    badRequest(
      "task_closed",
      "A task that is done or cancelled can't be put on My day. Reopen it first.",
    );
  }
  if (activeEntry(tx, taskId)) return;
  const last = tx
    .select({ position: sql<number | null>`max(${myDayEntries.position})` })
    .from(myDayEntries)
    .where(isNull(myDayEntries.removedOn))
    .get();
  tx.insert(myDayEntries)
    .values({ taskId, addedOn: today, position: (last?.position ?? 0) + 1 })
    .run();
}

/**
 * Takes a task off My day, from today on. Taken off the day it was put there, it was never
 * planned for a whole day, so nothing is kept.
 */
export function takeOffMyDay(tx: DbOrTx, taskId: number, today = localDate()): void {
  const entry = activeEntry(tx, taskId);
  if (!entry) return;
  if (entry.addedOn >= today) {
    tx.delete(myDayEntries).where(eq(myDayEntries.id, entry.id)).run();
  } else {
    tx.update(myDayEntries).set({ removedOn: today }).where(eq(myDayEntries.id, entry.id)).run();
  }
}

/**
 * Puts the tasks in the given order among themselves: they take the places they hold now, in the
 * new order, so tasks that aren't sent keep theirs.
 */
export function orderMyDay(db: Db, { ids }: MyDayOrder, today = localDate()): void {
  db.transaction((tx) => {
    const entries = tx
      .select()
      .from(myDayEntries)
      .where(and(inArray(myDayEntries.taskId, ids), isNull(myDayEntries.removedOn)))
      .all();
    // A task finished on an earlier day has an entry that is over, though it isn't retired yet.
    const onToday = new Set(myDayTaskIds(tx, today));
    if (entries.length !== ids.length || ids.some((id) => !onToday.has(id))) {
      badRequest("not_on_my_day", "Only tasks that are on My day can be put in order there.");
    }
    const byTask = new Map(entries.map((entry) => [entry.taskId, entry]));
    const places = entries.map((entry) => entry.position).sort((a, b) => a - b);
    ids.forEach((taskId, index) => {
      tx.update(myDayEntries)
        .set({ position: places[index] })
        .where(eq(myDayEntries.id, byTask.get(taskId)!.id))
        .run();
    });
  });
}
