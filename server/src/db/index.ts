import { mkdirSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import * as schema from "./schema";

export type Db = BetterSQLite3Database<typeof schema>;

/** The database, or a transaction on it: helpers that accept this work inside and outside transactions. */
export type DbOrTx = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

const MIGRATIONS_DIR = path.resolve(import.meta.dirname, "../../drizzle");

/**
 * Opens (or creates) the SQLite database and brings its tables up to date.
 * Pass ":memory:" for a temporary database that disappears when closed (tests use this).
 */
export function openDatabase(file: string): { db: Db; sqlite: Database.Database } {
  if (file !== ":memory:") mkdirSync(path.dirname(file), { recursive: true });

  const sqlite = new Database(file);
  // Write-ahead logging: reads don't wait for writes, and a crash can't corrupt the file.
  sqlite.pragma("journal_mode = WAL");
  // If the file is busy (e.g. a database browser is writing), wait up to 5 s instead of failing.
  sqlite.pragma("busy_timeout = 5000");

  const db = drizzle(sqlite, { schema });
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
