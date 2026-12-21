import { BackupListSchema, BackupSchema, type BackupList } from "@workhub/shared";
import type { Config } from "../config";
import type { Db } from "../db";
import { defineRoute, type ApiContext } from "../http/route";
import { log } from "../lib/log";
import { backupTarget, createBackup, listBackups, pruneBackups } from "../services/backups";
import { conflict } from "../services/errors";
import { getSettings } from "../services/settings";

/** Why backups are off, for the answer and the error: null when they are on. */
function whyOff(config: Config): string | null {
  if (config.backupDir) return null;
  return config.databasePath === ":memory:" ? "temporary database" : "BACKUP_DIR is empty";
}

export function backupRoutes(api: ApiContext, { db, config }: { db: Db; config: Config }): void {
  const tag = "Backups";

  defineRoute(
    api,
    {
      method: "get",
      path: "/backups",
      tag,
      summary: "List the backups of the open database",
      description:
        "Copies of the database file, newest first. The live database gets one every day and one before an update; any database can be copied with POST /backups.",
      response: BackupListSchema,
    },
    (): BackupList => {
      const target = backupTarget(config);
      return {
        enabled: target !== null,
        reason: whyOff(config),
        folder: config.backupDir,
        database: config.database,
        retentionDays: getSettings(db).backupRetentionDays,
        automatic: target !== null && config.database === "live",
        items: target ? listBackups(target) : [],
      };
    },
  );

  defineRoute(
    api,
    {
      method: "post",
      path: "/backups",
      tag,
      summary: "Back up the database now",
      description:
        "Saves a copy of the open database in the backup folder, then deletes the copies older than the number of days kept in the settings (the newest always stays).",
      status: 201,
      response: BackupSchema,
      errors: { 409: "Backups are off (error code backups_off)." },
    },
    () => {
      const target = backupTarget(config);
      if (!target) {
        return conflict("backups_off", `Backups are off (${whyOff(config)}).`);
      }
      const backup = createBackup(db.$client, target);
      log("backups", `Saved a copy of the database: ${backup.name} (${backup.size} bytes)`);
      pruneBackups(target, getSettings(db).backupRetentionDays);
      return backup;
    },
  );
}
