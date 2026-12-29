import { z } from "zod";
import {
  ColorSchema,
  DateSchema,
  IdQuerySchema,
  IdSchema,
  listOf,
  TimestampSchema,
} from "./common";
import {
  STATUS_KEY_PATTERN,
  TASK_CHANGE_FIELDS,
  TASK_DATE_FIELDS,
  TASK_EVENT_TYPES,
  TASK_PRIORITIES,
} from "./domain";
import { StatusCategorySchema } from "./task-statuses";
import { AgentEffortSchema } from "./terminal";
import { TimeEntrySchema } from "./time-tracking";

export const TaskStatusSchema = z.string().regex(STATUS_KEY_PATTERN).meta({
  id: "TaskStatus",
  description:
    "Where the task is in its lifecycle: the key of one of the statuses from GET /api/task-statuses. The built-in ones are todo, in_progress, waiting, done and cancelled; Settings can add more.",
  example: "in_progress",
});

export const TaskPrioritySchema = z.enum(TASK_PRIORITIES).meta({
  id: "TaskPriority",
  description: "How urgent the task is.",
});

// ---------------------------------------------------------------------------
// What the API returns
// ---------------------------------------------------------------------------

export const TaskTagSchema = z
  .object({ id: IdSchema, name: z.string(), color: ColorSchema })
  .meta({ id: "TaskTag" });
export type TaskTag = z.infer<typeof TaskTagSchema>;

export const ProgressSchema = z
  .object({ done: z.number().int(), total: z.number().int() })
  .meta({ id: "Progress" });
export type Progress = z.infer<typeof ProgressSchema>;

export const SubtaskProgressSchema = z
  .object({
    done: z.number().int().meta({ description: "Subtasks in a done status." }),
    cancelled: z.number().int().meta({ description: "Subtasks in a cancelled status." }),
    total: z.number().int().meta({ description: "All subtasks, cancelled ones included." }),
  })
  .meta({
    id: "SubtaskProgress",
    description:
      "A cancelled subtask isn't done, and isn't left to do either: the app shows done out of total minus cancelled.",
  });
export type SubtaskProgress = z.infer<typeof SubtaskProgressSchema>;

export const TaskSchema = z
  .object({
    id: IdSchema,
    title: z.string(),
    status: TaskStatusSchema,
    statusCategory: StatusCategorySchema.meta({
      description: "What the task's status means to the app (open, closed, started...). Read-only.",
    }),
    priority: TaskPrioritySchema,
    effectivePriority: TaskPrioritySchema.meta({
      description:
        "The most urgent of the task's own priority and the priorities of its open subtasks. Lists sort by it.",
    }),

    clientId: IdSchema.nullable(),
    clientName: z.string().nullable(),
    groupId: IdSchema.nullable().meta({ description: "The client's group. Read-only." }),
    projectId: IdSchema.nullable(),
    projectName: z.string().nullable(),
    parentId: IdSchema.nullable().meta({ description: "Set when this is a subtask." }),
    parentTitle: z
      .string()
      .nullable()
      .meta({ description: "The parent task's title, for a subtask." }),

    dueDate: DateSchema.nullable(),
    effectiveDueDate: DateSchema.nullable().meta({
      description:
        "The earliest of the task's own due date and the due dates of its open subtasks. Lists sort by it. Read-only.",
    }),
    remindAt: TimestampSchema.nullable().meta({ description: "When to show an alert." }),
    externalId: z.string().nullable().meta({ description: "Id of this task in another system." }),
    externalUrl: z
      .string()
      .nullable()
      .meta({ description: "Link to this task in another system." }),
    position: z.number(),
    agentAllowed: z.boolean().meta({
      description:
        "Marked as work an AI agent may do. Each task and subtask is marked on its own: marking a task doesn't cover its subtasks.",
    }),

    myDaySince: DateSchema.nullable().meta({
      description:
        "The day the task was put on My day, while it is there: it stays until it's done or cancelled, or taken off, so a date before today means it was left over from an earlier day. A task finished today still shows it for the rest of today. Null when the task isn't on My day. Read-only: change it with myDay.",
    }),
    tags: z.array(TaskTagSchema),
    checklistProgress: ProgressSchema,
    subtaskProgress: SubtaskProgressSchema,
    trackedSeconds: z.number().int().meta({
      description:
        "Time spent on the task, in seconds: its finished time entries added up, without its subtasks' or a running timer's. Read-only.",
    }),
    timerStartedAt: TimestampSchema.nullable().meta({
      description:
        "When the task's running timer started, or null when none runs. The time so far is now minus this. Read-only.",
    }),
    isStuck: z.boolean().meta({
      description:
        "In a status that counts for stuck (in progress and waiting ones by default), with no status change for the number of days set in Settings (14 by default).",
    }),

    createdAt: TimestampSchema.meta({ description: "When the task was created, or as corrected." }),
    updatedAt: TimestampSchema,
    statusChangedAt: TimestampSchema.meta({
      description:
        "The last status change. Moves with startedAt or endedAt when you correct the date it was set at.",
    }),
    startedAt: TimestampSchema.nullable().meta({
      description: "First move to in_progress, or as corrected.",
    }),
    endedAt: TimestampSchema.nullable().meta({
      description: "Move to done or cancelled, or as corrected.",
    }),
  })
  .meta({ id: "Task" });
