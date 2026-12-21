import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
} from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";
import type { Backup } from "@workhub/shared";
import type { Config } from "../config";
import { log, logError } from "../lib/log";
import { daysBefore, localDate } from "../lib/time";

/*
 * Backups: copies of the database file, made with SQLite's VACUUM INTO. Unlike copying the file
 * itself, that gives a consistent copy even while the server is writing (the live file is in
 * write-ahead mode, so its newest changes may still sit in a separate -wal file).
 *
 * A copy is named after the database file and the local time it was made, so the folder sorts
 * by date: workhub-2026-12-20-213015.sqlite. The copy made just before an update changes the
 * database has "-before-update" at the end.
 */

/** Where one database's copies are kept. */
export interface BackupTarget {
  /** The folder with the copies (BACKUP_DIR). */
  dir: string;
  /** The database file they are copies of. Its name is the start of the copies' names. */
  databaseFile: string;
}

/** Where this server's copies go, or null when backups are off. */
export function backupTarget(config: Config): BackupTarget | null {
  return config.backupDir ? { dir: config.backupDir, databaseFile: config.databasePath } : null;
}

const BEFORE_UPDATE = "-before-update";
const HOUR_MS = 60 * 60 * 1000;

/** "workhub" for data/workhub.sqlite, "workhub-dev" for data/workhub-dev.sqlite. */
function baseName(databaseFile: string): string {
  return path.basename(databaseFile, path.extname(databaseFile));
}

/**
 * Matches the names of this database's copies and nothing else. The base name must be followed
 * straight by the date, so "workhub-" never picks up the copies of "workhub-dev-".
 */
function namePattern(databaseFile: string): RegExp {
  const base = baseName(databaseFile).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(
    `^${base}-(\\d{4})-(\\d{2})-(\\d{2})-(\\d{2})(\\d{2})(\\d{2})(-before-update)?\\.sqlite$`,
  );
}

/** Whether a file name is one of this database's copies. */
export function isBackupName(databaseFile: string, name: string): boolean {
  return namePattern(databaseFile).test(name);
}

const pad = (n: number) => String(n).padStart(2, "0");

/** The name of a copy made at a moment (in this computer's time). */
export function backupName(databaseFile: string, moment: Date, beforeUpdate = false): string {
  const day = `${moment.getFullYear()}-${pad(moment.getMonth() + 1)}-${pad(moment.getDate())}`;
  const time = `${pad(moment.getHours())}${pad(moment.getMinutes())}${pad(moment.getSeconds())}`;
  return `${baseName(databaseFile)}-${day}-${time}${beforeUpdate ? BEFORE_UPDATE : ""}.sqlite`;
}

/** When a copy was made, read from its name; null if the name isn't one of this database's. */
function madeAt(databaseFile: string, name: string): Date | null {
  const match = namePattern(databaseFile).exec(name);
  if (!match) return null;
  const [year, month, day, hour, minute, second] = match.slice(1, 7).map(Number) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  return new Date(year, month - 1, day, hour, minute, second);
}

/**
 * Saves a copy of the open database in the backup folder.
 *
 * It's written under a temporary name first and renamed when it's complete, so a half-written
 * file never looks like a copy. A copy is never overwritten: when one with the same name
 * exists (two in the same second), the new one is named a second later.
 */
export function createBackup(
  sqlite: Database.Database,
  target: BackupTarget,
  { beforeUpdate = false, now = new Date() } = {},
): Backup {
  mkdirSync(target.dir, { recursive: true });

  // The name has whole seconds only, so the time shown does too.
  let moment = new Date(Math.floor(now.getTime() / 1000) * 1000);
  let name = backupName(target.databaseFile, moment, beforeUpdate);
  while (existsSync(path.join(target.dir, name))) {
    moment = new Date(moment.getTime() + 1000);
    name = backupName(target.databaseFile, moment, beforeUpdate);
  }

  const finalPath = path.join(target.dir, name);
  // Starts with a dot and ends in .tmp, so it never matches namePattern.
  const tempPath = path.join(target.dir, `.${name}.tmp`);
  rmSync(tempPath, { force: true });
  try {
    sqlite.prepare("VACUUM INTO ?").run(tempPath);
    renameSync(tempPath, finalPath);
  } catch (error) {
    rmSync(tempPath, { force: true });
    throw error;
  }
  return { name, createdAt: moment.toISOString(), size: statSync(finalPath).size };
}

