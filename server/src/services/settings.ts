import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import type { Settings, SettingsUpdate } from "@workhub/shared";
import type { DbOrTx } from "../db";
import { settings } from "../db/schema";
import { getLogLevel, setLogLevel, setLogRetentionDays } from "../lib/log";
import { nowIso } from "../lib/time";
import { DEFAULT_REVIEW_SUMMARY_PROMPT } from "./review-summary-prompt";

const readText = (file: string) => readFileSync(new URL(file, import.meta.url), "utf8");

/** The agent guidelines until you change them in Settings. */
export const DEFAULT_AGENT_GUIDELINES = readText("./agent-guidelines.md");
/** What Initialize project tells its agent, until you change it in Settings. */
export const DEFAULT_PROJECT_SETUP_PROMPT = readText("./project-setup-prompt.md");

/**
 * Your own version of a text the app has a built-in one for, or null when the built-in one counts:
 * nothing or an empty text was saved, or the built-in text itself, e.g. a change saved in Settings
 * before the app's own text caught up with it. It then follows the app's updates.
 */
function ownText(text: string | null | undefined, builtIn: string): string | null {
  const own = text?.trim();
  return own && own !== builtIn.trim() ? own : null;
}

/**
 * The app's settings. They live in one row, created with its defaults by migration 0004, except
 * the log level, which belongs to the running server (lib/log.ts).
 */
export function getSettings(db: DbOrTx): Settings {
  const row = db.select().from(settings).where(eq(settings.id, 1)).get();
  if (!row) throw new Error("The settings row is missing. Was migration 0004 applied?");
  const guidelines = ownText(row.agentGuidelines, DEFAULT_AGENT_GUIDELINES);
  const summaryPrompt = ownText(row.reviewSummaryPrompt, DEFAULT_REVIEW_SUMMARY_PROMPT);
  const setupPrompt = ownText(row.projectSetupPrompt, DEFAULT_PROJECT_SETUP_PROMPT);
  return {
    stuckAfterDays: row.stuckAfterDays,
    logLevel: getLogLevel(),
    logRetentionDays: row.logRetentionDays,
    backupRetentionDays: row.backupRetentionDays,
    terminalEnabled: row.terminalEnabled,
    mcpEnabled: row.mcpEnabled,
    agentGuidelines: guidelines ?? DEFAULT_AGENT_GUIDELINES,
    agentGuidelinesDefault: guidelines === null,
    reviewSummaryPrompt: summaryPrompt ?? DEFAULT_REVIEW_SUMMARY_PROMPT,
    reviewSummaryPromptDefault: summaryPrompt === null,
    projectSetupPrompt: setupPrompt ?? DEFAULT_PROJECT_SETUP_PROMPT,
    projectSetupPromptDefault: setupPrompt === null,
    updatedAt: row.updatedAt,
  };
}

export function updateSettings(db: DbOrTx, input: SettingsUpdate): Settings {
  // The log level isn't stored: it lives in the running server, and starts again from .env.
  const { logLevel, ...stored } = input;
  if (stored.agentGuidelines !== undefined) {
    stored.agentGuidelines = ownText(stored.agentGuidelines, DEFAULT_AGENT_GUIDELINES);
  }
  if (stored.reviewSummaryPrompt !== undefined) {
    stored.reviewSummaryPrompt = ownText(stored.reviewSummaryPrompt, DEFAULT_REVIEW_SUMMARY_PROMPT);
  }
  if (stored.projectSetupPrompt !== undefined) {
    stored.projectSetupPrompt = ownText(stored.projectSetupPrompt, DEFAULT_PROJECT_SETUP_PROMPT);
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