export type Task = z.infer<typeof TaskSchema>;

export const ChecklistItemSchema = z
  .object({
    id: IdSchema,
    taskId: IdSchema,
    text: z.string(),
    done: z.boolean(),
    doneAt: TimestampSchema.nullable(),
    position: z.number(),
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
  })
  .meta({ id: "ChecklistItem" });
export type ChecklistItem = z.infer<typeof ChecklistItemSchema>;

export const TaskDateFieldSchema = z.enum(TASK_DATE_FIELDS).meta({ id: "TaskDateField" });
export const TaskChangeFieldSchema = z.enum(TASK_CHANGE_FIELDS).meta({ id: "TaskChangeField" });

export const TaskEventSchema = z
  .object({
    id: IdSchema,
    taskId: IdSchema,
    type: z.enum(TASK_EVENT_TYPES).meta({
      description:
        "What happened. created and status_changed use the statuses; date_changed and field_changed use field and the values before and after; the others name what was added, changed or removed in fromValue and toValue (a tag, a subtask's title, a note's label, a checklist step).",
    }),
    fromStatus: TaskStatusSchema.nullable().meta({ description: "For status_changed." }),
    toStatus: TaskStatusSchema.nullable().meta({ description: "For created and status_changed." }),
    field: z
      .union([TaskDateFieldSchema, TaskChangeFieldSchema])
      .nullable()
      .meta({ description: "For date_changed and field_changed: which date or field changed." }),
    fromValue: z.string().nullable().meta({
      description:
        "The value before, or what was removed. Dates and times are ISO 8601; a client, project or parent is its name as it was; agentAllowed is true or false.",
    }),
    toValue: z.string().nullable().meta({
      description:
        "The value after, or what was added or changed (e.g. the note an entry was added to).",
    }),
    sender: z.string().nullable().meta({
      description:
        'Who made the change, as the server log names them: "the app", an agent as it named itself in its User-Agent ("claude-agent (task #24)"), "a browser", or another program ("curl/8.7.1"). Null for changes the server made by itself, and for those made before it was recorded.',
    }),
    createdAt: TimestampSchema.meta({ description: "When it happened." }),
  })
  .meta({ id: "TaskEvent" });
export type TaskEvent = z.infer<typeof TaskEventSchema>;

export const TaskNoteEntrySchema = z
  .object({
    id: IdSchema,
    noteId: IdSchema,
    body: z.string().meta({ description: "In Markdown." }),
    createdAt: TimestampSchema.meta({ description: "When it was written: the entry's date." }),
    updatedAt: TimestampSchema.meta({ description: "Later than createdAt once it's edited." }),
    deletedAt: TimestampSchema.nullable(),
  })
  .meta({ id: "TaskNoteEntry" });
export type TaskNoteEntry = z.infer<typeof TaskNoteEntrySchema>;

export const TaskNoteSchema = z
  .object({
    id: IdSchema,
    taskId: IdSchema,
    label: z.string(),
    position: z.number(),
    entries: z
      .array(TaskNoteEntrySchema)
      .meta({ description: "Newest first. Entries marked as deleted are left out." }),
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
    deletedAt: TimestampSchema.nullable(),
  })
  .meta({ id: "TaskNote", description: "A named note with its own dated entries." });
export type TaskNote = z.infer<typeof TaskNoteSchema>;

export const TaskNoteListSchema = listOf(TaskNoteSchema, "TaskNoteList");
export type TaskNoteList = z.infer<typeof TaskNoteListSchema>;

const taskNotesField = z
  .array(TaskNoteSchema)
  .meta({ description: "In their order. Notes marked as deleted are left out." });

export const SubtaskSchema = TaskSchema.extend({ notes: taskNotesField }).meta({
  id: "Subtask",
  description: "A subtask as its parent's details list it: the task with its notes.",
});
export type Subtask = z.infer<typeof SubtaskSchema>;

