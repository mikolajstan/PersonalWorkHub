import { existsSync, renameSync, rmSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import type { Config } from "../config";

/** The files SQLite keeps next to a database in WAL mode, with changes not yet in the file. */
const SIDE_FILES = ["-wal", "-shm"];

/**
 * Copies a database file to `to`, safely even while the server has it open: SQLite's backup
 * copies a consistent snapshot, with the changes still in its -wal file. If `to` exists, it's
 * kept as `<name>.previous.sqlite` (replacing an older one), so nothing is lost by accident.
 *
 * Don't run it while a server has `to` open: that server would go on with the old file.
 */
export async function copyDatabase(from: string, to: string): Promise<{ previous: string | null }> {
  if (path.resolve(from) === path.resolve(to))
    throw new Error("A database can't be copied onto itself");
  if (!existsSync(from)) throw new Error(`There's no database at ${from}`);
  const partial = `${to}.partial`;
  rmSync(partial, { force: true });

  const source = new Database(from, { readonly: true, fileMustExist: true });
  try {
    await source.backup(partial);
  } finally {
    source.close();
  }

  let previous: string | null = null;
  if (existsSync(to)) {
    previous = to.replace(/(\.sqlite)?$/, ".previous.sqlite");
    // The old copy moves aside with its side files, which belong to it.
    for (const suffix of ["", ...SIDE_FILES]) {
      rmSync(previous + suffix, { force: true });
      if (existsSync(to + suffix)) renameSync(to + suffix, previous + suffix);
    }
  }
  renameSync(partial, to);
  return { previous };
}

/**
 * Makes the dev database a copy of the live one. This is the only copy the app makes, and it only
 * goes this way: nothing done on the dev database ever reaches the live one. The live file is
 * only read.
 */
export function copyLiveIntoDev(
  config: Pick<Config, "liveDatabasePath" | "devDatabasePath">,
): Promise<{ previous: string | null }> {
  return copyDatabase(config.liveDatabasePath, config.devDatabasePath);
}
