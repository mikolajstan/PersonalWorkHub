import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { afterEach, describe, expect, it } from "vitest";
import { migrateDatabase } from "../src/db";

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
  cleanups.push(() => sqlite.close());
  const db = drizzle(sqlite);
  migrateDatabase(sqlite, db, earlier);
  return { sqlite, runTheRest: () => migrateDatabase(sqlite, db, MIGRATIONS_DIR) };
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

describe("migration 0007: named notes", () => {
  it("moves each task's notes into a note labelled Notes, then drops the old column", () => {
    const { sqlite, runTheRest } = migratedUpTo("0007_task_notes_and_dates");
    sqlite.exec(`
      INSERT INTO tasks (title, notes, updated_at) VALUES
        ('With notes', 'Call **Anna** first', '2026-12-01T10:00:00.000Z'),
        ('Empty notes', '   ', '2026-12-01T10:00:00.000Z'),
        ('No notes', NULL, '2026-12-01T10:00:00.000Z');
    `);

    runTheRest();

    const notes = sqlite
      .prepare(
        `SELECT n.task_id AS taskId, n.label, e.body, e.created_at AS writtenAt
         FROM task_notes n JOIN task_note_entries e ON e.note_id = n.id`,
      )
      .all();
    expect(notes).toEqual([
      {
        taskId: 1,
        label: "Notes",
        body: "Call **Anna** first",
        writtenAt: "2026-12-01T10:00:00.000Z",
      },
    ]);
    const columns = sqlite.prepare("SELECT name FROM pragma_table_info('tasks')").pluck().all();
    expect(columns).not.toContain("notes");
  });
});

describe("migration 0008: notifications", () => {
  it("lists alerts that already passed on open tasks as shown and read", () => {
    const { sqlite, runTheRest } = migratedUpTo("0008_notifications");
    sqlite.exec(`
      INSERT INTO clients (name) VALUES ('Acme');
      INSERT INTO tasks (title, client_id, status, remind_at) VALUES
        ('Passed', (SELECT id FROM clients WHERE name = 'Acme'), 'todo', '2026-12-01T09:00:00.000Z'),
        ('Coming', NULL, 'todo', '2099-12-01T09:00:00.000Z'),
        ('Done', NULL, 'done', '2026-12-01T09:00:00.000Z'),
        ('No alert', NULL, 'todo', NULL);
    `);

    runTheRest();

    const rows = sqlite
      .prepare(
        `SELECT kind, title, message, task_id AS taskId, remind_at AS remindAt,
                created_at AS createdAt, popped_up_at AS poppedUpAt, read_at AS readAt
         FROM notifications`,
      )
      .all();
    const passed = "2026-12-01T09:00:00.000Z";
    expect(rows).toEqual([
      {
        kind: "alert",
        title: "Passed",
        message: "Acme",
        taskId: 1,
        remindAt: passed,
        createdAt: passed,
        poppedUpAt: passed,
        readAt: passed,
      },
    ]);
  });
});

describe("migration 0009: task statuses", () => {
  it("rebuilds the tasks table without losing a task or anything that points at one", () => {
    const { sqlite, runTheRest } = migratedUpTo("0009_statuses_and_agent_flag");
    sqlite.exec(`
      INSERT INTO tasks (title, status, started_at) VALUES ('Parent', 'in_progress', '2026-12-01T10:00:00.000Z');
      INSERT INTO tasks (title, status, parent_id) VALUES ('Child', 'done', 1);
      INSERT INTO task_events (task_id, type, to_status) VALUES (1, 'created', 'todo'), (2, 'created', 'todo');
      INSERT INTO checklist_items (task_id, text) VALUES (1, 'Step');
      INSERT INTO task_notes (task_id, label) VALUES (1, 'Findings');
      INSERT INTO tags (name) VALUES ('urgent');
      INSERT INTO task_tags (task_id, tag_id) VALUES (1, 1);
    `);

    runTheRest();

    const count = (table: string) =>
      sqlite.prepare(`SELECT count(*) FROM ${table}`).pluck().get() as number;
    expect(count("tasks")).toBe(2);
    expect(count("task_events")).toBe(2);
    expect(count("checklist_items")).toBe(1);
    expect(count("task_notes")).toBe(1);
    expect(count("task_tags")).toBe(1);
    expect(
      sqlite
        .prepare(
          "SELECT id, status, parent_id AS parentId, agent_allowed AS agentAllowed, started_at AS startedAt FROM tasks ORDER BY id",
        )
        .all(),
    ).toEqual([
      {
        id: 1,
        status: "in_progress",
        parentId: null,
        agentAllowed: 0,
        startedAt: "2026-12-01T10:00:00.000Z",
      },
      { id: 2, status: "done", parentId: 1, agentAllowed: 0, startedAt: null },
    ]);
    expect(
      sqlite
        .prepare(
          "SELECT key, category, is_default AS isDefault, counts_for_stuck AS stuck FROM task_statuses ORDER BY position",
        )
        .all(),
    ).toEqual([
      { key: "todo", category: "todo", isDefault: 1, stuck: 0 },
      { key: "in_progress", category: "in_progress", isDefault: 1, stuck: 1 },
      { key: "waiting", category: "waiting", isDefault: 1, stuck: 1 },
      { key: "done", category: "done", isDefault: 1, stuck: 0 },
      { key: "cancelled", category: "cancelled", isDefault: 1, stuck: 0 },
    ]);
    // Foreign keys are back on, and still cascade from the rebuilt table.
    sqlite.exec("DELETE FROM tasks WHERE id = 1");
    expect(count("tasks")).toBe(0);
    expect(count("task_events")).toBe(0);
  });
});

describe("migration 0010: log retention setting", () => {
  it("keeps the settings row, with 14 days of log files", () => {
    const { sqlite, runTheRest } = migratedUpTo("0010_change_log");
    sqlite.exec("UPDATE settings SET stuck_after_days = 7");

    runTheRest();

    expect(
      sqlite.prepare("SELECT stuck_after_days, log_retention_days FROM settings").get(),
    ).toEqual({ stuck_after_days: 7, log_retention_days: 14 });
  });
});

describe("migration 0011: terminal module switch", () => {
  it("keeps the settings row, with the terminal on", () => {
    const { sqlite, runTheRest } = migratedUpTo("0011_terminal");
    sqlite.exec("UPDATE settings SET log_retention_days = 30");

    runTheRest();

    expect(
      sqlite.prepare("SELECT log_retention_days, terminal_enabled FROM settings").get(),
    ).toEqual({ log_retention_days: 30, terminal_enabled: 1 });
  });
});
