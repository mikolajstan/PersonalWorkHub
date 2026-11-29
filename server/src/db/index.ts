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
  // SQLite ignores foreign keys unless asked, per connection. Without this, "on delete cascade"
  // and references to missing rows would silently do nothing.
  sqlite.pragma("foreign_keys = ON");
  // Write-ahead logging: reads don't wait for writes, and a crash can't corrupt the file.
  sqlite.pragma("journal_mode = WAL");
  // If the file is busy (e.g. a database browser is writing), wait up to 5 s instead of failing.
  sqlite.pragma("busy_timeout = 5000");

  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: MIGRATIONS_DIR });
  return { db, sqlite };
}
