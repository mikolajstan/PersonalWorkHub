import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestApp } from "./helpers";

let test: ReturnType<typeof createTestApp>;
beforeEach(() => {
  test = createTestApp();
});
afterEach(() => test.sqlite.close());

const api = () => request(test.app);

async function createTask(body: Record<string, unknown> = { title: "Audit the shop" }) {
  const res = await api().post("/api/tasks").send(body);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body;
}

const getTask = async (id: number) => (await api().get(`/api/tasks/${id}`).expect(200)).body;

describe("task notes", () => {
  it("adds named notes, each starting with its first entry", async () => {
    const task = await createTask();
    const findings = await api()
      .post(`/api/tasks/${task.id}/notes`)
      .send({ label: "Findings", body: "Slow images on the home page" })
      .expect(201);
    await api()
      .post(`/api/tasks/${task.id}/notes`)
      .send({ label: "Client", body: "Wants it before Christmas" })
      .expect(201);

    expect(findings.body).toMatchObject({
      taskId: task.id,
      label: "Findings",
      entries: [{ body: "Slow images on the home page" }],
    });
    const { notes } = await getTask(task.id);
    expect(notes.map((n: { label: string }) => n.label)).toEqual(["Findings", "Client"]);
  });

  it("needs a label and a first entry", async () => {
    const task = await createTask();
    await api().post(`/api/tasks/${task.id}/notes`).send({ label: "Findings" }).expect(400);
    await api().post(`/api/tasks/${task.id}/notes`).send({ label: " ", body: "x" }).expect(400);
    await api().post("/api/tasks/999/notes").send({ label: "A", body: "x" }).expect(404);
  });

  it("lists entries newest first, and keeps an edited entry's date", async () => {
    const task = await createTask();
    const { body: note } = await api()
      .post(`/api/tasks/${task.id}/notes`)
      .send({ label: "Log", body: "First" });
    const { body: second } = await api()
      .post(`/api/task-notes/${note.id}/entries`)
      .send({ body: "Second" })
      .expect(201);

    const edited = await api()
      .patch(`/api/task-note-entries/${second.id}`)
      .send({ body: "Second, fixed" })
      .expect(200);
    expect(edited.body.createdAt).toBe(second.createdAt);
    expect(edited.body.updatedAt >= second.updatedAt).toBe(true);

    const [log] = (await getTask(task.id)).notes;
    expect(log.entries.map((e: { body: string }) => e.body)).toEqual(["Second, fixed", "First"]);
  });

  it("renames a note", async () => {
    const task = await createTask();
    const { body: note } = await api()
      .post(`/api/tasks/${task.id}/notes`)
      .send({ label: "Notes", body: "x" });
    const res = await api().patch(`/api/task-notes/${note.id}`).send({ label: "Access" });
    expect(res.status).toBe(200);
    expect(res.body.label).toBe("Access");
  });

  it("hides deleted notes and entries, and brings them back", async () => {
    const task = await createTask();
    const { body: note } = await api()
      .post(`/api/tasks/${task.id}/notes`)
      .send({ label: "Log", body: "First" });
    const { body: entry } = await api()
      .post(`/api/task-notes/${note.id}/entries`)
      .send({ body: "Oops" });

    await new Promise((resolve) => setTimeout(resolve, 5));
    await api().delete(`/api/task-note-entries/${entry.id}`).expect(200);
    expect((await getTask(task.id)).notes[0].entries).toHaveLength(1);
    const restored = await api().post(`/api/task-note-entries/${entry.id}/restore`).expect(200);
    expect((await getTask(task.id)).notes[0].entries).toHaveLength(2);
    // Deleting and restoring isn't an edit, so the entry isn't marked as edited.
    expect(restored.body.updatedAt).toBe(entry.updatedAt);

    await api().delete(`/api/task-notes/${note.id}`).expect(200);
    expect((await getTask(task.id)).notes).toEqual([]);
    const refused = await api().post(`/api/task-notes/${note.id}/entries`).send({ body: "x" });
    expect(refused.status).toBe(400);
    expect(refused.body.error.code).toBe("note_deleted");
    await api().post(`/api/task-notes/${note.id}/restore`).expect(200);
    expect((await getTask(task.id)).notes[0].entries).toHaveLength(2);
  });

  it("deletes a deleted note or entry permanently, and the bell stops offering Undo (#76)", async () => {
    const task = await createTask();
    const { body: note } = await api()
      .post(`/api/tasks/${task.id}/notes`)
      .send({ label: "Scratch", body: "First" });
    const { body: entry } = await api()
      .post(`/api/task-notes/${note.id}/entries`)
      .send({ body: "Second" });
    const { body: other } = await api()
      .post(`/api/tasks/${task.id}/notes`)
      .send({ label: "Keep", body: "Kept" });
    const otherEntry = other.entries[0];

    // Only what is deleted already.
    const notDeleted = await api().delete(`/api/task-notes/${note.id}/permanently`).expect(400);
    expect(notDeleted.body.error.code).toBe("note_not_deleted");
    const entryNotDeleted = await api()
      .delete(`/api/task-note-entries/${otherEntry.id}/permanently`)
      .expect(400);
    expect(entryNotDeleted.body.error.code).toBe("entry_not_deleted");

    await api().delete(`/api/task-note-entries/${entry.id}`).expect(200);
    await api().delete(`/api/task-notes/${note.id}`).expect(200);
    // The two refused requests are in the bell too, as errors.
    const bell = async () => (await api().get("/api/notifications?kind=deleted")).body.items;
    expect((await bell()).map((n: { purgePath: string | null }) => n.purgePath)).toEqual([
      `/api/task-notes/${note.id}/permanently`,
      `/api/task-note-entries/${entry.id}/permanently`,
    ]);

    // The note goes with its entries, and both of their notifications say so.
    await api().delete(`/api/task-notes/${note.id}/permanently`).expect(204);
    await api().get(`/api/task-notes/${note.id}`).expect(404);
    const notes = (await api().get(`/api/tasks/${task.id}/notes?includeDeleted=true`)).body.items;
    expect(notes.map((n: { label: string }) => n.label)).toEqual(["Keep"]);
    for (const notification of await bell()) {
      expect(notification.purgePath).toBeNull();
      expect(notification.purgedAt).not.toBeNull();
    }

    await api().delete(`/api/task-note-entries/${otherEntry.id}`).expect(200);
    await api().delete(`/api/task-note-entries/${otherEntry.id}/permanently`).expect(204);
    expect((await getTask(task.id)).notes[0].entries).toEqual([]);

    const history = (await getTask(task.id)).events.map((e: { type: string }) => e.type);
    expect(history.slice(-3)).toEqual(["note_purged", "entry_deleted", "entry_purged"]);
  });

  it("reads a task's notes on their own, and one note by id", async () => {
    const task = await createTask();
    const { body: kept } = await api()
      .post(`/api/tasks/${task.id}/notes`)
      .send({ label: "How", body: "Use the staging site" })
      .expect(201);
    const { body: gone } = await api()
      .post(`/api/tasks/${task.id}/notes`)
      .send({ label: "Old", body: "Not needed" })
      .expect(201);
    await api().delete(`/api/task-notes/${gone.id}`).expect(200);

    const list = await api().get(`/api/tasks/${task.id}/notes`).expect(200);
    expect(list.body.total).toBe(1);
    expect(list.body.items).toEqual((await getTask(task.id)).notes);
    expect(list.body.items[0]).toMatchObject({
      id: kept.id,
      label: "How",
      entries: [{ body: "Use the staging site" }],
    });

    const withDeleted = await api()
      .get(`/api/tasks/${task.id}/notes?includeDeleted=true`)
      .expect(200);
    expect(withDeleted.body.items.map((n: { label: string }) => n.label)).toEqual(["How", "Old"]);
    expect(withDeleted.body.items[1].deletedAt).not.toBeNull();

    const one = await api().get(`/api/task-notes/${kept.id}`).expect(200);
    expect(one.body).toEqual(list.body.items[0]);
    expect(
      (await api().get(`/api/task-notes/${gone.id}`).expect(200)).body.deletedAt,
    ).not.toBeNull();

    await api().get("/api/tasks/999/notes").expect(404);
    await api().get("/api/task-notes/999").expect(404);
  });

  it("lists each subtask's notes in the parent's details", async () => {
    const parent = await createTask({ title: "Shop audit" });
    const sub = await createTask({ title: "Check images", parentId: parent.id });
    await createTask({ title: "Check fonts", parentId: parent.id });
    await api()
      .post(`/api/tasks/${parent.id}/notes`)
      .send({ label: "Brief", body: "Whole shop" })
      .expect(201);
    await api()
      .post(`/api/tasks/${sub.id}/notes`)
      .send({ label: "Where", body: "Home page hero" })
      .expect(201);

    const details = await getTask(parent.id);
    expect(details.notes.map((n: { label: string }) => n.label)).toEqual(["Brief"]);
    expect(details.subtasks).toHaveLength(2);
    expect(details.subtasks[0].notes).toEqual((await getTask(sub.id)).notes);
    expect(details.subtasks[0].notes[0].entries[0].body).toBe("Home page hero");
    expect(details.subtasks[1].notes).toEqual([]);
  });
});

