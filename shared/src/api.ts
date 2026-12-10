import { z } from "zod";

/** Every error the API returns has this shape, whatever went wrong. */
export const ApiErrorSchema = z
  .object({
    error: z.object({
      code: z.string().meta({
        description: "Stable, machine-readable error code.",
        example: "not_found",
      }),
      message: z.string().meta({
        description: "Human-readable explanation.",
        example: "No API route for GET /api/nope",
      }),
      details: z.unknown().optional().meta({
        description: "Extra information, e.g. which fields failed validation.",
      }),
    }),
  })
  .meta({ id: "ApiError" });
export type ApiError = z.infer<typeof ApiErrorSchema>;

export const HealthSchema = z
  .object({
    status: z.literal("ok"),
    version: z.string().meta({ example: "0.8.0" }),
    time: z.iso.datetime().meta({ description: "Current server time (UTC)." }),
  })
  .meta({ id: "Health" });
export type Health = z.infer<typeof HealthSchema>;
