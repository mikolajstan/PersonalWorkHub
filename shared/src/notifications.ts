import { z } from "zod";
import { IdSchema, TimestampSchema } from "./common";
import { NOTIFICATION_KINDS } from "./domain";

export const NotificationKindSchema = z.enum(NOTIFICATION_KINDS).meta({
  id: "NotificationKind",
  description:
    "alert: a task's alert time came. deleted: something was marked as deleted. error: the API refused a change.",
});

export const NotificationSchema = z
  .object({
    id: IdSchema,
    kind: NotificationKindSchema,
    title: z.string().meta({ example: "Send the offer" }),
    message: z.string().nullable().meta({
      description:
        "More about it: for an alert, the task's client and project; for an error, what went wrong.",
      example: "Bistro Nowak · Website",
    }),
    taskId: IdSchema.nullable().meta({ description: "The task it's about, if any." }),
    remindAt: TimestampSchema.nullable().meta({
      description: "For an alert: the alert time it was for. Each alert time gives one alert.",
    }),
    undoPath: z.string().nullable().meta({
      description: "For something deleted: the API path that restores it, to POST to.",
      example: "/api/task-notes/3/restore",
    }),
    canSnooze: z.boolean().meta({
      description:
        "For an alert: the task is still open and this is still its alert time, so it can be moved later.",
    }),
    createdAt: TimestampSchema.meta({ description: "When it happened. For an alert, its time." }),
    poppedUpAt: TimestampSchema.nullable().meta({
      description: "When a pop-up showed it, in any browser. Each notification pops up once.",
    }),
    readAt: TimestampSchema.nullable().meta({
      description:
        "When it was read. Deleted and error notifications are read from the start, since the app showed them as they happened.",
    }),
    undoneAt: TimestampSchema.nullable().meta({
      description: "For something deleted: when it was restored through undoPath.",
    }),
    purgedAt: TimestampSchema.nullable().meta({
      description:
        "For something deleted: when it was deleted permanently, so it can't be restored any more.",
    }),
    purgePath: z.string().nullable().meta({
      description:
        "For a deleted note or note entry that can still be restored: the API path that deletes it permanently, to DELETE.",
      example: "/api/task-notes/3/permanently",
    }),
  })
  .meta({ id: "Notification" });
export type Notification = z.infer<typeof NotificationSchema>;

export const NotificationListQuerySchema = z.object({
  kind: NotificationKindSchema.optional(),
  unread: z
    .enum(["true", "false"])
    .optional()
    .meta({ description: "true: only unread notifications. false: only read ones." }),
  limit: z.coerce.number().int().min(1).max(200).optional().meta({ description: "Default 50." }),
  offset: z.coerce.number().int().min(0).optional(),
});
export type NotificationListQuery = z.infer<typeof NotificationListQuerySchema>;

export const NotificationListSchema = z
  .object({
    items: z.array(NotificationSchema).meta({ description: "Newest first." }),
    total: z.number().int().meta({
      description: "How many notifications match. Can be more than `items` when a limit applies.",
    }),
    unread: z.number().int().meta({
      description: "How many notifications are unread, of any kind: the number on the bell.",
    }),
  })
  .meta({ id: "NotificationList" });
export type NotificationList = z.infer<typeof NotificationListSchema>;

export const NotificationUpdateSchema = z
  .object({ read: z.boolean() })
  .meta({ id: "NotificationUpdate" });
export type NotificationUpdate = z.infer<typeof NotificationUpdateSchema>;

export const NotificationReadAllSchema = z
  .object({
    upToId: IdSchema.meta({
      description:
        "Marks unread notifications up to this id, so one that arrived after you looked stays unread.",
    }),
  })
  .meta({ id: "NotificationReadAll" });
export type NotificationReadAll = z.infer<typeof NotificationReadAllSchema>;

export const NotificationReadAllResultSchema = z
  .object({ marked: z.number().int().meta({ description: "How many were marked as read." }) })
  .meta({ id: "NotificationReadAllResult" });