export const AgentChatSchema = z
  .object({
    chatId: z.string().meta({ description: "The claude chat's id, to resume it." }),
    folder: z.string().meta({ description: "The folder the chat runs in." }),
    effort: AgentEffortSchema.nullable().meta({
      description:
        "The effort the chat was started with, and is resumed at. null: claude's default.",
    }),
    startedAt: TimestampSchema.meta({ description: "When the task was first sent to it." }),
  })
  .meta({
    id: "AgentChat",
    description:
      "The claude chat the task was sent to (Send to agent). Sending the task again resumes it.",
  });
export type AgentChat = z.infer<typeof AgentChatSchema>;

export const TaskDetailSchema = TaskSchema.extend({
  parent: z.object({ id: IdSchema, title: z.string() }).nullable(),
  agentChat: AgentChatSchema.nullable(),
  notes: taskNotesField,
  checklist: z.array(ChecklistItemSchema),
  subtasks: z
    .array(SubtaskSchema)
    .meta({ description: "In the task panel's order, each with its notes." }),
  events: z.array(TaskEventSchema).meta({ description: "History, oldest first." }),
  timeEntries: z.array(TimeEntrySchema).meta({
    description: "Time spent, newest first, a running timer included. Deleted ones are left out.",
  }),
}).meta({ id: "TaskDetail" });
export type TaskDetail = z.infer<typeof TaskDetailSchema>;

export const TaskListSchema = listOf(TaskSchema, "TaskList");
export type TaskList = z.infer<typeof TaskListSchema>;

// ---------------------------------------------------------------------------
// What the API accepts
// ---------------------------------------------------------------------------

/** A corrected date: any time zone, stored in UTC. */
const correctedDate = z.iso.datetime({ offset: true });

const taskFields = {
  title: z.string().trim().min(1).max(500).meta({ example: "Fix the header on mobile" }),
  status: TaskStatusSchema,
  priority: TaskPrioritySchema,
  clientId: IdSchema.nullable().meta({ description: "Filled in from the project when left out." }),
  projectId: IdSchema.nullable(),
  parentId: IdSchema.nullable().meta({ description: "Makes this a subtask of that task." }),
  dueDate: DateSchema.nullable(),
  remindAt: z.iso.datetime({ offset: true }).nullable().meta({
    description:
      "When to show an alert. Any time zone; stored in UTC. Can't be in the past (error alert_in_past), except to send back an alert time the task already has.",
  }),
  externalId: z.string().trim().max(200).nullable(),
  externalUrl: z
    .url({ protocol: /^https?$/ })
    .max(2000)
    .nullable(),
  tags: z
    .array(z.string().trim().min(1).max(50))
    .max(20)
    .meta({ description: "Tag names. Tags that don't exist yet are created." }),
  agentAllowed: z.boolean().meta({
    description: "Marks the task as work an AI agent may do. Off by default.",
  }),
  myDay: z.boolean().meta({
    description:
      "true puts the task on My day, the tasks planned for today (at the bottom of the list); false takes it off. Unfinished tasks stay on My day from one day to the next. A done or cancelled task can't be put there (error task_closed).",
  }),
};

const noteLabel = z.string().trim().min(1).max(100).meta({ example: "Findings" });
const noteBody = z.string().trim().min(1).max(50_000).meta({ description: "In Markdown." });

export const TaskCreateSchema = z
  .object({
    title: taskFields.title,
    status: taskFields.status.optional(),
    priority: taskFields.priority.optional(),
    clientId: taskFields.clientId.optional(),
    projectId: taskFields.projectId.optional(),
    parentId: taskFields.parentId.optional(),
    dueDate: taskFields.dueDate.optional(),
    remindAt: taskFields.remindAt.optional(),
    externalId: taskFields.externalId.optional(),
    externalUrl: taskFields.externalUrl.optional(),
    tags: taskFields.tags.optional(),
    agentAllowed: taskFields.agentAllowed.optional(),
    myDay: taskFields.myDay.optional(),
    checklist: z
      .array(z.string().trim().min(1).max(500))
      .max(100)
      .optional()
      .meta({ description: "Checklist lines to start with." }),
    notes: z
      .array(
        z.object({
          label: noteLabel,
          body: noteBody.meta({ description: "The note's first entry, in Markdown." }),
        }),
      )
      .max(20)
      .optional()
      .meta({
        description:
          'Notes to start with, in this order, such as a "Description" of what needs doing.',
      }),
  })
  .meta({ id: "TaskCreate" });
