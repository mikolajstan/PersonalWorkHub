import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestApp } from "./helpers";

let test: ReturnType<typeof createTestApp>;
beforeEach(() => {
  test = createTestApp();
});
afterEach(() => test.sqlite.close());

const api = () => request(test.app);

async function addStatus(body: Record<string, unknown>) {
  const res = await api().post("/api/task-statuses").send(body);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body;
}

async function createTask(body: Record<string, unknown>) {
  const res = await api().post("/api/tasks").send(body);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body;
}

const statusOf = async (key: string) =>
  (await api().get("/api/task-statuses?includeDeleted=true")).body.items.find(
    (s: { key: string }) => s.key === key,
  );

describe("task statuses", () => {
  it("start as the five built-in ones, each its category's default", async () => {
    const res = await api().get("/api/task-statuses").expect(200);
    expect(
      res.body.items.map((s: { key: string; category: string; isDefault: boolean }) => [
        s.key,
        s.category,
        s.isDefault,
      ]),
    ).toEqual([
      ["todo", "todo", true],
      ["in_progress", "in_progress", true],
      ["waiting", "waiting", true],
      ["done", "done", true],
      ["cancelled", "cancelled", true],
    ]);
  });

  it("can be added, with a key made from the label, last in the menu", async () => {
    const status = await addStatus({ label: "In review", category: "in_progress" });
    expect(status).toMatchObject({
      key: "in_review",
      category: "in_progress",
      color: "blue",
      countsForStuck: true,
      isDefault: false,
      position: 6,
      taskCount: 0,
    });
    const again = await addStatus({ label: "In-review!", category: "waiting" });
    expect(again.key).toBe("in_review_2");

    const res = await api()
      .post("/api/task-statuses")
      .send({ label: "in review", category: "todo" })
      .expect(409);
    expect(res.body.error.code).toBe("status_exists");
  });

  it("follow their category's rules on tasks", async () => {
    await addStatus({ label: "In review", category: "in_progress" });
    await addStatus({ label: "Invoiced", category: "done" });
    const task = await createTask({ title: "Landing page" });

    let res = await api().patch(`/api/tasks/${task.id}`).send({ status: "in_review" }).expect(200);
    expect(res.body).toMatchObject({ status: "in_review", statusCategory: "in_progress" });
    expect(res.body.startedAt).not.toBeNull();

    res = await api().patch(`/api/tasks/${task.id}`).send({ status: "invoiced" }).expect(200);
    expect(res.body).toMatchObject({ statusCategory: "done" });
    expect(res.body.endedAt).not.toBeNull();
    expect((await api().get("/api/tasks?view=closed")).body.total).toBe(1);
    expect((await api().get("/api/tasks")).body.total).toBe(0);
  });

  it("are refused on a task when unknown or retired", async () => {
    let res = await api().post("/api/tasks").send({ title: "x", status: "someday" }).expect(400);
    expect(res.body.error.code).toBe("unknown_status");

    const status = await addStatus({ label: "Someday", category: "todo" });
    await api().delete(`/api/task-statuses/${status.id}`).expect(200);
    res = await api().post("/api/tasks").send({ title: "x", status: "someday" }).expect(400);
    expect(res.body.error.code).toBe("status_retired");
  });

  it("count for stuck only when set to", async () => {
    await api().patch("/api/settings").send({ stuckAfterDays: 1 }).expect(200);
    const review = await addStatus({ label: "Review", category: "waiting", countsForStuck: false });
    const task = await createTask({ title: "Old one", status: "review" });
    // Pretend the status changed three days ago.
    test.sqlite
      .prepare("UPDATE tasks SET status_changed_at = ? WHERE id = ?")
      .run(new Date(Date.now() - 3 * 86_400_000).toISOString(), task.id);

    expect((await api().get(`/api/tasks/${task.id}`)).body.isStuck).toBe(false);
    await api().patch(`/api/task-statuses/${review.id}`).send({ countsForStuck: true }).expect(200);
    expect((await api().get(`/api/tasks/${task.id}`)).body.isStuck).toBe(true);
    expect((await api().get("/api/tasks?view=stuck")).body.total).toBe(1);
  });

  it("can hand over the default role, which new tasks and the app's buttons use", async () => {
    const inbox = await addStatus({ label: "Inbox", category: "todo" });
    await api().patch(`/api/task-statuses/${inbox.id}`).send({ isDefault: true }).expect(200);

    expect((await statusOf("todo")).isDefault).toBe(false);
    expect((await createTask({ title: "New" })).status).toBe("inbox");
  });

  it("take the stuck mark of the category they move to, unless the request sets it", async () => {
    const review = await addStatus({ label: "Review", category: "waiting" });
    expect(review.countsForStuck).toBe(true);
    let res = await api()
      .patch(`/api/task-statuses/${review.id}`)
      .send({ category: "done" })
      .expect(200);
    expect(res.body.countsForStuck).toBe(false);
    res = await api()
      .patch(`/api/task-statuses/${review.id}`)
      .send({ category: "in_progress" })
      .expect(200);
    expect(res.body.countsForStuck).toBe(true);
    res = await api()
      .patch(`/api/task-statuses/${review.id}`)
      .send({ category: "todo", countsForStuck: true })
      .expect(200);
    expect(res.body.countsForStuck).toBe(true);
  });

  it("keep their category once a task has used them", async () => {
    const review = await addStatus({ label: "Review", category: "waiting" });
    await api().patch(`/api/task-statuses/${review.id}`).send({ category: "todo" }).expect(200);

    const task = await createTask({ title: "x", status: "review" });
    await api().patch(`/api/tasks/${task.id}`).send({ status: "todo" }).expect(200);
    // No task has it now, but one had it: its history would change meaning.
    const res = await api()
      .patch(`/api/task-statuses/${review.id}`)
      .send({ category: "done" })
      .expect(409);
    expect(res.body.error.code).toBe("status_used");
  });

  it("are retired, not deleted, moving their tasks with a history entry", async () => {
    const review = await addStatus({ label: "Review", category: "waiting" });
    const task = await createTask({ title: "x", status: "review" });

    let res = await api().delete(`/api/task-statuses/${review.id}`).expect(409);
    expect(res.body.error.code).toBe("status_in_use");

    res = await api().delete(`/api/task-statuses/${review.id}?moveTasksTo=waiting`).expect(200);
    expect(res.body.deletedAt).not.toBeNull();
    const moved = (await api().get(`/api/tasks/${task.id}`)).body;
    expect(moved.status).toBe("waiting");
    expect(moved.events.at(-1)).toMatchObject({ fromStatus: "review", toStatus: "waiting" });
    expect((await api().get("/api/task-statuses")).body.total).toBe(5);

    await api().post(`/api/task-statuses/${review.id}/restore`).expect(200);
    expect((await statusOf("review")).deletedAt).toBeNull();
  });

  it("keep one per category, and pass the default role on when retired", async () => {
    const todo = await statusOf("todo");
    let res = await api().delete(`/api/task-statuses/${todo.id}`).expect(409);
    expect(res.body.error.code).toBe("last_status_of_category");

    await addStatus({ label: "Inbox", category: "todo" });
    await createTask({ title: "x" });
    res = await api().delete(`/api/task-statuses/${todo.id}?moveTasksTo=inbox`).expect(200);
    expect(res.body.isDefault).toBe(false);
    expect((await statusOf("inbox")).isDefault).toBe(true);
    expect((await createTask({ title: "y" })).status).toBe("inbox");
  });
});
