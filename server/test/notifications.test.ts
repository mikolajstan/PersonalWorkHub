import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { entryLabel } from "@workhub/shared";
import { createTestApp } from "./helpers";

let test: ReturnType<typeof createTestApp>;
beforeEach(() => {
  test = createTestApp();
});
afterEach(() => test.sqlite.close());

const api = () => request(test.app);

async function createTask(body: Record<string, unknown> = { title: "Send the offer" }) {
  const res = await api().post("/api/tasks").send(body);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body;
}

const list = async (query = "") => (await api().get(`/api/notifications${query}`).expect(200)).body;

/** The API refuses past alert times, so a test moves one into the past in the database. */
function alertPassed(taskId: number, minutesAgo = 5): string {
  const remindAt = new Date(Date.now() - minutesAgo * 60_000).toISOString();
  test.sqlite.prepare("UPDATE tasks SET remind_at = ? WHERE id = ?").run(remindAt, taskId);
  return remindAt;
}

describe("alerts", () => {
  it("lists an alert once its time has come, dated with that time", async () => {
    const { body: client } = await api().post("/api/clients").send({ name: "Bistro" });
    const { body: project } = await api()
      .post("/api/projects")
      .send({ clientId: client.id, name: "Website" });
    const task = await createTask({
      title: "Send the offer",
      projectId: project.id,
      remindAt: new Date(Date.now() + 60 * 60_000).toISOString(),
    });
    expect((await list()).items).toEqual([]);

    const remindAt = alertPassed(task.id);
    const first = await list();
    expect(first.unread).toBe(1);
    expect(first.items).toMatchObject([
      {
        kind: "alert",
        title: "Send the offer",
        message: "Bistro · Website",
        taskId: task.id,
        remindAt,
        createdAt: remindAt,
        canSnooze: true,
        poppedUpAt: null,
        readAt: null,
      },
    ]);
    // Reading the list again doesn't add it twice.
    expect((await list()).total).toBe(1);
  });

  it("lets only the first pop-up claim an alert", async () => {
    const task = await createTask();
    alertPassed(task.id);
    const [alert] = (await list()).items;

    const claimed = await api().post(`/api/notifications/${alert.id}/pop-up`).expect(200);
    expect(claimed.body.poppedUpAt).not.toBeNull();
    const second = await api().post(`/api/notifications/${alert.id}/pop-up`).expect(409);
    expect(second.body.error.code).toBe("already_popped_up");
  });

  it("makes a snoozed alert a new one, and the old one can't be snoozed again", async () => {
    const task = await createTask();
    alertPassed(task.id, 30);
    const [old] = (await list()).items;

    await api()
      .patch(`/api/tasks/${task.id}`)
      .send({ remindAt: new Date(Date.now() + 10 * 60_000).toISOString() })
      .expect(200);
    expect((await list()).items[0]).toMatchObject({ id: old.id, canSnooze: false });

    alertPassed(task.id, 1);
    const { items } = await list();
    expect(items.map((item: { id: number }) => item.id)).toEqual([old.id + 1, old.id]);
    expect(items[0].canSnooze).toBe(true);
  });

  it("gives no alert for a done or cancelled task", async () => {
    const task = await createTask({ title: "Done already", status: "done" });
    alertPassed(task.id);
    expect((await list()).items).toEqual([]);
  });
});

describe("reading", () => {
  it("marks one or all as read, and counts what's unread", async () => {
    const tasks = [await createTask({ title: "One" }), await createTask({ title: "Two" })];
    tasks.forEach((task, index) => alertPassed(task.id, 10 - index));
    const [two, one] = (await list()).items;
    expect((await list()).unread).toBe(2);

    const read = await api().patch(`/api/notifications/${one.id}`).send({ read: true }).expect(200);
    expect(read.body.readAt).not.toBeNull();
    expect((await list("?unread=true")).items.map((item: { id: number }) => item.id)).toEqual([
      two.id,
    ]);

    await api().patch(`/api/notifications/${one.id}`).send({ read: false }).expect(200);
    const all = await api()
      .post("/api/notifications/read-all")
      .send({ upToId: one.id })
      .expect(200);
    expect(all.body.marked).toBe(1);
    expect((await list()).unread).toBe(1);
  });
});

describe("deleted things", () => {
  it("records a delete with the path that undoes it, once", async () => {
    const { body: tag } = await api().post("/api/tags").send({ name: "bug" });
    await api().delete(`/api/tags/${tag.id}`).expect(200);
    await api().delete(`/api/tags/${tag.id}`).expect(200);

    const { items, unread } = await list("?kind=deleted");
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      kind: "deleted",
      title: 'Tag "bug" was deleted',
      undoPath: `/api/tags/${tag.id}/restore`,
      undoneAt: null,
    });
    // You saw it happen, so it doesn't count on the bell.
    expect(items[0].readAt).not.toBeNull();
    expect(unread).toBe(0);

    await api().post(items[0].undoPath).expect(200);
    expect((await list("?kind=deleted")).items[0].undoneAt).not.toBeNull();
  });

  it("names a deleted note entry by its first words, with its task", async () => {
    const task = await createTask();
    const { body: note } = await api()
      .post(`/api/tasks/${task.id}/notes`)
      .send({ label: "Log", body: "Called the client, they want it by Friday at the latest" });
    await api().delete(`/api/task-notes/${note.id}`).expect(200);
    await api().delete(`/api/task-note-entries/${note.entries[0].id}`).expect(200);

    const { items } = await list();
    expect(
      items.map((item: { title: string; taskId: number }) => [item.title, item.taskId]),
    ).toEqual([
      ['Entry "Called the client, they want it by…" was deleted', task.id],
      ['Note "Log" was deleted', task.id],
    ]);
  });
});

describe("refused changes", () => {
  it("records a change the API refused, with what went wrong", async () => {
    const task = await createTask();
    await api().patch(`/api/tasks/${task.id}`).send({ title: "" }).expect(400);

    const [error] = (await list("?kind=error")).items;
    expect(error).toMatchObject({ kind: "error", title: "That didn't work", taskId: task.id });
    expect(error.message).toMatch(/^Invalid request body\. title: .+ \(PATCH \/api\/tasks\/\d+\)$/);
    expect(error.readAt).not.toBeNull();
  });

  it("records a change to a task that doesn't exist, without a link to it", async () => {
    await api().patch("/api/tasks/999").send({ title: "Fixed" }).expect(404);
    await api().post("/api/tasks/999/notes").send({ label: "Plan", body: "Do it" }).expect(404);

    expect((await list("?kind=error")).items).toEqual([
      expect.objectContaining({
        taskId: null,
        message: expect.stringMatching(/999.* \(POST \/api\/tasks\/999\/notes\)$/),
      }),
      expect.objectContaining({
        taskId: null,
        message: expect.stringMatching(/999.* \(PATCH \/api\/tasks\/999\)$/),
      }),
    ]);
  });

  it("leaves out failed reads and the notifications' own answers", async () => {
    await api().get("/api/tasks/999").expect(404);
    await api().post("/api/notifications/999/pop-up").expect(404);
    expect((await list()).total).toBe(0);
  });
});

describe("entryLabel", () => {
  it("names an entry by its first words, without Markdown's marks", () => {
    expect(entryLabel("**Bold** start\n- first item\n- `code`")).toBe(
      'Entry "Bold start first item code"',
    );
    expect(entryLabel("FTP login is in **1Password**, vault Bistro, folder Clients")).toBe(
      'Entry "FTP login is in 1Password, vault Bistro…"',
    );
  });
});
