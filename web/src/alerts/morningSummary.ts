import type { Task } from "@workhub/shared";
import dayjs from "dayjs";

// The morning summary (#morning-summary): one pop-up the first time the app is opened each day.
// This file only turns numbers into lines of text, so it's easy to read and to test. Fetching and
// drawing are in MorningSummary.tsx.

/** Where a line of the summary leads when you click it. */
export type SummaryTarget = { kind: "page"; to: string } | { kind: "task"; id: number };

export interface SummaryLine {
  /** Stays the same for the same line, for React's list. */
  key: string;
  text: string;
  target: SummaryTarget;
}

/** How many running timers get their own line; the rest are counted in one line. */
export const MAX_TIMER_LINES = 3;

/** What the summary is made from. */
export interface SummaryData {
  /** Today's date on this computer, "YYYY-MM-DD". */
  today: string;
  /** Open tasks due today or earlier, subtasks too. */
  dueTasks: Pick<Task, "dueDate">[];
  /** How many open tasks are stuck. */
  stuckCount: number;
  /** Open tasks (subtasks too): the ones with a running timer are listed. */
  openTasks: Pick<Task, "id" | "title" | "timerStartedAt">[];
}

/** "yesterday 17:40", or "18 Dec 17:40" for an older start. */
export function timerSince(startedAt: string, today: string): string {
  const start = dayjs(startedAt);
  const yesterday = dayjs(today).subtract(1, "day").format("YYYY-MM-DD");
  const time = start.format("HH:mm");
  return start.format("YYYY-MM-DD") === yesterday
    ? `yesterday ${time}`
    : `${start.format("D MMM")} ${time}`;
}

/** The lines to show: one for each thing that needs attention, none for a count of zero. */
export function summaryLines({
  today,
  dueTasks,
  stuckCount,
  openTasks,
}: SummaryData): SummaryLine[] {
  const lines: SummaryLine[] = [];

  // Dates are "YYYY-MM-DD", so comparing them as text compares the days.
  const dueToday = dueTasks.filter((task) => task.dueDate === today).length;
  const overdue = dueTasks.filter((task) => task.dueDate !== null && task.dueDate < today).length;
  // The Tasks list's "Today" view shows both, so both lines lead there.
  const todayView: SummaryTarget = { kind: "page", to: "/tasks?view=today" };
  if (dueToday > 0) lines.push({ key: "due", text: `${dueToday} due today`, target: todayView });
  if (overdue > 0) lines.push({ key: "overdue", text: `${overdue} overdue`, target: todayView });
  if (stuckCount > 0) {
    lines.push({
      key: "stuck",
      text: `${stuckCount} stuck`,
      target: { kind: "page", to: "/tasks?view=stuck" },
    });
  }

  // A timer started today is just work in progress; one from an earlier day was probably forgotten.
  const forgotten = openTasks
    .filter((task) => task.timerStartedAt !== null)
    .filter((task) => dayjs(task.timerStartedAt).format("YYYY-MM-DD") < today)
    .sort((a, b) => a.timerStartedAt!.localeCompare(b.timerStartedAt!));
  for (const task of forgotten.slice(0, MAX_TIMER_LINES)) {
    lines.push({
      key: `timer-${task.id}`,
      text: `Timer running since ${timerSince(task.timerStartedAt!, today)}: ${task.title}`,
      target: { kind: "task", id: task.id },
    });
  }
  if (forgotten.length > MAX_TIMER_LINES) {
    // No single task to open, so the line shows the Tasks list.
    lines.push({
      key: "timers-more",
      text: `and ${forgotten.length - MAX_TIMER_LINES} more`,
      target: { kind: "page", to: "/tasks" },
    });
  }
  return lines;
}
