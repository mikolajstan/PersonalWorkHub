import { eq } from "drizzle-orm";
import type { Settings, SettingsUpdate } from "@workhub/shared";
import type { DbOrTx } from "../db";
import { settings } from "../db/schema";
import { getLogLevel, setLogLevel, setLogRetentionDays } from "../lib/log";
import { nowIso } from "../lib/time";

/**
 * The app's settings. They live in one row, created with its defaults by migration 0004, except
 * the log level, which belongs to the running server (lib/log.ts).
 */
export function getSettings(db: DbOrTx): Settings {
  const row = db.select().from(settings).where(eq(settings.id, 1)).get();
  if (!row) throw new Error("The settings row is missing. Was migration 0004 applied?");
  return {
    stuckAfterDays: row.stuckAfterDays,
    logLevel: getLogLevel(),
    logRetentionDays: row.logRetentionDays,
    terminalEnabled: row.terminalEnabled,
    updatedAt: row.updatedAt,
  };
}

export function updateSettings(db: DbOrTx, input: SettingsUpdate): Settings {
  // The log level isn't stored: it lives in the running server, and starts again from .env.
  const { logLevel, ...stored } = input;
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