describe("correcting a task's dates", () => {
  const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

  it("changes created, started and ended dates, each into the history", async () => {
    const task = await createTask();
    await api().patch(`/api/tasks/${task.id}`).send({ status: "done" }).expect(200);

    const res = await api()
      .patch(`/api/tasks/${task.id}`)
      .send({ createdAt: daysAgo(5), startedAt: daysAgo(4), endedAt: daysAgo(2) });
    expect(res.status, JSON.stringify(res.body)).toBe(200);

    const changes = res.body.events
      .filter((e: { type: string }) => e.type === "date_changed")
      .map((e: { field: string; fromValue: string | null; toValue: string }) => [
        e.field,
        e.fromValue === null ? null : "was set",
        e.toValue.slice(0, 10),
      ]);
    expect(changes).toEqual([
      ["createdAt", "was set", daysAgo(5).slice(0, 10)],
      ["startedAt", null, daysAgo(4).slice(0, 10)],
      ["endedAt", "was set", daysAgo(2).slice(0, 10)],
    ]);
    // The end was when the status last changed, so that moves too.
    expect(res.body.statusChangedAt).toBe(res.body.endedAt);
  });

  it("records nothing when a date is sent unchanged", async () => {
    const task = await createTask();
    const res = await api()
      .patch(`/api/tasks/${task.id}`)
      .send({ createdAt: task.createdAt })
      .expect(200);
    expect(res.body.events.map((e: { type: string }) => e.type)).toEqual(["created"]);
  });

  it("records a task done in the past in one go", async () => {
    const task = await createTask({ title: "Invoice" });
    const res = await api()
      .patch(`/api/tasks/${task.id}`)
      .send({ status: "done", createdAt: daysAgo(3), startedAt: daysAgo(2), endedAt: daysAgo(1) });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.endedAt.slice(0, 10)).toBe(daysAgo(1).slice(0, 10));
    expect(res.body.statusChangedAt).toBe(res.body.endedAt);
    expect(res.body.events.map((e: { type: string }) => e.type)).toEqual([
      "created",
      "status_changed",
      "date_changed",
      "date_changed",
      "date_changed",
    ]);
  });

  it("moves 'in this status since' along with a corrected start, so stuck tasks show up", async () => {
    const task = await createTask({ title: "Migration", status: "in_progress" });
    const res = await api()
      .patch(`/api/tasks/${task.id}`)
      .send({ createdAt: daysAgo(30), startedAt: daysAgo(20) })
      .expect(200);
    expect(res.body.statusChangedAt).toBe(res.body.startedAt);
    expect(res.body.isStuck).toBe(true);
  });

  it("refuses dates in the future or out of order", async () => {
    const task = await createTask();
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString();

    const future = await api().patch(`/api/tasks/${task.id}`).send({ createdAt: tomorrow });
    expect(future.body.error.code).toBe("date_in_future");

    const startedBeforeCreated = await api()
      .patch(`/api/tasks/${task.id}`)
      .send({ startedAt: daysAgo(3) });
    expect(startedBeforeCreated.body.error.code).toBe("dates_out_of_order");

    const nothingChanged = await getTask(task.id);
    expect(nothingChanged.startedAt).toBeNull();
    expect(nothingChanged.events).toHaveLength(1);
  });

  it("gives an end date only to a done or cancelled task", async () => {
    const open = await createTask();
    const res = await api()
      .patch(`/api/tasks/${open.id}`)
      .send({ endedAt: daysAgo(0) });
    expect(res.body.error.code).toBe("ended_at_not_allowed");

    const started = await createTask({ title: "Started", status: "in_progress" });
    const cleared = await api().patch(`/api/tasks/${started.id}`).send({ startedAt: null });
    expect(cleared.body.error.code).toBe("started_at_required");
  });
});
