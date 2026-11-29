import { eq } from "drizzle-orm";
import type { Settings, SettingsUpdate } from "@workhub/shared";
import type { DbOrTx } from "../db";
import { settings } from "../db/schema";
import { nowIso } from "../lib/time";

/** The app's settings. They live in one row, created with its defaults by migration 0004. */
export function getSettings(db: DbOrTx): Settings {
  const row = db.select().from(settings).where(eq(settings.id, 1)).get();
  if (!row) throw new Error("The settings row is missing. Was migration 0004 applied?");
  return { stuckAfterDays: row.stuckAfterDays, updatedAt: row.updatedAt };
}

export function updateSettings(db: DbOrTx, input: SettingsUpdate): Settings {
  db.update(settings)
    .set({ ...input, updatedAt: nowIso() })
    .where(eq(settings.id, 1))
    .run();
  return getSettings(db);
}
