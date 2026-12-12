import {
  TASK_CHANGE_FIELD_LABELS,
  TASK_DATE_LABELS,
  TASK_PRIORITY_LABELS,
  type TaskChangeField,
  type TaskDateField,
  type TaskPriority,
} from "./domain";
import { z } from "zod";
import { IdQuerySchema, listOf } from "./common";
import { TaskEventSchema, type TaskEvent } from "./tasks";
import { formatDuration } from "./time-tracking";

/**
 * How to show the values inside a history entry. The web app and the server log each pass their
 * own, so both say the same thing in their own date format.
 */
export interface DescribeTaskEventOptions {
  /** A status's label from its key, e.g. "in_progress" → "In progress". */
  statusLabel: (key: string) => string;
  /** An exact time (ISO 8601), e.g. an alert or a corrected date. */
  dateTime: (iso: string) => string;
  /** A calendar date (2026-12-10), e.g. a due date. */
  date: (day: string) => string;
}

/** Long titles, note labels and checklist steps are cut, so one entry stays one line. */
const MAX_QUOTE = 80;

function quote(text: string | null): string {
  const value = text ?? "";
  return `"${value.length > MAX_QUOTE ? `${value.slice(0, MAX_QUOTE - 1)}…` : value}"`;
}

/** A length of time stored in seconds ("5400"), as "1h 30m". */
function duration(seconds: string | null): string {
  return formatDuration(Number(seconds ?? 0));
}

/** "Due date set to …", "Due date changed from … to …" or "Due date cleared (was …)". */
function changed(what: string, from: string | null, to: string | null): string {
  if (from === null && to === null) return `${what} changed`;
  if (from === null) return `${what} set to ${to}`;
  if (to === null) return `${what} cleared (was ${from})`;
  return `${what} changed from ${from} to ${to}`;
}

function describeField(event: TaskEvent, options: DescribeTaskEventOptions): string {
  const field = event.field as TaskChangeField;
  const { fromValue: from, toValue: to } = event;
  const show = (value: string | null): string | null => {
    if (value === null || value === "") return null;
    switch (field) {
      case "priority":
        return TASK_PRIORITY_LABELS[value as TaskPriority] ?? value;
      case "dueDate":
        return options.date(value);
      case "remindAt":
        return options.dateTime(value);
      case "title":
      case "client":
      case "project":
      case "parent":
        return quote(value);
      default:
        return value;
    }
  };

  switch (field) {
    case "title":
      return `Renamed from ${show(from)} to ${show(to)}`;
    case "agentAllowed":
      return to === "true" ? "Marked as one an agent can do" : "No longer marked for an agent";
    case "parent":
      if (from === null) return `Made a subtask of ${show(to)}`;
      if (to === null) return `No longer a subtask of ${show(from)}`;
      return `Moved from ${show(from)} to ${show(to)}`;
    default:
      return changed(TASK_CHANGE_FIELD_LABELS[field] ?? field, show(from), show(to));
  }
}

/**
 * One entry of a task's history in words, e.g. "Status changed from To do to In progress" or
 * `Note "Findings" added`. Used by the task panel, the Recent changes list and the server log.
 */
export function describeTaskEvent(event: TaskEvent, options: DescribeTaskEventOptions): string {
  const status = (key: string | null) => options.statusLabel(key ?? "todo");
  switch (event.type) {
    case "created":
      return `Created as ${status(event.toStatus)}`;
    case "status_changed":
      return `Status changed from ${status(event.fromStatus)} to ${status(event.toStatus)}`;
    case "date_changed": {
      const what = `${TASK_DATE_LABELS[event.field as TaskDateField] ?? event.field} date`;
      const at = (value: string | null) => (value ? options.dateTime(value) : null);
      return changed(what, at(event.fromValue), at(event.toValue));
    }
    case "field_changed":
      return describeField(event, options);
    case "tag_added":
      return `Tag ${quote(event.toValue)} added`;
    case "tag_removed":
      return `Tag ${quote(event.fromValue)} removed`;
    case "subtask_added":
      return `Subtask ${quote(event.toValue)} added`;
    case "subtask_deleted":
      return `Subtask ${quote(event.fromValue)} deleted permanently`;
    case "note_added":
      return `Note ${quote(event.toValue)} added`;
    case "note_renamed":
      return `Note ${quote(event.fromValue)} renamed to ${quote(event.toValue)}`;
    case "note_deleted":
      return `Note ${quote(event.fromValue)} deleted`;
    case "note_restored":
      return `Note ${quote(event.toValue)} restored`;
    case "note_purged":
      return `Note ${quote(event.fromValue)} deleted permanently`;
    case "entry_added":
      return `Entry added to the note ${quote(event.toValue)}`;
    case "entry_edited":
      return `Entry edited in the note ${quote(event.toValue)}`;
    case "entry_deleted":
      return `Entry deleted from the note ${quote(event.toValue)}`;
    case "entry_restored":
      return `Entry restored in the note ${quote(event.toValue)}`;
    case "entry_purged":
      return `Entry deleted permanently from the note ${quote(event.toValue)}`;
    case "checklist_added":
      return `Checklist step ${quote(event.toValue)} added`;
    case "checklist_edited":
      return `Checklist step ${quote(event.fromValue)} changed to ${quote(event.toValue)}`;
    case "checklist_checked":
      return `Checklist step ${quote(event.toValue)} done`;
    case "checklist_unchecked":
      return `Checklist step ${quote(event.toValue)} not done any more`;
    case "checklist_removed":
      return `Checklist step ${quote(event.fromValue)} removed`;
    case "timer_started":
      return "Timer started";
    case "timer_stopped":
      return `Timer stopped after ${duration(event.toValue)}`;
    case "time_added":
      return `${duration(event.toValue)} of time added`;
    case "time_edited":
      return `Tracked time changed from ${duration(event.fromValue)} to ${duration(event.toValue)}`;
    case "time_deleted":
      return `Tracked time of ${duration(event.fromValue)} deleted`;
    case "time_restored":
      return `Tracked time of ${duration(event.toValue)} restored`;
  }
}

/** One entry of the Recent changes list: a history entry with the task it belongs to. */
export const TaskActivitySchema = TaskEventSchema.extend({
  taskTitle: z.string().meta({ description: "The task's title now." }),
  parentTitle: z
    .string()
    .nullable()
    .meta({ description: "For a subtask, its parent's title now." }),
}).meta({ id: "TaskActivity" });
export type TaskActivity = z.infer<typeof TaskActivitySchema>;

export const TaskActivityListSchema = listOf(TaskActivitySchema, "TaskActivityList");
export type TaskActivityList = z.infer<typeof TaskActivityListSchema>;

export const TaskActivityQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50).meta({
    description: "How many entries, 50 unless set (at most 200).",
  }),
  beforeId: IdQuerySchema.optional().meta({
    description: "Only entries older than this one (the id of the last entry of the page before).",
  }),
  taskId: IdQuerySchema.optional().meta({ description: "Only this task's entries." }),
});
export type TaskActivityQuery = z.input<typeof TaskActivityQuerySchema>;
