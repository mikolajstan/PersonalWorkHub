import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { log, logError } from "../lib/log";
import { createBackup, hasPendingMigrations } from "../services/backups";
import * as schema from "./schema";

/** The database; $client is the open SQLite connection under it (needed to make backups). */
export type Db = BetterSQLite3Database<typeof schema> & { $client: Database.Database };

/** The database, or a transaction on it: helpers that accept this work inside and outside transactions. */
export type DbOrTx = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

const MIGRATIONS_DIR = path.resolve(import.meta.dirname, "../../drizzle");

export interface OpenOptions {
  /**
   * Folder for backups. When the file already exists and has migrations still to run, a copy of
   * it is saved there first, as the update is the moment data could be lost. Without it, no
   * copy is made.
   */
  backupDir?: string | null;
}

/**
 * Opens (or creates) the SQLite database and brings its tables up to date.
 * Pass ":memory:" for a temporary database that disappears when closed (tests use this).
 */
export function openDatabase(
  file: string,
  { backupDir = null }: OpenOptions = {},
): { db: Db; sqlite: Database.Database } {
  if (file !== ":memory:") mkdirSync(path.dirname(file), { recursive: true });
  const existed = file !== ":memory:" && existsSync(file);

  const sqlite = new Database(file);
  // Write-ahead logging: reads don't wait for writes, and a crash can't corrupt the file.
  sqlite.pragma("journal_mode = WAL");
  // If the file is busy (e.g. a database browser is writing), wait up to 5 s instead of failing.
  sqlite.pragma("busy_timeout = 5000");

  const db = drizzle(sqlite, { schema });
  if (existed && backupDir) backUpBeforeUpdate(sqlite, file, backupDir);
  migrateDatabase(sqlite, db, MIGRATIONS_DIR);
  return { db, sqlite };
}

/**
 * Applies the migrations that haven't run yet, then turns foreign keys on.
 *
 * SQLite ignores foreign keys unless asked, per connection; without them, "on delete cascade"
 * and references to missing rows would silently do nothing. They stay off while migrating,
 * though: some changes (dropping a CHECK constraint, adding a foreign key) can only be made by
 * rebuilding a table, and with foreign keys on, dropping the old table would cascade-delete
 * every row that points at it. This can't be done inside a migration, because migrations run
 * in a transaction, where SQLite ignores the setting. Every reference is checked afterwards.
 */
export function migrateDatabase(
  sqlite: Database.Database,
  db: BetterSQLite3Database<Record<string, unknown>>,
  migrationsFolder: string,
): void {
  sqlite.pragma("foreign_keys = OFF");
  migrate(db, { migrationsFolder });
  const broken = sqlite.pragma("foreign_key_check") as { table: string; parent: string }[];
  if (broken.length > 0) {
    const where = broken.map((row) => `${row.table} → ${row.parent}`).join(", ");
    throw new Error(`After the migrations, some rows point at rows that don't exist: ${where}`);
  }
  sqlite.pragma("foreign_keys = ON");
}

/**
 * Saves a copy of the database before migrations change it, if there are any to run. If the
 * copy can't be made, that's logged and the update goes on: stopping the app over it would be
 * worse, and each migration is all-or-nothing anyway.
 */
function backUpBeforeUpdate(sqlite: Database.Database, file: string, backupDir: string): void {
  try {
    if (!hasPendingMigrations(sqlite, MIGRATIONS_DIR)) return;
    const backup = createBackup(
      sqlite,
      { dir: backupDir, databaseFile: file },
      { beforeUpdate: true },
    );
    log("backups", `Saved a copy before the database is updated: ${backup.name}`);
  } catch (error) {
    logError("backups", "Could not save a copy before the database update", error);
  }
}
