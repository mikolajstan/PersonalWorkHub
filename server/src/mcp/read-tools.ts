import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import {
  describeTaskEvent,
  isPromptLabel,
  TASK_VIEWS,
  type TaskDetail,
  type TaskNote,
  type TaskNoteEntry,
} from "@workhub/shared";
import type { Db } from "../db";
import { getClient, listClients } from "../services/clients";
import { getGroup, listGroups } from "../services/groups";
import { getNote, noteTaskId } from "../services/notes";
import { getProject, listProjects } from "../services/projects";
import { getSettings } from "../services/settings";
import { getTask, listMyDay, listTasks } from "../services/tasks";
import { id, priority, readStatuses, reminderFor, taskId, type Statuses } from "./common";
import { addTool, type McpDeps } from "./tool-runner";
import { passportOf, taskSummary } from "./views";

/** Older note entries are left out of get_task once its notes reach this many characters. */
const NOTE_BUDGET = 40_000;
/**
 * The most the newest entries take together. With many huge notes they alone could pass what
 * claude takes of an answer.
 */
const NEWEST_LIMIT = 120_000;
const LONG_ANSWER = 200_000;

export function registerReadTools(server: McpServer, deps: McpDeps, headers: Headers): void {
  const { db } = deps;
  const statuses = readStatuses(db);

  addTool(
    server,
    deps,
    headers,
    {
      name: "get_guidelines",
      title: "Agent guidelines",
      description:
        "How the user wants an agent to work on a task: what to read first, git, delivery, notes and statuses. Read it before starting work on a task.",
      input: z.strictObject({}),
      maxResultChars: LONG_ANSWER,
    },
    () => getSettings(db).agentGuidelines,
  );

  addTool(
    server,
    deps,
    headers,
    {
      name: "list_tasks",
      title: "List tasks",
      description: `Find tasks: open ones unless you ask otherwise. Statuses: ${statuses.list}.`,
      input: z.strictObject({
        view: z
          .enum(TASK_VIEWS)
          .optional()
          .describe(
            "open (default), today (due today or earlier), upcoming (next 7 days), stuck, done, cancelled, closed (done or cancelled) or all. With status and no view: all.",
          ),
        search: z
          .string()
          .trim()
          .max(200)
          .optional()
          .describe("Words that must all match: number, title, client, project, tag, note..."),
        clientId: id.optional().describe("Only this client's tasks."),
        projectId: id.optional().describe("Only this project's tasks."),
        parentId: id.optional().describe("Only the subtasks of this task."),
        status: z.string().optional().describe("Only this status: its key or label."),
        priority: priority.optional().describe("Only this priority."),
        agentAllowed: z
          .boolean()
          .optional()
          .describe('true: only tasks marked "An agent can do this".'),
        includeSubtasks: z.boolean().optional().describe("List subtasks as their own rows too."),
        limit: z.number().int().min(1).max(200).optional().describe("Default 50."),
        offset: z.number().int().min(0).optional().describe("Skip this many, for the next page."),
      }),
    },
    ({ search, status, agentAllowed, includeSubtasks, view, limit = 50, offset = 0, ...rest }) => {
      const { items, total } = listTasks(db, {
        ...rest,
        // A done status would find nothing among the open tasks.
        view: view ?? (status ? "all" : "open"),
        q: search,
        status: status === undefined ? undefined : statuses.key(status),
        agentAllowed: agentAllowed === undefined ? undefined : agentAllowed ? "true" : "false",
        includeSubtasks: includeSubtasks ? "true" : "false",
        limit,
        offset,
      });
      const left = total - offset - items.length;
      return {
        total,
        more: left > 0 ? `${left} more: call again with offset ${offset + items.length}.` : null,
        tasks: items.map(taskSummary),
      };
    },
  );

  addTool(
    server,
    deps,
    headers,
    {
      name: "get_task",
      title: "Read a task",
      description:
        "Everything needed to work on one task: its fields, notes, checklist, subtasks, and its client's and project's guidelines and passport. runningTimer is there only while a timer runs.",
      input: z.strictObject({
        id: taskId,
        history: z.boolean().optional().describe("Also list what happened to the task."),
      }),
      taskId: (args) => args.id,
      maxResultChars: LONG_ANSWER,
    },
    (args) => taskDetails(db, statuses, getTask(db, args.id), args.history),
  );

  addTool(
    server,
    deps,
    headers,
    {
      name: "get_note",
      title: "Read a note",
      description: "One note in full, for when get_task left some of its entries out.",
      input: z.strictObject({ id: id.describe("The note's id, from get_task.") }),
      taskId: (args) => noteTaskId(db, args.id),
      maxResultChars: LONG_ANSWER,
    },
    (args) => {
      const note = getNote(db, args.id);
      return {
        id: note.id,
        taskId: note.taskId,
        label: note.label,
        deletedAt: note.deletedAt,
        entries: note.entries.map(entryView),
      };
    },
  );

  addTool(
    server,
    deps,
    headers,
    {
      name: "list_clients",
      title: "List clients and projects",
      description:
        "The clients and their projects with their ids. Use it to find a client or project by name or website.",
      input: z.strictObject({
        search: z
          .string()
          .trim()
          .max(200)
          .optional()
          .describe("Part of a client's or project's name or domain."),
      }),
    },
    ({ search }) => {
      const groups = new Map(
        listGroups(db, { includeDeleted: false }).map((group) => [group.id, group.name]),
      );
      const projects = listProjects(db, { includeDeleted: false });
      const word = search?.toLowerCase() ?? "";
      const matches = (record: { name: string; domain: string | null }) =>
        record.name.toLowerCase().includes(word) || !!record.domain?.toLowerCase().includes(word);
      const clients = listClients(db, { includeDeleted: false }).map((client) => ({
        client,
        own: projects.filter((project) => project.clientId === client.id),
      }));
      return {
        clients: clients
          .filter(({ client, own }) => matches(client) || own.some(matches))
          .map(({ client, own }) => ({
            id: client.id,
            name: client.name,
            group: groups.get(client.groupId ?? 0),
            domain: client.domain,
            openTasks: client.openTaskCount,
            projects: own.map((project) => ({
              id: project.id,
              name: project.name,
              domain: project.domain,
              openTasks: project.openTaskCount,
            })),
          })),
      };
    },
  );

  addTool(
    server,
    deps,
    headers,
    {
      name: "get_client",
      title: "Read a client",
      description:
        "A client's guidelines and passport (website, work folder, hosting...), and those of its projects.",
      input: z.strictObject({ id: id.describe("The client's id, from list_clients.") }),
    },
    (args) => {
      const client = getClient(db, args.id);
      return {
        ...clientView(db, args.id),
        deletedAt: client.deletedAt,
        projects: listProjects(db, { clientId: args.id, includeDeleted: false }).map((project) => ({
          id: project.id,
          name: project.name,
          openTasks: project.openTaskCount,
          ...passportOf(project),
        })),
      };
    },
  );

  addTool(
    server,
    deps,
    headers,
    {
      name: "get_my_day",
      title: "My day",
      description: "The tasks the user picked for today, in their order.",
      input: z.strictObject({}),
    },
    () => {
      const { today, items } = listMyDay(db);
      return { today, tasks: items.map(taskSummary) };
    },
  );
}

