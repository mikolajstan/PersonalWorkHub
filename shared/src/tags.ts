import { z } from "zod";
import { ColorSchema, IdSchema, listOf, TimestampSchema } from "./common";

export const TagSchema = z
  .object({
    id: IdSchema,
    name: z.string(),
    color: ColorSchema,
    position: z.number().meta({ description: "The order set in Settings, lowest first." }),
    taskCount: z.number().int().meta({ description: "Tasks that have this tag." }),
    deletedAt: TimestampSchema.nullable(),
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
  })
  .meta({ id: "Tag" });
export type Tag = z.infer<typeof TagSchema>;

const tagName = z.string().trim().min(1).max(50).meta({ example: "SEO" });

export const TagCreateSchema = z
  .object({ name: tagName, color: ColorSchema.optional() })
  .meta({ id: "TagCreate" });
export type TagCreate = z.infer<typeof TagCreateSchema>;

export const TagUpdateSchema = z
  .object({
    name: tagName.optional(),
    color: ColorSchema.optional(),
    position: z
      .number()
      .optional()
      .meta({ description: "The tag's place in lists, lowest first." }),
  })
  .meta({ id: "TagUpdate" });
export type TagUpdate = z.infer<typeof TagUpdateSchema>;

export const TagListSchema = listOf(TagSchema, "TagList");
export type TagList = z.infer<typeof TagListSchema>;
