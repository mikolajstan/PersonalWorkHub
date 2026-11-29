import { z } from "zod";
import { COLORS } from "./domain";

export const IdSchema = z.number().int().positive();

export const TimestampSchema = z.iso.datetime().meta({
  description: "Moment in time, ISO 8601 in UTC.",
  example: "2026-11-29T14:05:00.000Z",
});

export const DateSchema = z.iso.date().meta({
  description: "Calendar date, YYYY-MM-DD, with no time zone.",
  example: "2026-12-01",
});

export const ColorSchema = z.enum(COLORS).meta({ id: "Color" });

/** Path parameters of routes like /clients/:id. Query strings and paths are text, so coerce. */
export const IdParamsSchema = z.object({
  id: z.coerce.number().int().positive().meta({ description: "Id of the record.", example: 1 }),
});

/** Query flag accepted by every list of things that can be marked as deleted. */
export const IncludeDeletedSchema = z
  .enum(["true", "false"])
  .optional()
  .meta({ description: "Also list records marked as deleted." });

/** A positive id passed in a query string, e.g. ?clientId=3 */
export const IdQuerySchema = z.coerce.number().int().positive();

/** Every list answers with the same envelope, so more information can be added later. */
export function listOf<T extends z.ZodType>(item: T, id: string) {
  return z
    .object({
      items: z.array(item),
      total: z.number().int().meta({
        description: "How many records match. Can be more than `items` when a limit applies.",
      }),
    })
    .meta({ id });
}
