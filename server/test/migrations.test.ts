import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { afterEach, describe, expect, it } from "vitest";

const MIGRATIONS_DIR = path.resolve(import.meta.dirname, "../drizzle");

/**
 * A database migrated only up to (not including) the migration `tag`, plus a function that
 * runs the rest. Lets a test put in data as it was before a migration and check what it does.
 */
function migratedUpTo(tag: string) {
  const journalPath = path.join(MIGRATIONS_DIR, "meta/_journal.json");
  const journal = JSON.parse(readFileSync(journalPath, "utf8"));
  const index = journal.entries.findIndex((entry: { tag: string }) => entry.tag === tag);
  if (index < 0) throw new Error(`No migration ${tag}`);

  const earlier = mkdtempSync(path.join(tmpdir(), "workhub-migrations-"));
  cleanups.push(() => rmSync(earlier, { recursive: true, force: true }));
  cpSync(MIGRATIONS_DIR, earlier, { recursive: true });
  writeFileSync(
    path.join(earlier, "meta/_journal.json"),
    JSON.stringify({ ...journal, entries: journal.entries.slice(0, index) }),
  );

  const sqlite = new Database(":memory:");
  sqlite.pragma("foreign_keys = ON");
  cleanups.push(() => sqlite.close());
  const db = drizzle(sqlite);
  migrate(db, { migrationsFolder: earlier });
  return { sqlite, runTheRest: () => migrate(db, { migrationsFolder: MIGRATIONS_DIR }) };
}

const cleanups: (() => void)[] = [];
afterEach(() => cleanups.splice(0).forEach((cleanup) => cleanup()));

describe("migration 0006: built-in clients", () => {
  it("gives every group one, and turns a client named like its group into it", () => {
    const { sqlite, runTheRest } = migratedUpTo("0006_built_in_clients");
    sqlite.exec(`
      INSERT INTO client_groups (name, color, position, deleted_at)
        VALUES ('Old agency', 'pink', 4, '2026-12-01T10:00:00.000Z');
      INSERT INTO clients (name, group_id) VALUES ('Acme', 1), ('netivo ', 1), ('Netivo', 1);
      INSERT INTO projects (client_id, name) VALUES (2, 'Backups');
    `);

    runTheRest();

    const rows = sqlite
      .prepare(
        "SELECT id, name, group_id AS groupId, built_in AS builtIn, deleted_at AS deletedAt FROM clients ORDER BY id",
      )
      .all();
    expect(rows).toEqual([
      { id: 1, name: "Acme", groupId: 1, builtIn: 0, deletedAt: null },
      // The first client named like the group (whatever the case and spaces) becomes the
      // built-in one, and keeps its project. The second stays an ordinary client.
      { id: 2, name: "Netivo (internal)", groupId: 1, builtIn: 1, deletedAt: null },
      { id: 3, name: "Netivo", groupId: 1, builtIn: 0, deletedAt: null },
      { id: 4, name: "My clients (internal)", groupId: 2, builtIn: 1, deletedAt: null },
      { id: 5, name: "Internal", groupId: 3, builtIn: 1, deletedAt: null },
      // A deleted group's client is deleted at the same moment, so it comes back with the group.
      {
        id: 6,
        name: "Old agency (internal)",
        groupId: 4,
        builtIn: 1,
        deletedAt: "2026-12-01T10:00:00.000Z",
      },
    ]);
    expect(sqlite.prepare("SELECT client_id FROM projects").pluck().get()).toBe(2);
  });

  it("allows only one built-in client per group", () => {
    const { sqlite, runTheRest } = migratedUpTo("0006_built_in_clients");
    runTheRest();
    expect(() =>
      sqlite.exec("INSERT INTO clients (name, group_id, built_in) VALUES ('Second', 1, 1)"),
    ).toThrow(/UNIQUE/);
  });
});
