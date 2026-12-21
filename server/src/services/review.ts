import { and, desc, eq, gt, gte, inArray, isNull, lt, lte, or } from "drizzle-orm";
import {
  REVIEW_MAX_DAYS,
  secondsBetween,
  type Review,
  type ReviewQuery,
  type ReviewTask,
} from "@workhub/shared";
import type { DbOrTx } from "../db";
import {
  clients,
  myDayEntries,
  projects,
  taskNoteEntries,
  taskNotes,
  tasks,
  taskStatuses,
  timeEntries,
} from "../db/schema";
import { addDays, dateInZone, serverTimeZone } from "../lib/time";
import { badRequest } from "./errors";
import { statusIn } from "./task-statuses";

// The review of past days (docs/spec.md, "Review"): what was worked on in a range of days, from
// the time entries that started in it and the notes written in it. Days are calendar days in the
// caller's time zone, like the dashboard's. An entry belongs to the day it started on, even if it
// ran past midnight.

const DAY_MS = 24 * 60 * 60 * 1000;

/** The days the range covers, from the query: yesterday when none is given. */
function resolveRange(query: ReviewQuery, today: string): { from: string; to: string } {
  const from = query.from ?? query.to ?? addDays(today, -1);
  const to = query.to ?? from;
  if (to < from) badRequest("invalid_range", "`to` is before `from`.");
  const days = (Date.parse(to) - Date.parse(from)) / DAY_MS + 1;
  if (days > REVIEW_MAX_DAYS) {
    badRequest("range_too_long", `The range can cover at most ${REVIEW_MAX_DAYS} days.`);
  }
  return { from, to };
}

/** Every date from `from` to `to`, both included. */
function datesBetween(from: string, to: string): string[] {
  const dates: string[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) dates.push(date);
  return dates;
}