export type TaskCreate = z.infer<typeof TaskCreateSchema>;

export const TaskUpdateSchema = z
  .object({
    title: taskFields.title.optional(),
    status: taskFields.status.optional(),
    priority: taskFields.priority.optional(),
    clientId: taskFields.clientId.optional(),
    projectId: taskFields.projectId.optional(),
    parentId: taskFields.parentId.optional(),
    dueDate: taskFields.dueDate.optional(),
    remindAt: taskFields.remindAt.optional(),
    externalId: taskFields.externalId.optional(),
    externalUrl: taskFields.externalUrl.optional(),
    tags: taskFields.tags.optional().meta({ description: "Replaces all of the task's tags." }),
    agentAllowed: taskFields.agentAllowed.optional(),
    myDay: taskFields.myDay.optional(),
    position: z.number().optional(),
    closeOpenSubtasks: z.boolean().optional().meta({
      description:
        "true: give the task's open subtasks the task's new status too (a done or cancelled one), each with its own history entry. Only for a task that is closed after the change (error subtasks_need_closed_task). Without it, open subtasks stay open, and the open view lists them on their own.",
    }),
    createdAt: correctedDate.optional().meta({ description: "Correct when the task was created." }),
    startedAt: correctedDate.nullable().optional().meta({
      description:
        "Correct when the task was started, or set it for a task that skipped In progress. Can't be cleared while the task is in progress.",
    }),
    endedAt: correctedDate.optional().meta({
      description:
        "Correct when a done or cancelled task ended. Send it with status to close a task at an earlier time.",
    }),
  })
  .meta({
    id: "TaskUpdate",
    description:
      "Corrected dates go into the history. They can't be in the future and must stay in order: created, then started, then ended (errors date_in_future, dates_out_of_order, ended_at_not_allowed, started_at_required).",
  });
export type TaskUpdate = z.infer<typeof TaskUpdateSchema>;

export const TaskOrderSchema = z
  .object({
    ids: z
      .array(IdSchema)
      .min(1)
      .max(500)
      .refine((ids) => new Set(ids).size === ids.length, "Each task may appear only once.")
      .meta({
        description:
          "Top-level tasks, or subtasks of one task, in the order they should have among themselves.",
      }),
    after: IdSchema.nullable().optional().meta({
      description:
        "Put them right after this task, a sibling that isn't one of them. The tasks after it move down to make room. Without it, they share out the places they have now.",
    }),
  })
  .meta({
    id: "TaskOrder",
    description:
      "The order set by dragging. Top-level tasks are listed by priority, then due date, then this order, then newest first, so it only orders tasks with the same priority and due date; a task's subtasks are listed in this order. The tasks keep their places relative to tasks that aren't sent.",
  });
export type TaskOrder = z.infer<typeof TaskOrderSchema>;

/** Ready-made filters. The web app's tabs use them, and so can integrations. */
export const TASK_VIEWS = [
  "open",
  "today",
  "upcoming",
  "stuck",
  "done",
  "cancelled",
  "closed",
  "all",
] as const;
export type TaskView = (typeof TASK_VIEWS)[number];

export const TASK_SORTS = [
  "smart",
  "position",
  "due",
  "created",
  "updated",
  "ended",
  "alert",
  "status_changed",
] as const;
export type TaskSort = (typeof TASK_SORTS)[number];

/** A query parameter that may be repeated: ?tagId=1&tagId=2 arrives as a list, ?tagId=1 as one value. */
function oneOrMany<T extends z.ZodType>(item: T) {
  // The list is tried first: a number check could turn a one-item list ["5"] into 5.
  return z.union([z.array(item), item]);
}

