import { z } from "zod";
import { DateSchema, IdSchema, TimeZoneSchema, TimestampSchema } from "./common";
import { TaskStatusSchema } from "./tasks";
import { StatusCategorySchema } from "./task-statuses";

// The review of past days: what was worked on in a range of days, from the tracked time and the
// notes written in it.

/** The longest range the review covers, in days. */
export const REVIEW_MAX_DAYS = 366;

export const ReviewQuerySchema = z
  .object({
    from: DateSchema.optional().meta({
      description:
        "The first day of the range. Default: yesterday, or `to` when only that is given.",
    }),
    to: DateSchema.optional().meta({
      description: "The last day of the range, included. Default: `from`.",
    }),
    timeZone: TimeZoneSchema.optional().meta({
      description:
        "Your time zone. A day is a calendar day in it, and an entry belongs to the day it started on. Defaults to the server's.",
      example: "Europe/Warsaw",
    }),
  })
  .meta({ id: "ReviewQuery" });
export type ReviewQuery = z.input<typeof ReviewQuerySchema>;

export const ReviewEntrySchema = z
  .object({
    id: IdSchema,
    startedAt: TimestampSchema,
    endedAt: TimestampSchema.nullable().meta({ description: "null while its timer still runs." }),
    seconds: z.number().int().min(0).meta({
      description: "How long it lasted. For an entry whose timer still runs, the time so far.",
    }),
    note: z.string().nullable().meta({ description: "What was done, as written when it stopped." }),
    agent: z.string().nullable().meta({
      description: "The agent that tracked it, as it named itself; null for time you tracked.",
    }),
  })
  .meta({ id: "ReviewEntry" });
export type ReviewEntry = z.infer<typeof ReviewEntrySchema>;

export const ReviewNoteSchema = z
  .object({
    id: IdSchema.meta({ description: "Id of the note's entry, the part written in the range." }),
    noteId: IdSchema,
    label: z.string().meta({ description: "The note's label." }),
    body: z.string().meta({ description: "What was written, in Markdown." }),
    createdAt: TimestampSchema.meta({ description: "When it was written." }),
  })
  .meta({ id: "ReviewNote" });
export type ReviewNote = z.infer<typeof ReviewNoteSchema>;

export const ReviewTaskSchema = z
  .object({
    id: IdSchema,
    title: z.string(),
    parentId: IdSchema.nullable().meta({ description: "The task this is a subtask of." }),
    status: TaskStatusSchema,
    statusLabel: z.string(),
    statusCategory: StatusCategorySchema,
    clientId: IdSchema.nullable(),
    clientName: z.string().nullable(),
    projectId: IdSchema.nullable(),
    projectName: z.string().nullable(),
    endedAt: TimestampSchema.nullable().meta({
      description:
        "When the task was finished or cancelled, if that happened in the range; otherwise null.",
    }),
    trackedSeconds: z.number().int().min(0).meta({
      description: "The time tracked on this task in the range (its entries added up).",
    }),
    entries: z.array(ReviewEntrySchema).meta({
      description: "The time entries that started in the range, the latest first.",
    }),
    notes: z.array(ReviewNoteSchema).meta({
      description: "The note entries written in the range, the latest first.",
    }),
    plannedDays: z.array(DateSchema).meta({
      description: "The days of the range the task was on My day, in order.",
    }),
  })
  .meta({ id: "ReviewTask" });
export type ReviewTask = z.infer<typeof ReviewTaskSchema>;

export const ReviewDaySchema = z
  .object({
    date: DateSchema,
    trackedSeconds: z.number().int().min(0),
    entries: z.number().int().min(0),
  })
  .meta({ id: "ReviewDay" });
export type ReviewDay = z.infer<typeof ReviewDaySchema>;

const count = z.number().int().min(0);

export const ReviewSchema = z
  .object({
    from: DateSchema,
    to: DateSchema,
    timeZone: z.string(),
    totals: z.object({
      trackedSeconds: count.meta({ description: "All the time entries of the range added up." }),
      entries: count,
      tasksWorked: count.meta({ description: "Tasks with time tracked in the range." }),
      notes: count.meta({ description: "Note entries written in the range." }),
      finished: count.meta({ description: "Tasks moved to a done status in the range." }),
      cancelled: count.meta({ description: "Tasks cancelled in the range." }),
    }),
    days: z.array(ReviewDaySchema).meta({
      description: "Every day of the range, also the ones with nothing tracked.",
    }),
    tasks: z.array(ReviewTaskSchema).meta({
      description:
        "Tasks with time tracked in the range, the one with the latest entry first. Subtasks are listed on their own.",
    }),
    otherTasks: z.array(ReviewTaskSchema).meta({
      description:
        "Tasks with no time tracked in the range that had a note written, were finished or cancelled, or were on My day. The latest activity first.",
    }),
  })
  .meta({
    id: "Review",
    description:
      "What was worked on in a range of days: the tracked time with its notes, per task, and the notes written in it.",
  });
export type Review = z.infer<typeof ReviewSchema>;

export const ReviewSummarySchema = z
  .object({
    from: DateSchema,
    to: DateSchema,
    model: z.string().meta({ description: "The model that wrote it.", example: "haiku" }),
    summary: z.string().meta({ description: "The summary, in Markdown." }),
    entries: count.meta({ description: "How many time entries were sent to the agent." }),
    notes: count.meta({ description: "How many note entries were sent to the agent." }),
    createdAt: TimestampSchema,
  })
  .meta({
    id: "ReviewSummary",
    description: "An agent's summary of the range. It isn't saved.",
  });
export type ReviewSummary = z.infer<typeof ReviewSummarySchema>;