export function getReview(db: DbOrTx, query: ReviewQuery = {}, now = new Date()): Review {
  const timeZone = query.timeZone ?? serverTimeZone();
  const today = dateInZone(now, timeZone);
  const { from, to } = resolveRange(query, today);
  const dayOf = (moment: string) => dateInZone(new Date(moment), timeZone);
  const inRange = (moment: string) => {
    const day = dayOf(moment);
    return day >= from && day <= to;
  };
  // Timestamps are UTC. Whatever the time zone, the range lies between these two moments, so the
  // queries use them and each row is then placed by its own date where you are.
  const lo = `${addDays(from, -1)}T00:00:00.000Z`;
  const hi = `${addDays(to, 2)}T00:00:00.000Z`;

  const entryRows = db
    .select()
    .from(timeEntries)
    .where(
      and(
        isNull(timeEntries.deletedAt),
        gte(timeEntries.startedAt, lo),
        lt(timeEntries.startedAt, hi),
      ),
    )
    .orderBy(desc(timeEntries.startedAt), desc(timeEntries.id))
    .all()
    .filter((row) => inRange(row.startedAt));

  const noteRows = db
    .select({
      id: taskNoteEntries.id,
      noteId: taskNotes.id,
      taskId: taskNotes.taskId,
      label: taskNotes.label,
      body: taskNoteEntries.body,
      createdAt: taskNoteEntries.createdAt,
    })
    .from(taskNoteEntries)
    .innerJoin(taskNotes, eq(taskNoteEntries.noteId, taskNotes.id))
    .where(
      and(
        isNull(taskNoteEntries.deletedAt),
        isNull(taskNotes.deletedAt),
        gte(taskNoteEntries.createdAt, lo),
        lt(taskNoteEntries.createdAt, hi),
      ),
    )
    .orderBy(desc(taskNoteEntries.createdAt), desc(taskNoteEntries.id))
    .all()
    .filter((row) => inRange(row.createdAt));

  // Tasks finished (a done status) or cancelled in the range, by when they ended.
  const closedRows = db
    .select({ id: tasks.id, endedAt: tasks.endedAt })
    .from(tasks)
    .where(and(statusIn(["done", "cancelled"]), gte(tasks.endedAt, lo), lt(tasks.endedAt, hi)))
    .all()
    .filter((row) => row.endedAt !== null && inRange(row.endedAt));
  const endedAt = new Map(closedRows.map((row) => [row.id, row.endedAt!]));

  // The days of the range each task was on My day. An entry there covers the days from addedOn up
  // to, not including, removedOn; one that is still open covers up to today.
  const planned = new Map<number, Set<string>>();
  const plannedRows = db
    .select()
    .from(myDayEntries)
    .where(
      and(
        lte(myDayEntries.addedOn, to),
        or(isNull(myDayEntries.removedOn), gt(myDayEntries.removedOn, from)),
      ),
    )
    .all();
  for (const row of plannedRows) {
    const first = row.addedOn > from ? row.addedOn : from;
    const lastDay = row.removedOn !== null ? addDays(row.removedOn, -1) : today;
    const last = [lastDay, to].reduce((a, b) => (a < b ? a : b));
    const days = planned.get(row.taskId) ?? new Set<string>();
    for (const date of datesBetween(first, last)) days.add(date);
    if (days.size > 0) planned.set(row.taskId, days);
  }

  // The tasks behind all of that, with their client, project and status.
  const ids = [
    ...new Set([
      ...entryRows.map((row) => row.taskId),
      ...noteRows.map((row) => row.taskId),
      ...endedAt.keys(),
      ...planned.keys(),
    ]),
  ];
  const taskRows =
    ids.length === 0
      ? []
      : db
          .select({
            id: tasks.id,
            title: tasks.title,
            parentId: tasks.parentId,
            status: tasks.status,
            statusLabel: taskStatuses.label,
            statusCategory: taskStatuses.category,
            clientId: tasks.clientId,
            clientName: clients.name,
            projectId: tasks.projectId,
            projectName: projects.name,
          })
          .from(tasks)
          .leftJoin(clients, eq(tasks.clientId, clients.id))
          .leftJoin(projects, eq(tasks.projectId, projects.id))
          .leftJoin(taskStatuses, eq(tasks.status, taskStatuses.key))
          .where(inArray(tasks.id, ids))
          .all();

  const byId = new Map<number, ReviewTask>(
    taskRows.map((row) => [
      row.id,
      {
        id: row.id,
        title: row.title,
        parentId: row.parentId,
        status: row.status,
        statusLabel: row.statusLabel ?? row.status,
        statusCategory: row.statusCategory ?? "todo",
        clientId: row.clientId,
        clientName: row.clientName,
        projectId: row.projectId,
        projectName: row.projectName,
        endedAt: endedAt.get(row.id) ?? null,
        trackedSeconds: 0,
        entries: [],
        notes: [],
        plannedDays: [...(planned.get(row.id) ?? [])].sort(),
      },
    ]),
  );

  // The rows come latest first, so each task's lists do too.
  const nowIso = now.toISOString();
  for (const row of entryRows) {
    const task = byId.get(row.taskId);
    if (!task) continue;
    const seconds = secondsBetween(row.startedAt, row.endedAt ?? nowIso);
    task.entries.push({
      id: row.id,
      startedAt: row.startedAt,
      endedAt: row.endedAt,
      seconds,
      note: row.note,
      agent: row.agent,
    });
    task.trackedSeconds += seconds;
  }
  for (const row of noteRows) {
    byId.get(row.taskId)?.notes.push({
      id: row.id,
      noteId: row.noteId,
      label: row.label,
      body: row.body,
      createdAt: row.createdAt,
    });
  }

  const all = [...byId.values()];
  // With time tracked: the task with the latest entry first.
  const worked = all
    .filter((task) => task.entries.length > 0)
    .sort((a, b) => b.entries[0]!.startedAt.localeCompare(a.entries[0]!.startedAt) || b.id - a.id);
  // Without: by the latest note or the moment it ended; tasks that were only planned come last.
  const lastActivity = (task: ReviewTask) =>
    [task.notes[0]?.createdAt ?? "", task.endedAt ?? ""].reduce((a, b) => (a > b ? a : b));
  const otherTasks = all
    .filter((task) => task.entries.length === 0)
    .sort((a, b) => lastActivity(b).localeCompare(lastActivity(a)) || b.id - a.id);

  const trackedByDay = new Map<string, { trackedSeconds: number; entries: number }>(
    datesBetween(from, to).map((date) => [date, { trackedSeconds: 0, entries: 0 }]),
  );
  for (const row of entryRows) {
    const day = trackedByDay.get(dayOf(row.startedAt))!;
    day.trackedSeconds += secondsBetween(row.startedAt, row.endedAt ?? nowIso);
    day.entries += 1;
  }

  const closed = [...byId.values()].filter((task) => task.endedAt !== null);
  return {
    from,
    to,
    timeZone,
    totals: {
      trackedSeconds: worked.reduce((sum, task) => sum + task.trackedSeconds, 0),
      entries: entryRows.length,
      tasksWorked: worked.length,
      notes: noteRows.length,
      finished: closed.filter((task) => task.statusCategory === "done").length,
      cancelled: closed.filter((task) => task.statusCategory === "cancelled").length,
    },
    days: [...trackedByDay].map(([date, day]) => ({ date, ...day })),
    tasks: worked,
    otherTasks,
  };
}
