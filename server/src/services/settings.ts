import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import type { Settings, SettingsUpdate } from "@workhub/shared";
import type { DbOrTx } from "../db";
import { settings } from "../db/schema";
import { getLogLevel, setLogLevel, setLogRetentionDays } from "../lib/log";
import { nowIso } from "../lib/time";
import { DEFAULT_REVIEW_SUMMARY_PROMPT } from "./review-summary-prompt";

/** The agent guidelines until you change them in Settings. */
export const DEFAULT_AGENT_GUIDELINES = readFileSync(
  new URL("./agent-guidelines.md", import.meta.url),
  "utf8",
);

/**
 * The app's settings. They live in one row, created with its defaults by migration 0004, except
 * the log level, which belongs to the running server (lib/log.ts).
 */
export function getSettings(db: DbOrTx): Settings {
  const row = db.select().from(settings).where(eq(settings.id, 1)).get();
  if (!row) throw new Error("The settings row is missing. Was migration 0004 applied?");
  // Guidelines saved with the same text as the built-in one are the built-in one: e.g. a change
  // saved in Settings before the app's own text caught up with it. They then follow its updates.
  const own =
    row.agentGuidelines !== null && row.agentGuidelines.trim() !== DEFAULT_AGENT_GUIDELINES.trim()
      ? row.agentGuidelines
      : null;
  // The same for the review's summary request.
  const ownSummaryPrompt =
    row.reviewSummaryPrompt !== null &&
    row.reviewSummaryPrompt.trim() !== DEFAULT_REVIEW_SUMMARY_PROMPT.trim()
      ? row.reviewSummaryPrompt
      : null;
  return {
    stuckAfterDays: row.stuckAfterDays,
    logLevel: getLogLevel(),
    logRetentionDays: row.logRetentionDays,
    backupRetentionDays: row.backupRetentionDays,
    terminalEnabled: row.terminalEnabled,
    mcpEnabled: row.mcpEnabled,
    agentGuidelines: own ?? DEFAULT_AGENT_GUIDELINES,
    agentGuidelinesDefault: own === null,
    reviewSummaryPrompt: ownSummaryPrompt ?? DEFAULT_REVIEW_SUMMARY_PROMPT,
    reviewSummaryPromptDefault: ownSummaryPrompt === null,
    updatedAt: row.updatedAt,
  };
}

export function updateSettings(db: DbOrTx, input: SettingsUpdate): Settings {
  // The log level isn't stored: it lives in the running server, and starts again from .env.
  const { logLevel, ...stored } = input;
  // Empty, or the built-in text itself, means the built-in text: it then follows the app's updates.
  if (stored.agentGuidelines !== undefined) {
    const text = stored.agentGuidelines?.trim() ?? "";
    stored.agentGuidelines = text && text !== DEFAULT_AGENT_GUIDELINES.trim() ? text : null;
  }
  if (stored.reviewSummaryPrompt !== undefined) {
    const text = stored.reviewSummaryPrompt?.trim() ?? "";
    stored.reviewSummaryPrompt =
      text && text !== DEFAULT_REVIEW_SUMMARY_PROMPT.trim() ? text : null;
  }
  if (logLevel) setLogLevel(logLevel, { announce: true });
  if (Object.keys(stored).length > 0) {
    db.update(settings)
      .set({ ...stored, updatedAt: nowIso() })
      .where(eq(settings.id, 1))
      .run();
  }
  // Fewer days delete the older log files right away.
  if (stored.logRetentionDays) setLogRetentionDays(stored.logRetentionDays);
  return getSettings(db);
}
