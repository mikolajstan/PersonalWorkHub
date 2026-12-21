import { z } from "zod";
import { COLORS, type HexColor } from "./domain";

export const IdSchema = z.number().int().positive();

export const TimestampSchema = z.iso.datetime().meta({
  description: "Moment in time, ISO 8601 in UTC.",
  example: "2026-11-29T14:05:00.000Z",
});

export const DateSchema = z.iso.date().meta({
  description: "Calendar date, YYYY-MM-DD, with no time zone.",
  example: "2026-12-01",
});

/** True for names like "Europe/Warsaw" that this computer's time zone database knows. */
function isTimeZone(name: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

/** A time zone name such as "Europe/Warsaw". Routes that count days in the caller's zone take it. */
export const TimeZoneSchema = z
  .string()
  .refine(isTimeZone, "Unknown time zone, expected a name like Europe/Warsaw");

/** A hand-picked colour. Either case is accepted, and it's stored in lowercase. */
const HexColorSchema = z
  .templateLiteral(["#", z.string().regex(/^[0-9a-fA-F]{6}$/)])
  .overwrite((color) => color.toLowerCase() as HexColor)
  // The API description can't see inside a template literal, so it gets the pattern spelled out.
  .meta({ pattern: "^#[0-9a-fA-F]{6}$" });

export const ColorSchema = z.union([z.enum(COLORS), HexColorSchema]).meta({
  id: "Color",
  description:
    'One of the ready-made colours (light and dark shades come with it), or any colour as hex, e.g. "#3a7bd5".',
  example: "blue",
});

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
