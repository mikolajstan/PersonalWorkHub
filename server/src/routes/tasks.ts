import { z } from "zod";
import {
  ChecklistItemCreateSchema,
  ChecklistItemSchema,
  ChecklistItemUpdateSchema,
  entryLabel,
  IdParamsSchema,
  IncludeDeletedSchema,
  TaskCreateSchema,
  TaskDetailSchema,
  TaskListQuerySchema,
  TaskListSchema,
  TaskNoteCreateSchema,
  TaskNoteEntryCreateSchema,
  TaskNoteEntrySchema,
  TaskNoteEntryUpdateSchema,
  TaskNoteListSchema,
  TaskNoteSchema,
  TaskNoteUpdateSchema,
  TaskOrderSchema,
  TaskUpdateSchema,
  TimeEntryCreateSchema,
  TimeEntrySchema,
  TimeEntryUpdateSchema,
  TimerStartSchema,
  TimerStopSchema,
  formatDuration,
  secondsBetween,
} from "@workhub/shared";
import type { Db } from "../db";
import { defineRoute, type ApiContext } from "../http/route";
import { addChecklistItem, deleteChecklistItem, updateChecklistItem } from "../services/checklist";
import {
  addNoteEntry,
  createNote,
  deleteNoteEntryPermanently,
  deleteNotePermanently,
  getNote,
  getNoteEntry,
  listTaskNotes,
  noteTaskId,
  setNoteDeleted,
  setNoteEntryDeleted,
  updateNote,
  updateNoteEntry,
} from "../services/notes";
import {
  createTask,
  deleteTaskPermanently,
  getTask,
  listTasks,
  orderTasks,
  updateTask,
} from "../services/tasks";
import {
  addTimeEntry,
  getTimeEntry,
  setTimeEntryDeleted,
  startTimer,
  stopTimer,
  updateTimeEntry,
} from "../services/time-entries";
import { softDeleteRoutes } from "./soft-delete";

const bodyErrors = {
  400: "Invalid input, or the client, project or parent can't be used (see the error code).",
};

