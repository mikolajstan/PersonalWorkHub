import { z } from "zod";
import { DateSchema, IdSchema } from "./common";
import { TaskSchema } from "./tasks";

// My day: the tasks planned for today, picked by hand and kept in an order of their own.

export const MyDaySchema = z
  .object({
    today: DateSchema.meta({
      description:
        "Today's date on the computer the app runs on. My day changes over at midnight there.",
    }),
    items: z.array(TaskSchema).meta({
      description:
        "The tasks on My day, in the order set by dragging (the newest at the bottom). Unfinished tasks of earlier days are still there: their myDaySince is before today. Tasks finished today come with them and drop off tomorrow. Subtasks are listed on their own.",
    }),
  })
  .meta({
    id: "MyDay",
    description:
      "The tasks planned for today. The order is separate from the order on the Tasks page.",
  });
export type MyDay = z.infer<typeof MyDaySchema>;

export const MyDayOrderSchema = z
  .object({
    ids: z
      .array(IdSchema)
      .min(1)
      .max(500)
      .refine((ids) => new Set(ids).size === ids.length, "Each task may appear only once.")
      .meta({ description: "Tasks on My day, in the order they should have among themselves." }),
  })
  .meta({
    id: "MyDayOrder",
    description:
      "The order set by dragging on My day. The tasks keep their places relative to tasks that aren't sent.",
  });
export type MyDayOrder = z.infer<typeof MyDayOrderSchema>;
