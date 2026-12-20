import { z } from "zod";
import { IdSchema, TimestampSchema } from "./common";

// Time tracking (#84): the time spent on a task, as entries, each a stretch of work with its own
// short note. A running timer is an entry with no end yet; a task has at most one.

export const TimeEntrySchema = z
  .object({
    id: IdSchema,
    taskId: IdSchema,
    startedAt: TimestampSchema,
    endedAt: TimestampSchema.nullable().meta({
      description: "null while the timer runs.",
    }),
    note: z.string().nullable().meta({ description: "What was done, in a few words." }),
    agent: z.string().nullable().meta({
      description:
        "The agent that tracked it, as it named itself in its User-Agent (claude-agent (task #12)); null when the user did.",
    }),
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
    deletedAt: TimestampSchema.nullable(),
  })
  .meta({ id: "TimeEntry", description: "One stretch of work on a task." });
export type TimeEntry = z.infer<typeof TimeEntrySchema>;

const note = z
  .string()
  .trim()
  .max(500)
  .nullable()
  .meta({ description: "What was done, in a few words. Empty clears it." });
const moment = z.iso.datetime({ offset: true });

export const TimerStartSchema = z.object({ note: note.optional() }).meta({ id: "TimerStart" });
export type TimerStart = z.infer<typeof TimerStartSchema>;

export const TimerStopSchema = z
  .object({
    note: note.optional().meta({
      description: "What was done. Replaces the note given at the start; left out, that one stays.",
    }),
  })
  .meta({ id: "TimerStop" });
export type TimerStop = z.infer<typeof TimerStopSchema>;

export const TimeEntryCreateSchema = z
  .object({
    startedAt: moment.meta({ description: "Any time zone; stored in UTC." }),
    endedAt: moment.meta({ description: "After startedAt, and not in the future." }),
    note: note.optional(),
  })
  .meta({ id: "TimeEntryCreate", description: "Time spent, entered by hand." });
export type TimeEntryCreate = z.infer<typeof TimeEntryCreateSchema>;

export const TimeEntryUpdateSchema = z
  .object({
    startedAt: moment.optional(),
    endedAt: moment.optional().meta({
      description: "Sent for a running entry, it stops the timer at that time.",
    }),
    note: note.optional(),
  })
  .meta({ id: "TimeEntryUpdate" });
export type TimeEntryUpdate = z.infer<typeof TimeEntryUpdateSchema>;

/** Seconds between two ISO times, rounded down. */
export function secondsBetween(from: string, to: string): number {
  return Math.max(0, Math.floor((Date.parse(to) - Date.parse(from)) / 1000));
}

/**
 * A length of time in hours and minutes, as a list or a history shows it: "45m", "1h 5m", "3h";
 * under a minute, "<1m" (and none, "0m"). With seconds, "1h 5m 12s".
 */
export function formatDuration(totalSeconds: number, { seconds = false } = {}): string {
  const whole = Math.max(0, Math.floor(totalSeconds));
  if (!seconds && whole > 0 && whole < 60) return "<1m";
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = whole % 60;
  const parts = [h > 0 ? `${h}h` : null, m > 0 || (!seconds && h === 0) ? `${m}m` : null];
  if (seconds && (s > 0 || (h === 0 && m === 0))) parts.push(`${s}s`);
  return parts.filter(Boolean).join(" ");
}
