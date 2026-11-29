import { z } from "zod";
import { ColorSchema, IdSchema, listOf, TimestampSchema } from "./common";

export const GroupSchema = z
  .object({
    id: IdSchema,
    name: z.string(),
    color: ColorSchema,
    position: z.number().int(),
    deletedAt: TimestampSchema.nullable(),
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
  })
  .meta({
    id: "Group",
    description: "Where work comes from, e.g. Netivo, My clients or Internal.",
  });
export type Group = z.infer<typeof GroupSchema>;

const groupFields = {
  name: z.string().trim().min(1).max(100).meta({ example: "Netivo" }),
  color: ColorSchema,
  position: z.number().int().meta({ description: "Sort order, lowest first." }),
};

export const GroupCreateSchema = z
  .object({
    name: groupFields.name,
    color: groupFields.color.optional(),
    position: groupFields.position.optional(),
  })
  .meta({ id: "GroupCreate" });
export type GroupCreate = z.infer<typeof GroupCreateSchema>;

export const GroupUpdateSchema = z
  .object({
    name: groupFields.name.optional(),
    color: groupFields.color.optional(),
    position: groupFields.position.optional(),
  })
  .meta({ id: "GroupUpdate" });
export type GroupUpdate = z.infer<typeof GroupUpdateSchema>;

export const GroupListSchema = listOf(GroupSchema, "GroupList");
export type GroupList = z.infer<typeof GroupListSchema>;