export function taskRoutes(api: ApiContext, { db }: { db: Db }): void {
  const tag = "Tasks";

  defineRoute(
    api,
    {
      method: "get",
      path: "/tasks",
      tag,
      summary: "List tasks",
      description: "Top-level tasks matching the filters. Without a view, open tasks are listed.",
      query: TaskListQuerySchema,
      response: TaskListSchema,
    },
    ({ query }) => listTasks(db, query),
  );

  defineRoute(
    api,
    {
      method: "post",
      path: "/tasks",
      tag,
      summary: "Create a task",
      description:
        "Only the title is required. The server records the created, started and ended times itself.",
      body: TaskCreateSchema,
      response: TaskDetailSchema,
      status: 201,
      errors: bodyErrors,
    },
    ({ body }) => createTask(db, body),
  );

  defineRoute(
    api,
    {
      method: "post",
      path: "/tasks/order",
      tag,
      summary: "Reorder tasks",
      description:
        "Puts tasks in the given order among themselves: the order set by dragging in the app. Either top-level tasks: lists sort by priority, then due date, then this order, then newest first, so it only changes the order of tasks with the same priority and due date. Or subtasks of one task: their order in its panel and under it in a list. Tasks not sent keep their places. With `after`, they go right after that task instead, and the ones below it move down. Not recorded in the history, and updatedAt stays.",
      body: TaskOrderSchema,
      errors: {
        400: "Invalid input, the tasks aren't siblings: some top-level and some subtasks, or subtasks of different tasks (different_parents), or `after` is one of them (after_itself).",
        404: "One of the tasks does not exist.",
      },
    },
    ({ body }) => orderTasks(db, body),
  );

  defineRoute(
    api,
    {
      method: "get",
      path: "/tasks/:id",
      tag,
      summary: "Get one task with its notes, checklist, subtasks and history",
      description:
        "Everything needed to work on the task in one call: its notes with their entries, its checklist, its subtasks each with their notes, and its history. The client's passport is at GET /clients/{clientId}, the project's at GET /projects/{projectId}.",
      params: IdParamsSchema,
      response: TaskDetailSchema,
      errors: { 404: "The task does not exist." },
    },
    ({ params }) => getTask(db, params.id),
  );

  defineRoute(
    api,
    {
      method: "patch",
      path: "/tasks/:id",
      tag,
      summary: "Update a task",
      description:
        "Only the fields you send change. Changing the status records it in the history and updates startedAt and endedAt. createdAt, startedAt and endedAt can also be corrected by hand; each correction goes into the history. Tasks are never deleted: set the status to cancelled.",
      params: IdParamsSchema,
      body: TaskUpdateSchema,
      response: TaskDetailSchema,
      errors: { ...bodyErrors, 404: "The task does not exist." },
    },
    ({ params, body }) => updateTask(db, params.id, body),
  );

  // ---- Checklist ----

  defineRoute(
    api,
    {
      method: "post",
      path: "/tasks/:id/checklist",
      tag: "Checklist",
      summary: "Add a line to a task's checklist",
      params: IdParamsSchema,
      body: ChecklistItemCreateSchema,
      response: ChecklistItemSchema,
      status: 201,
      errors: { 404: "The task does not exist." },
    },
    ({ params, body }) => addChecklistItem(db, params.id, body),
  );

  defineRoute(
    api,
    {
      method: "patch",
      path: "/checklist-items/:id",
      tag: "Checklist",
      summary: "Edit, tick or move a checklist line",
      params: IdParamsSchema,
      body: ChecklistItemUpdateSchema,
      response: ChecklistItemSchema,
      errors: { 404: "The checklist line does not exist." },
    },
    ({ params, body }) => updateChecklistItem(db, params.id, body),
  );

  defineRoute(
    api,
    {
      method: "delete",
      path: "/checklist-items/:id",
      tag: "Checklist",
      summary: "Remove a checklist line",
      description:
        "Checklist lines are content, like text in the notes, so they are really removed.",
      params: IdParamsSchema,
      errors: { 404: "The checklist line does not exist." },
    },
    ({ params }) => deleteChecklistItem(db, params.id),
  );

  defineRoute(
    api,
    {
      method: "delete",
      path: "/tasks/:id/permanently",
      tag: "Tasks",
      summary: "Delete a cancelled task permanently",
      description:
        "Tasks are cancelled, not deleted. A cancelled task that should never have been there (a test, a duplicate) can be removed for good: with its notes, checklist, history, notifications and subtasks, which must be cancelled too. It can't be restored. A subtask leaves a line in its parent's history.",
      params: IdParamsSchema,
      errors: {
        400: "The task isn't cancelled (task_not_cancelled), or one of its subtasks isn't (subtasks_not_cancelled).",
        404: "The task does not exist.",
      },
    },
    ({ params }) => deleteTaskPermanently(db, params.id),
  );

  // ---- Time tracking ----

  const time = "Time tracking";

  defineRoute(
    api,
    {
      method: "post",
      path: "/tasks/:id/timer",
      tag: time,
      summary: "Start a task's timer",
      description:
        "Starts tracking the time spent on the task, from now: a time entry without an end. A task has one timer; another task's can run at the same time. An agent's entry names the agent (from its User-Agent). The task's timerStartedAt shows that it runs.",
      params: IdParamsSchema,
      body: TimerStartSchema,
      response: TimeEntrySchema,
      status: 201,
      errors: {
        404: "The task does not exist.",
        409: "The task's timer is already running (timer_running).",
      },
    },
    ({ params, body }) => startTimer(db, params.id, body),
  );

  defineRoute(
    api,
    {
      method: "post",
      path: "/tasks/:id/timer/stop",
      tag: time,
      summary: "Stop a task's timer",
      description:
        "Ends the running time entry now, with a short note of what was done. Closing the task (a done or cancelled status) stops its timer too.",
      params: IdParamsSchema,
      body: TimerStopSchema,
      response: TimeEntrySchema,
      errors: {
        400: "The task's timer isn't running (timer_not_running).",
        404: "The task does not exist.",
      },
    },
    ({ params, body }) => stopTimer(db, params.id, body),
  );

  defineRoute(
    api,
    {
      method: "post",
      path: "/tasks/:id/time-entries",
      tag: time,
      summary: "Add time spent on a task by hand",
      description:
        "A finished stretch of work, from startedAt to endedAt, with a short note. The task's time entries are in GET /tasks/{id} (timeEntries), and its total in trackedSeconds.",
      params: IdParamsSchema,
      body: TimeEntryCreateSchema,
      response: TimeEntrySchema,
      status: 201,
      errors: {
        400: "The end is before the start (time_out_of_order) or in the future (time_in_future).",
        404: "The task does not exist.",
      },
    },
    ({ params, body }) => addTimeEntry(db, params.id, body),
  );

  defineRoute(
    api,
    {
      method: "patch",
      path: "/time-entries/:id",
      tag: time,
      summary: "Correct a time entry",
      description:
        "Changes its start, end or note. An end sent for a running timer stops it at that time.",
      params: IdParamsSchema,
      body: TimeEntryUpdateSchema,
      response: TimeEntrySchema,
      errors: {
        400: "The end is before the start (time_out_of_order), a time is in the future (time_in_future), or the entry is deleted (time_entry_deleted).",
        404: "The time entry does not exist.",
      },
    },
    ({ params, body }) => updateTimeEntry(db, params.id, body),
  );

  softDeleteRoutes(api, {
    db,
    path: "/time-entries",
    tag: time,
    noun: "time entry",
    schema: TimeEntrySchema,
    get: (id) => getTimeEntry(db, id),
    setDeleted: (id, deleted) => setTimeEntryDeleted(db, id, deleted),
    describe: (entry) => ({
      name: `Time entry of ${formatDuration(entry.endedAt ? secondsBetween(entry.startedAt, entry.endedAt) : 0)}${entry.note ? ` ("${entry.note}")` : ""}`,
      taskId: entry.taskId,
    }),
    whatHappens: "It no longer counts in the task's time.",
  });

  // ---- Notes ----

  defineRoute(
    api,
    {
      method: "get",
      path: "/tasks/:id/notes",
      tag: "Notes",
      summary: "List a task's notes",
      description:
        "In their order, each with its entries, newest first. The same notes are in GET /tasks/{id}. With includeDeleted, notes and entries marked as deleted are listed too (see their deletedAt).",
      params: IdParamsSchema,
      query: z.object({ includeDeleted: IncludeDeletedSchema }),
      response: TaskNoteListSchema,
      errors: { 404: "The task does not exist." },
    },
    ({ params, query }) => listTaskNotes(db, params.id, query.includeDeleted === "true"),
  );

  defineRoute(
    api,
    {
      method: "get",
      path: "/task-notes/:id",
      tag: "Notes",
      summary: "Get one note",
      description:
        "With its entries that aren't deleted, newest first. A deleted note is still returned, with deletedAt set.",
      params: IdParamsSchema,
      response: TaskNoteSchema,
      errors: { 404: "The note does not exist." },
    },
    ({ params }) => getNote(db, params.id),
  );

  defineRoute(
    api,
    {
      method: "post",
      path: "/tasks/:id/notes",
      tag: "Notes",
      summary: "Add a note to a task",
      description: "A note has a label and starts with its first entry, dated now.",
      params: IdParamsSchema,
      body: TaskNoteCreateSchema,
      response: TaskNoteSchema,
      status: 201,
      errors: { 404: "The task does not exist." },
    },
    ({ params, body }) => createNote(db, params.id, body),
  );

  defineRoute(
    api,
    {
      method: "patch",
      path: "/task-notes/:id",
      tag: "Notes",
      summary: "Rename or move a note",
      params: IdParamsSchema,
      body: TaskNoteUpdateSchema,
      response: TaskNoteSchema,
      errors: { 404: "The note does not exist." },
    },
    ({ params, body }) => updateNote(db, params.id, body),
  );

  softDeleteRoutes(api, {
    db,
    path: "/task-notes",
    tag: "Notes",
    noun: "note",
    schema: TaskNoteSchema,
    get: (id) => getNote(db, id),
    setDeleted: (id, deleted) => setNoteDeleted(db, id, deleted),
    purge: (id) => deleteNotePermanently(db, id),
    describe: (note) => ({ name: `Note "${note.label}"`, taskId: note.taskId }),
    whatHappens: "Its entries are hidden with it.",
  });

  defineRoute(
    api,
    {
      method: "post",
      path: "/task-notes/:id/entries",
      tag: "Notes",
      summary: "Add an entry to a note",
      description: "The entry is dated now.",
      params: IdParamsSchema,
      body: TaskNoteEntryCreateSchema,
      response: TaskNoteEntrySchema,
      status: 201,
      errors: {
        400: "The note is deleted (note_deleted).",
        404: "The note does not exist.",
      },
    },
    ({ params, body }) => addNoteEntry(db, params.id, body),
  );

  defineRoute(
    api,
    {
      method: "patch",
      path: "/task-note-entries/:id",
      tag: "Notes",
      summary: "Edit a note entry",
      description: "The entry keeps its date. Its updatedAt shows that it was edited.",
      params: IdParamsSchema,
      body: TaskNoteEntryUpdateSchema,
      response: TaskNoteEntrySchema,
      errors: { 404: "The entry does not exist." },
    },
    ({ params, body }) => updateNoteEntry(db, params.id, body),
  );

  softDeleteRoutes(api, {
    db,
    path: "/task-note-entries",
    tag: "Notes",
    noun: "note entry",
    schema: TaskNoteEntrySchema,
    get: (id) => getNoteEntry(db, id),
    setDeleted: (id, deleted) => setNoteEntryDeleted(db, id, deleted),
    purge: (id) => deleteNoteEntryPermanently(db, id),
    describe: (entry) => ({ name: entryLabel(entry.body), taskId: noteTaskId(db, entry.noteId) }),
    whatHappens: "It disappears from its note.",
  });
}