const entryView = ({ id, createdAt, body }: TaskNoteEntry) => ({ id, createdAt, body });

/** A deleted group's clients show as ungrouped, as in the app. */
function groupName(db: Db, groupId: number | null) {
  const group = groupId === null ? null : getGroup(db, groupId);
  return group && !group.deletedAt ? group.name : null;
}

function clientView(db: Db, clientId: number) {
  const client = getClient(db, clientId);
  return {
    id: client.id,
    name: client.name,
    group: groupName(db, client.groupId),
    ...passportOf(client),
  };
}

/**
 * A task's notes within the budget: the newest entry of each note and the whole prompt note (its
 * first entry is the prompt, the later ones correct it), up to their own limit, then older ones,
 * newest first across the notes, while they fit.
 */
function notesView(notes: TaskNote[]) {
  const newestFirst = (a: TaskNoteEntry, b: TaskNoteEntry) =>
    b.createdAt.localeCompare(a.createdAt) || b.id - a.id;
  const kept = new Set<number>();
  let used = 0;
  // The prompt first, so nothing else takes its room.
  const first = [
    ...notes.flatMap((note) => (isPromptLabel(note.label) ? note.entries.toReversed() : [])),
    ...notes
      .flatMap((note) => (isPromptLabel(note.label) ? [] : note.entries.slice(0, 1)))
      .sort(newestFirst),
  ];
  for (const entry of first) {
    used += entry.body.length;
    if (used <= NEWEST_LIMIT) kept.add(entry.id);
  }
  const older = notes.flatMap((note) => (isPromptLabel(note.label) ? [] : note.entries.slice(1)));
  for (const entry of older.sort(newestFirst)) {
    used += entry.body.length;
    if (used > NOTE_BUDGET) break;
    kept.add(entry.id);
  }
  return notes.map((note) => ({
    id: note.id,
    label: note.label,
    leftOut: note.entries.every((entry) => kept.has(entry.id))
      ? null
      : `Some entries are left out here: get_note ${note.id} has the whole note.`,
    entries: note.entries.map((entry) =>
      kept.has(entry.id)
        ? entryView(entry)
        : { id: entry.id, createdAt: entry.createdAt, omittedCharacters: entry.body.length },
    ),
  }));
}

function taskDetails(db: Db, statuses: Statuses, task: TaskDetail, history?: boolean) {
  const running = task.timeEntries.find((entry) => entry.endedAt === null);
  const project = task.projectId === null ? null : getProject(db, task.projectId);
  return {
    ...taskSummary(task),
    externalId: task.externalId,
    createdAt: task.createdAt,
    startedAt: task.startedAt,
    endedAt: task.endedAt,
    trackedMinutes: Math.round(task.trackedSeconds / 60),
    runningTimer: running
      ? { startedAt: running.startedAt, startedBy: running.agent ?? "user" }
      : null,
    notes: notesView(task.notes),
    checklist: task.checklist.map(({ id, text, done }) => ({ id, text, done })),
    subtasks: task.subtasks.map((subtask) => ({
      ...taskSummary(subtask),
      // Its own get_task has what's in them.
      noteLabels: subtask.notes.map((note) => note.label),
    })),
    client: task.clientId === null ? null : clientView(db, task.clientId),
    project: project && { id: project.id, name: project.name, ...passportOf(project) },
    history: history
      ? task.events.map((event) => {
          const what = describeTaskEvent(event, {
            statusLabel: statuses.label,
            dateTime: (iso) => iso,
            date: (day) => day,
          });
          return `${event.createdAt} ${what}${event.sender ? ` (by ${event.sender})` : ""}`;
        })
      : null,
    ...reminderFor(db, task),
  };
}
