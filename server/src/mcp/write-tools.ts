import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import {
  ChecklistItemCreateSchema,
  secondsBetween,
  TaskCreateSchema,
  TaskNoteCreateSchema,
  TaskOrderSchema,
  TaskUpdateSchema,
} from "@workhub/shared";
import { addChecklistItem, updateChecklistItem } from "../services/checklist";
import { badRequest, conflict } from "../services/errors";
import { addNoteEntry, createNote, listTaskNotes } from "../services/notes";
import { createTask, getTask, listedOrder, orderTasks, updateTask } from "../services/tasks";
import { listTimeEntries, startTimer, stopTimer } from "../services/time-entries";
import { id, priority, readStatuses, reminderFor, taskId } from "./common";
import { addTool, type McpDeps } from "./tool-runner";
import { taskSummary } from "./views";

// The tools that change tasks (a project's are in project-tools.ts). None of them deletes anything
// or changes settings.

const create = TaskCreateSchema.shape;
const update = TaskUpdateSchema.shape;
const noteLabel = TaskNoteCreateSchema.shape.label;
const noteBody = TaskNoteCreateSchema.shape.body;
const stepText = ChecklistItemCreateSchema.shape.text;
const timerNote = z.string().trim().max(500);

/** Whether two names are one agent's: the task it was about when it called doesn't matter. */
const sameAgent = (a: string, b: string) => withoutTask(a) === withoutTask(b);
const withoutTask = (name: string) => name.replace(/ \(task #\d+\)$/, "");

export function registerWriteTools(server: McpServer, deps: McpDeps, headers: Headers): void {
  const { db } = deps;
  const statuses = readStatuses(db);
  const status = z.string().describe(`A status's key or label: ${statuses.list}.`);
  const keyOf = (sent: string | undefined) => (sent === undefined ? undefined : statuses.key(sent));

  // The fields create_task and update_task share, described once.
  const fields = {
    status: status.optional(),
    priority: priority.optional(),
    clientId: update.clientId.describe("The client's id (list_clients)."),
    projectId: update.projectId.describe("The project's id. It decides the client."),
    parentId: update.parentId.describe("The task this is a subtask of."),
    dueDate: update.dueDate.describe("YYYY-MM-DD."),
    remindAt: update.remindAt.describe(
      "When to alert the user: ISO 8601 with a time zone, not in the past.",
    ),
    externalUrl: update.externalUrl.describe("Its link elsewhere, e.g. a GitHub issue."),
    externalId: update.externalId.describe("Its id in that other system."),
    agentAllowed: update.agentAllowed.describe(
      'Marks it "An agent can do this". Only when the user asks you to mark it.',
    ),
    myDay: update.myDay.describe("true puts it on My day (today's plan), false takes it off."),
  };

  addTool(
    server,
    deps,
    headers,
    {
      name: "create_task",
      title: "Create a task",
      description:
        "Add a task or, with parentId, a subtask. Only the title is required. It isn't marked for agents unless you send agentAllowed.",
      input: z.strictObject({
        title: create.title.describe("What needs doing."),
        ...fields,
        tags: create.tags.describe("Tag names; new ones are created."),
        notes: z
          .array(
            z.strictObject({
              label: noteLabel.describe('E.g. "Description".'),
              body: noteBody.describe("Markdown."),
            }),
          )
          .max(20)
          .optional()
          .describe("Notes to start with."),
        checklist: create.checklist.describe("Checklist steps to start with."),
      }),
      writes: { idempotent: false },
    },
    ({ status: sent, ...input }) => {
      // The service takes "left out" rather than null for a new task's client and the like.
      const task = createTask(db, {
        ...input,
        clientId: input.clientId ?? undefined,
        projectId: input.projectId ?? undefined,
        status: keyOf(sent),
      });
      return taskSummary(task);
    },
  );

  addTool(
    server,
    deps,
    headers,
    {
      name: "update_task",
      title: "Update a task",
      description:
        "Change a task's status, priority, dates, client, project, title or other fields. Only what you send changes; null clears a field.",
      input: z.strictObject({
        id: taskId,
        title: update.title.describe("A new title."),
        ...fields,
        tags: update.tags.describe("Replaces all of the task's tags."),
        closeOpenSubtasks: update.closeOpenSubtasks.describe(
          "With a done or cancelled status: close its open subtasks the same way.",
        ),
      }),
      writes: { idempotent: true },
      taskId: (args) => args.id,
    },
    ({ id: task, status: sent, ...input }) => {
      const changes = { ...input, status: keyOf(sent) };
      if (Object.values(changes).every((value) => value === undefined)) {
        badRequest("nothing_to_change", "Send at least one field to change, besides id.");
      }
      const updated = updateTask(db, task, changes);
      return { ...taskSummary(updated), ...reminderFor(db, updated) };
    },
  );

  addTool(
    server,
    deps,
    headers,
    {
      name: "order_tasks",
      title: "Put tasks in order",
      description:
        "Put tasks in the order to do them: top-level tasks, or subtasks of one task. It counts among tasks with the same priority and due date, which lists sort by first. New top-level tasks start at the top, newest first; new subtasks at the end.",
      input: z.strictObject({
        ids: TaskOrderSchema.shape.ids.describe("The tasks' numbers, first to do first."),
        after: TaskOrderSchema.shape.after.describe(
          "Put them right after this task, e.g. to add steps in the middle of a plan. Without it, they share out the places they have now.",
        ),
      }),
      writes: { idempotent: true },
    },
    ({ ids, after }) => {
      orderTasks(db, { ids, after });
      const asked = after == null ? ids : [after, ...ids];
      const order = listedOrder(db, asked);
      return {
        order,
        note: order.every((task, index) => task === asked[index])
          ? null
          : "Lists show them in this order, not the one you sent: their priorities or due dates differ, and those come first.",
      };
    },
  );

  addTool(
    server,
    deps,
    headers,
    {
      name: "add_note",
      title: "Write a note",
      description:
        "Write a plan, findings or what you did on a task. When it has a note with this label, this adds a dated entry to it; otherwise it creates the note.",
      input: z.strictObject({
        taskId,
        label: noteLabel.describe('E.g. "Plan" or "Findings".'),
        body: noteBody.describe("Markdown."),
      }),
      writes: { idempotent: false },
      taskId: (args) => args.taskId,
    },
    ({ taskId: task, label, body }) => {
      const note = listTaskNotes(db, task, false).items.find(
        (each) => each.label.toLowerCase() === label.toLowerCase(),
      );
      const added = note
        ? { noteId: note.id, entryId: addNoteEntry(db, note.id, { body }).id, created: false }
        : (({ id: noteId, entries }) => ({ noteId, entryId: entries[0]!.id, created: true }))(
            createNote(db, task, { label, body }),
          );
      return { ...added, ...reminderFor(db, task) };
    },
  );

  addTool(
    server,
    deps,
    headers,
    {
      name: "update_checklist",
      title: "Update a checklist",
      description:
        "Add steps to a task's checklist, tick or untick them, or reword them. Answers the whole checklist, with the ids.",
      input: z.strictObject({
        taskId,
        add: z.array(stepText).max(100).optional().describe("New steps, added at the end."),
        check: z.array(id).max(200).optional().describe("Ids of steps that are done."),
        uncheck: z.array(id).max(200).optional().describe("Ids of steps that aren't done."),
        edit: z
          .array(z.strictObject({ id, text: stepText }))
          .max(200)
          .optional()
          .describe("Steps to reword."),
      }),
      writes: { idempotent: false },
      taskId: (args) => args.taskId,
    },
    ({ taskId: task, add = [], check = [], uncheck = [], edit = [] }) => {
      if (add.length + check.length + uncheck.length + edit.length === 0) {
        badRequest("nothing_to_change", "Send add, check, uncheck or edit.");
      }
      // All or nothing: every id is checked before anything changes, in one transaction.
      db.transaction(() => {
        const own = new Set(getTask(db, task).checklist.map((item) => item.id));
        const foreign = [...check, ...uncheck, ...edit.map((item) => item.id)].filter(
          (item) => !own.has(item),
        );
        if (foreign.length > 0) {
          badRequest(
            "checklist_item_not_found",
            `Not on the checklist of task ${task}: ${foreign.join(", ")}. Nothing was changed.`,
          );
        }
        for (const item of edit) updateChecklistItem(db, item.id, { text: item.text });
        for (const item of check) updateChecklistItem(db, item, { done: true });
        for (const item of uncheck) updateChecklistItem(db, item, { done: false });
        for (const text of add) addChecklistItem(db, task, { text });
      });
      const after = getTask(db, task);
      return {
        checklist: after.checklist.map(({ id, text, done }) => ({ id, text, done })),
        ...reminderFor(db, after),
      };
    },
  );

  addTool(
    server,
    deps,
    headers,
    {
      name: "start_timer",
      title: "Start the timer",
      description:
        "Start tracking your time on a task, when you start working on it. Stop it with stop_timer before you end your turn.",
      input: z.strictObject({
        taskId,
        note: timerNote.optional().describe("What you're about to do, in a few words."),
      }),
      writes: { idempotent: true },
      taskId: (args) => args.taskId,
    },
    ({ taskId: task, note }, sender) => {
      const reminder = reminderFor(db, task);
      const running = listTimeEntries(db, task).find((entry) => entry.endedAt === null);
      if (!running) {
        return { startedAt: startTimer(db, task, { note }).startedAt, ...reminder };
      }
      if (running.agent) {
        conflict(
          "timer_running",
          sameAgent(running.agent, sender)
            ? `This task's timer already runs: you started it at ${running.startedAt}. Go on, and stop it with stop_timer when you're done.`
            : `${running.agent} started this task's timer at ${running.startedAt}. Leave it alone: only the user or that agent stops it.`,
        );
      }
      return {
        alreadyRunning: true,
        startedAt: running.startedAt,
        startedBy: "user",
        message:
          "The user's timer already runs on this task. It's yours now: stop it with stop_timer when you're done." +
          (note ? " Your note wasn't saved: give it to stop_timer." : ""),
        ...reminder,
      };
    },
  );

  addTool(
    server,
    deps,
    headers,
    {
      name: "stop_timer",
      title: "Stop the timer",
      description:
        "Stop a task's running timer, with a short note of what was done. Call it when the work is done or you stop to wait for the user.",
      input: z.strictObject({
        taskId,
        note: timerNote.min(1).describe("What was done, in a few words."),
      }),
      writes: { idempotent: true },
      taskId: (args) => args.taskId,
    },
    ({ taskId: task, note }, sender) => {
      const running = listTimeEntries(db, task).find((entry) => entry.endedAt === null);
      if (running?.agent && !sameAgent(running.agent, sender)) {
        conflict(
          "timer_of_another_agent",
          `${running.agent} started this task's timer at ${running.startedAt}. Only the user or that agent stops it.`,
        );
      }
      const entry = stopTimer(db, task, { note });
      return {
        minutes: Math.round(secondsBetween(entry.startedAt, entry.endedAt!) / 60),
        ...reminderFor(db, task),
      };
    },
  );
}
