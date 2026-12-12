import { z } from "zod";
import { ColorSchema, DateSchema, IdSchema } from "./common";
import { TaskSchema } from "./tasks";

/** True for names like "Europe/Warsaw" that this computer's time zone database knows. */
function isTimeZone(name: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

export const DashboardQuerySchema = z.object({
  weeks: z.coerce.number().int().min(1).max(104).optional().meta({
    description: "How many weeks the charts cover, this week included. Default 12.",
  }),
  timeZone: z
    .string()
    .refine(isTimeZone, "Unknown time zone, expected a name like Europe/Warsaw")
    .optional()
    .meta({
      description:
        "Your time zone. Days and weeks (starting on Monday) are counted in it. Defaults to the server's.",
      example: "Europe/Warsaw",
    }),
});
export type DashboardQuery = z.input<typeof DashboardQuerySchema>;

const count = z.number().int();

export const DashboardGroupSchema = z
  .object({
    id: IdSchema.nullable().meta({
      description: "null for tasks without a client, or whose client has no group.",
    }),
    name: z.string(),
    color: ColorSchema,
  })
  .meta({ id: "DashboardGroup" });
export type DashboardGroup = z.infer<typeof DashboardGroupSchema>;

export const DashboardWeekSchema = z
  .object({
    weekStart: DateSchema.meta({ description: "The Monday the week starts on." }),
    done: z
      .array(z.object({ groupId: IdSchema.nullable(), count }))
      .meta({ description: "Tasks finished that week, per group. Groups with none are left out." }),
  })
  .meta({ id: "DashboardWeek" });
export type DashboardWeek = z.infer<typeof DashboardWeekSchema>;

export const DashboardClientSchema = z
  .object({
    clientId: IdSchema.nullable().meta({ description: "null for tasks without a client." }),
    name: z.string(),
    groupId: IdSchema.nullable(),
    color: ColorSchema.meta({ description: "The colour of the client's group." }),
    deleted: z.boolean(),
    count: count.meta({ description: "Open tasks, subtasks included." }),
  })
  .meta({ id: "DashboardClient" });
export type DashboardClient = z.infer<typeof DashboardClientSchema>;

export const DurationBucketSchema = z
  .object({
    label: z.string().meta({ example: "1–2 hours" }),
    minSeconds: count,
    maxSeconds: count
      .nullable()
      .meta({ description: "null for the last, open-ended bucket. The bucket ends before it." }),
    count,
  })
  .meta({ id: "DurationBucket" });
export type DurationBucket = z.infer<typeof DurationBucketSchema>;

export const DashboardSchema = z
  .object({
    timeZone: z.string(),
    today: DateSchema.meta({ description: "Today's date in that time zone." }),
    weeks: count,
    stuckAfterDays: count,
    summary: z.object({
      open: count.meta({ description: "Open tasks, subtasks included." }),
      openSubtasks: count.meta({ description: "The part of open that are subtasks." }),
      dueToday: count.meta({
        description: "Open tasks and subtasks due today or earlier (the Today view).",
      }),
      overdue: count.meta({ description: "The part of dueToday due before today." }),
      stuck: count.meta({ description: "Stuck tasks and subtasks (the Stuck view)." }),
      doneThisWeek: count.meta({
        description:
          "Tasks and subtasks finished this week, from Monday. Cancelled ones don't count.",
      }),
    }),
    groups: z.array(DashboardGroupSchema).meta({
      description: "Every group in order, then one for tasks with no group: the chart's series.",
    }),
    finishedPerWeek: z.array(DashboardWeekSchema).meta({
      description:
        "One entry per week, oldest first. Counts tasks and subtasks moved to Done, not cancelled ones.",
    }),
    openPerClient: z.array(DashboardClientSchema).meta({
      description: "Every client with open tasks, most first.",
    }),
    durations: z
      .object({
        tracked: count.meta({
          description: "Tasks and subtasks finished in the period with time tracked on them.",
        }),
        notTracked: count.meta({
          description: "Tasks and subtasks finished in the period with no time tracked on them.",
        }),
        medianSeconds: count.nullable().meta({
          description:
            "Half the tracked tasks took less time than this. null when none has time tracked.",
        }),
        buckets: z.array(DurationBucketSchema),
      })
      .meta({
        description:
          "The time tracked on the tasks finished in the period: each task's own entries, so a subtask's time counts for the subtask, not its parent.",
      }),
    stuckTasks: z.array(TaskSchema).meta({
      description: "The 5 tasks stuck the longest, longest first.",
    }),
  })
  .meta({ id: "Dashboard" });
export type Dashboard = z.infer<typeof DashboardSchema>;