/** This database's copies, newest first. Other files in the folder are left out. */
export function listBackups(target: BackupTarget): Backup[] {
  if (!existsSync(target.dir)) return [];
  const items: Backup[] = [];
  for (const name of readdirSync(target.dir)) {
    const made = madeAt(target.databaseFile, name);
    if (!made) continue;
    items.push({
      name,
      createdAt: made.toISOString(),
      size: statSync(path.join(target.dir, name)).size,
    });
  }
  return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * Deletes this database's copies made more than `keepDays` days ago. The newest copy always
 * stays, so a long break can't leave you with none. Returns the names that were deleted.
 */
export function pruneBackups(target: BackupTarget, keepDays: number, now = new Date()): string[] {
  const [newest, ...older] = listBackups(target);
  if (!newest) return [];
  const limit = daysBefore(keepDays, now);
  const old = older.filter((backup) => backup.createdAt < limit);
  for (const backup of old) rmSync(path.join(target.dir, backup.name), { force: true });
  return old.map((backup) => backup.name);
}

/**
 * Whether the database file has migrations that haven't run yet, i.e. the next start would
 * change it. A file with no tables at all (new, or empty) has nothing to lose.
 *
 * Drizzle applies a migration when its time in the journal is later than the latest one it
 * has recorded in __drizzle_migrations, so this compares the same two things.
 */
export function hasPendingMigrations(sqlite: Database.Database, migrationsFolder: string): boolean {
  const journal = JSON.parse(
    readFileSync(path.join(migrationsFolder, "meta", "_journal.json"), "utf8"),
  ) as { entries: { when: number }[] };

  const tables = sqlite
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
    .all() as { name: string }[];
  if (tables.length === 0) return false;
  // Tables but no list of migrations: a file from before they were recorded. Everything is new.
  if (!tables.some((table) => table.name === "__drizzle_migrations"))
    return journal.entries.length > 0;

  const last = sqlite.prepare("SELECT max(created_at) AS last FROM __drizzle_migrations").get() as {
    last: number | null;
  };
  return journal.entries.some((entry) => last.last === null || entry.when > last.last);
}

/**
 * Makes a copy every day, for as long as the server runs: one when it starts if there is none
 * from today yet, then a check every hour, which makes one when the day has changed. Old copies
 * are deleted after each check. A failure is logged and tried again next hour; it never stops
 * the server. Returns a function that stops the checks.
 */
export function startDailyBackups(
  sqlite: Database.Database,
  target: BackupTarget,
  keepDays: () => number,
): () => void {
  function check(): void {
    try {
      const today = localDate();
      // A copy made before an update doesn't count: the daily one should have the updated data.
      const hasToday = listBackups(target).some(
        (backup) =>
          !backup.name.endsWith(`${BEFORE_UPDATE}.sqlite`) &&
          localDate(new Date(backup.createdAt)) === today,
      );
      if (!hasToday) {
        const backup = createBackup(sqlite, target);
        log("backups", `Saved a copy of the database: ${backup.name} (${backup.size} bytes)`);
      }
      const deleted = pruneBackups(target, keepDays());
      if (deleted.length > 0) {
        log(
          "backups",
          `Deleted ${deleted.length} old ${deleted.length === 1 ? "copy" : "copies"}, made more than ${keepDays()} days ago`,
        );
      }
    } catch (error) {
      logError("backups", "The daily backup failed", error);
    }
  }

  check();
  const timer = setInterval(check, HOUR_MS);
  // Don't keep the process alive just for this.
  timer.unref();
  return () => clearInterval(timer);
}
