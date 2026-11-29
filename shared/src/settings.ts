import { z } from "zod";
import { TimestampSchema } from "./common";
import { STUCK_AFTER_DAYS_MAX, STUCK_AFTER_DAYS_MIN } from "./domain";

const stuckAfterDays = z.number().int().min(STUCK_AFTER_DAYS_MIN).max(STUCK_AFTER_DAYS_MAX).meta({
  description:
    "After how many days without a status change an In progress or Waiting task counts as stuck.",
  example: 14,
});

export const SettingsSchema = z
  .object({ stuckAfterDays, updatedAt: TimestampSchema })
  .meta({ id: "Settings", description: "Settings for the whole app." });
export type Settings = z.infer<typeof SettingsSchema>;

export const SettingsUpdateSchema = z
  .object({ stuckAfterDays: stuckAfterDays.optional() })
  .meta({ id: "SettingsUpdate" });
export type SettingsUpdate = z.infer<typeof SettingsUpdateSchema>;
