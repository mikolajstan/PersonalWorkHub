import { afterEach, describe, expect, it } from "vitest";
import { asc, eq } from "drizzle-orm";
import { openDatabase } from "../src/db";
import { clientGroups, clients, projects, tasks } from "../src/db/schema";

const { db, sqlite } = openDatabase(":memory:");
afterEach(() => {
  // Each test starts from the freshly migrated state.
  sqlite.exec("DELETE FROM tasks; DELETE FROM projects; DELETE FROM clients;");
});

describe("database", () => {
  it("starts with the default client groups", () => {
    const names = db
      .select({ name: clientGroups.name })
      .from(clientGroups)
      .orderBy(asc(clientGroups.position))
      .all();
    expect(names.map((g) => g.name)).toEqual(["Netivo", "My clients", "Internal"]);
  });

  it("fills in defaults for a new task", () => {
    const task = db.insert(tasks).values({ title: "Write the spec" }).returning().get();

    expect(task).toMatchObject({
      status: "todo",
      priority: "none",
      startedAt: null,
      endedAt: null,
    });
    expect(task.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  });

  it("enforces foreign keys", () => {
    expect(() => db.insert(projects).values({ clientId: 999, name: "Ghost" }).run()).toThrow(
      /FOREIGN KEY/,
    );
  });

  it("deletes a client's projects with it, but keeps their tasks", () => {
    const client = db.insert(clients).values({ name: "Acme" }).returning().get();
    const project = db
      .insert(projects)
      .values({ clientId: client.id, name: "acme.com" })
      .returning()
      .get();
    const task = db
      .insert(tasks)
      .values({ title: "Fix header", clientId: client.id, projectId: project.id })
      .returning()
      .get();

    db.delete(clients).where(eq(clients.id, client.id)).run();

    expect(db.select().from(projects).all()).toHaveLength(0);
    const kept = db.select().from(tasks).where(eq(tasks.id, task.id)).get();
    expect(kept).toMatchObject({ clientId: null, projectId: null });
  });

  it("rejects values outside the allowed lists", () => {
    // A status must be one of task_statuses.
    expect(() =>
      sqlite.prepare("INSERT INTO tasks (title, status) VALUES ('x', 'someday')").run(),
    ).toThrow(/FOREIGN KEY constraint failed/);
    expect(() =>
      sqlite.prepare("UPDATE task_statuses SET category = 'later' WHERE key = 'todo'").run(),
    ).toThrow(/task_statuses_category_valid/);
    expect(() =>
      sqlite.prepare("INSERT INTO tasks (title, due_date) VALUES ('x', '28.11.2026')").run(),
    ).toThrow(/tasks_due_date_format/);
  });
});
