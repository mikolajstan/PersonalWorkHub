import { z } from "zod";
import { TimestampSchema } from "./common";
import { STUCK_AFTER_DAYS_MAX, STUCK_AFTER_DAYS_MIN } from "./domain";

const stuckAfterDays = z.number().int().min(STUCK_AFTER_DAYS_MIN).max(STUCK_AFTER_DAYS_MAX).meta({
  description:
    "After how many days without a status change an In progress or Waiting task counts as stuck.",
  example: 14,
});

/** How much the server log shows. "debug" adds the entries only needed to look into a problem. */
export const LOG_LEVELS = ["info", "debug"] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

const logLevel = z.enum(LOG_LEVELS).meta({
  description:
    "How much the server log shows. debug adds the requests the app makes on its own (health checks, 304 answers), what each change sent, and the size of each answer. It starts at LOG_LEVEL from .env (info if not set) whenever the server starts; a change here lasts until the server restarts.",
  example: "info",
});

export const SettingsSchema = z
  .object({ stuckAfterDays, logLevel, updatedAt: TimestampSchema })
  .meta({ id: "Settings", description: "Settings for the whole app." });
export type Settings = z.infer<typeof SettingsSchema>;

export const SettingsUpdateSchema = z
  .object({ stuckAfterDays: stuckAfterDays.optional(), logLevel: logLevel.optional() })
  .meta({ id: "SettingsUpdate" });
export type SettingsUpdate = z.infer<typeof SettingsUpdateSchema>;
