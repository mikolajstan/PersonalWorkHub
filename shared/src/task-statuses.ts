import { z } from "zod";
import { ColorSchema, IdSchema, listOf, TimestampSchema } from "./common";
import { STATUS_CATEGORIES, STATUS_KEY_PATTERN } from "./domain";

export const StatusCategorySchema = z.enum(STATUS_CATEGORIES).meta({
  id: "StatusCategory",
  description:
    "What a status means to the app. todo, in_progress and waiting are open; done and cancelled close a task (setting endedAt). The first move into in_progress sets startedAt. Only done counts as done in the statistics.",
  example: "in_progress",
});

export const StatusKeySchema = z.string().regex(STATUS_KEY_PATTERN).meta({
  description:
    "A status's key: lowercase letters, digits and underscores, starting with a letter. The five built-in keys are todo, in_progress, waiting, done and cancelled.",
  example: "in_review",
});

export const TaskStatusDefinitionSchema = z
  .object({
    id: IdSchema,
    key: StatusKeySchema.meta({ description: "What tasks store in status. Never changes." }),
    label: z.string(),
    color: ColorSchema,
    category: StatusCategorySchema,
    position: z.number().int().meta({ description: "Sort order in menus, lowest first." }),
    isDefault: z.boolean().meta({
      description:
        "The status the app's own buttons use for its category: new tasks and Reopen (todo), the done circle (done), Cancel task (cancelled). One per category.",
    }),
    countsForStuck: z.boolean().meta({
      description:
        "A task in this status counts as stuck after the number of days set in Settings without a status change.",
    }),
    taskCount: z
      .number()
      .int()
      .meta({ description: "How many tasks (subtasks included) have this status now." }),
    deletedAt: TimestampSchema.nullable().meta({
      description: "When the status was retired. Retired statuses can't be picked any more.",
    }),
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
  })
  .meta({
    id: "TaskStatusDefinition",
    description: "One of the statuses a task can have, as listed in Settings.",
  });
export type TaskStatusDefinition = z.infer<typeof TaskStatusDefinitionSchema>;

const statusFields = {
  label: z.string().trim().min(1).max(40).meta({ example: "In review" }),
  color: ColorSchema,
  category: StatusCategorySchema,
  position: z.number().int().meta({ description: "Sort order in menus, lowest first." }),
  countsForStuck: z.boolean(),
};

export const TaskStatusCreateSchema = z
  .object({
    label: statusFields.label,
    category: statusFields.category,
    key: StatusKeySchema.optional().meta({
      description: 'Made from the label if left out ("In review" becomes in_review).',
    }),
    color: statusFields.color.optional(),
    position: statusFields.position.optional(),
    countsForStuck: statusFields.countsForStuck.optional().meta({
      description: "Defaults to true for in_progress and waiting, false otherwise.",
    }),
  })
  .meta({ id: "TaskStatusCreate" });
export type TaskStatusCreate = z.infer<typeof TaskStatusCreateSchema>;

export const TaskStatusUpdateSchema = z
  .object({
    label: statusFields.label.optional(),
    color: statusFields.color.optional(),
    category: statusFields.category.optional().meta({
      description: "Only while no task has ever had this status (error status_used).",
    }),
    position: statusFields.position.optional(),
    countsForStuck: statusFields.countsForStuck.optional(),
    isDefault: z.literal(true).optional().meta({
      description: "Make this the default of its category, in place of the current one.",
    }),
  })
  .meta({ id: "TaskStatusUpdate" });
export type TaskStatusUpdate = z.infer<typeof TaskStatusUpdateSchema>;

export const TaskStatusRetireQuerySchema = z.object({
  moveTasksTo: StatusKeySchema.optional().meta({
    description:
      "Where the tasks that have this status go, each with a status change in its history. Needed when any task has it (error status_in_use).",
  }),
});

export const TaskStatusListSchema = listOf(TaskStatusDefinitionSchema, "TaskStatusList");
export type TaskStatusList = z.infer<typeof TaskStatusListSchema>;