export const TaskListQuerySchema = z.object({
  view: z.enum(TASK_VIEWS).optional().meta({
    description:
      "open: in an open status (todo, in progress or waiting categories; the default); an open subtask of a closed task is listed on its own here. today: open and due today or earlier. upcoming: open and due in the next 7 days. stuck: in a status that counts for stuck, without a status change for the number of days set in Settings (14 by default). done: in a done status (not cancelled). cancelled: in a cancelled status. closed: in a done or cancelled status. all: everything.",
  }),
  status: z
    .union([TaskStatusSchema, z.array(TaskStatusSchema)])
    .optional()
    .meta({ description: "Only these statuses. Repeat the parameter for several." }),
  agentAllowed: z.enum(["true", "false"]).optional().meta({
    description:
      "true: only tasks marked as work an AI agent may do. false: only the others. Add includeSubtasks=true to get marked subtasks of tasks in the view too.",
  }),
  priority: oneOrMany(TaskPrioritySchema)
    .optional()
    .meta({ description: "Only these priorities. Repeat the parameter for several." }),
  groupId: oneOrMany(IdQuerySchema)
    .optional()
    .meta({ description: "Only tasks of clients in these groups. Repeat for several." }),
  clientId: oneOrMany(IdQuerySchema)
    .optional()
    .meta({ description: "Only tasks of these clients. Repeat for several." }),
  projectId: oneOrMany(IdQuerySchema)
    .optional()
    .meta({ description: "Only tasks of these projects. Repeat for several." }),
  parentId: IdQuerySchema.optional().meta({
    description: "Only the subtasks of this task. They're listed without includeSubtasks.",
  }),
  tagId: oneOrMany(IdQuerySchema).optional().meta({
    description: "Only tasks with these tags. Repeat for several; tagMatch says any or all.",
  }),
  tagMatch: z.enum(["any", "all"]).optional().meta({
    description:
      "With several tagId: any (default) lists tasks with at least one of them, all only tasks with every one.",
  }),
  q: z.string().trim().max(200).optional().meta({
    description:
      'Search. Each word must match somewhere: the task\'s number ("42" or "#42"), title, client, project, tag names, status label, priority (high, medium, low), CRM link or external id, due date or alert date (as stored, "2026-12-15" or "12-15", or written "15.12", "15.12.2026", "15 Dec", "15 Dec 2026"), or a note\'s label or entries.',
  }),
  includeSubtasks: z.enum(["true", "false"]).optional().meta({
    description:
      "Also list subtasks as their own rows. Off by default: then a subtask is listed only when its parent isn't in the view, e.g. a done subtask of an open task in view=done.",
  }),
  hasAlert: z.enum(["true", "false"]).optional().meta({
    description: "true: only tasks with an alert time (remindAt). false: only tasks without one.",
  }),
  today: DateSchema.optional().meta({
    description:
      "Today's date where you are, for the today and upcoming views. Defaults to the server's date.",
  }),
  sort: z.enum(TASK_SORTS).optional().meta({
    description:
      "smart (default): priority, then due date, then newest; a task counts as urgent as its most urgent open subtask (effectivePriority), and as due as its earliest open subtask (effectiveDueDate). position: the order subtasks have in the task panel. due: due date first. created, updated, ended: newest first. alert: earliest alert first. status_changed: longest without a status change first. The done, cancelled and closed views sort by end time unless set.",
  }),
  limit: z.coerce.number().int().min(1).max(1000).optional().meta({ description: "Default 500." }),
  offset: z.coerce.number().int().min(0).optional(),
});
export type TaskListQuery = z.input<typeof TaskListQuerySchema>;

export const ChecklistItemCreateSchema = z
  .object({ text: z.string().trim().min(1).max(500) })
  .meta({ id: "ChecklistItemCreate" });
export type ChecklistItemCreate = z.infer<typeof ChecklistItemCreateSchema>;

export const ChecklistItemUpdateSchema = z
  .object({
    text: z.string().trim().min(1).max(500).optional(),
    done: z.boolean().optional(),
    position: z.number().optional(),
  })
  .meta({ id: "ChecklistItemUpdate" });
export type ChecklistItemUpdate = z.infer<typeof ChecklistItemUpdateSchema>;

/** The list filters after validation (numbers converted, defaults not yet applied). */
export type TaskListFilters = z.output<typeof TaskListQuerySchema>;

export const TaskNoteCreateSchema = z
  .object({
    label: noteLabel,
    body: noteBody.meta({ description: "The first entry, in Markdown." }),
  })
  .meta({ id: "TaskNoteCreate" });
export type TaskNoteCreate = z.infer<typeof TaskNoteCreateSchema>;

export const TaskNoteUpdateSchema = z
  .object({
    label: noteLabel.optional(),
    position: z.number().optional().meta({ description: "Order in the task, lowest first." }),
  })
  .meta({ id: "TaskNoteUpdate" });
export type TaskNoteUpdate = z.infer<typeof TaskNoteUpdateSchema>;

export const TaskNoteEntryCreateSchema = z
  .object({ body: noteBody })
  .meta({ id: "TaskNoteEntryCreate" });
export type TaskNoteEntryCreate = z.infer<typeof TaskNoteEntryCreateSchema>;

export const TaskNoteEntryUpdateSchema = z
  .object({ body: noteBody })
  .meta({ id: "TaskNoteEntryUpdate" });
export type TaskNoteEntryUpdate = z.infer<typeof TaskNoteEntryUpdateSchema>;
